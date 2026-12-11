-- Pródigo · Fotografías. Mismo proyecto Supabase del inventario.
-- El instalador completo se genera con: node scripts/build-migration.cjs
begin;
create table if not exists public.photo_catalog_collections (
 id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(id)<=60),
 name text not null check (length(name) between 1 and 100),
 version uuid not null,
 document jsonb not null check (jsonb_typeof(document)='object'),
 total integer not null default 0,
 done integer not null default 0,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null
);
create table if not exists public.photo_catalog_history (
 collection_id text not null references public.photo_catalog_collections(id),
 version uuid not null,
 document jsonb not null,
 saved_at timestamptz not null default now(),
 saved_by uuid references auth.users(id) on delete set null,
 primary key(collection_id,version)
);
alter table public.photo_catalog_collections enable row level security;
alter table public.photo_catalog_history enable row level security;
revoke all on public.photo_catalog_collections,public.photo_catalog_history from public,anon,authenticated;
grant select on public.photo_catalog_collections,public.photo_catalog_history to authenticated;
drop policy if exists photo_members_read on public.photo_catalog_collections;
create policy photo_members_read on public.photo_catalog_collections for select to authenticated
 using ((select public.inventory_is_member()));
drop policy if exists photo_history_members_read on public.photo_catalog_history;
create policy photo_history_members_read on public.photo_catalog_history for select to authenticated
 using ((select public.inventory_is_member()));

-- Anonymous readers receive complete pictures and only link skeletons for other parts.
-- This preserves chains crossing a draft without publishing its metadata or file URL.
create or replace function public.photo_catalog_read(p_id text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('format','prodigo-online','id',c.id,'name',c.name,
  'version',c.version,'updated',c.updated_at,'folders','{}'::jsonb,'terms','{}'::jsonb,
  'signatures',coalesce((select jsonb_object_agg(s.key,s.value)
   from jsonb_each(c.document->'signatures') s where exists (
    select 1 from jsonb_each(c.document->'images') i
    where i.value->>'status'='done' and coalesce(i.value->>'excluded','false')<>'true'
     and i.value->'record'->>'signature'=s.key)), '{}'::jsonb),
  'images',coalesce((select jsonb_object_agg(i.key,
   case when i.value->>'status'='done' and coalesce(i.value->>'excluded','false')<>'true'
    then jsonb_build_object('id',i.key,'status','done','relative',i.value->>'relative',
     'record',i.value->'record','media',i.value->'media')
    else jsonb_build_object('id',i.key,'status','pending','record',
     jsonb_build_object('parent',i.value->'record'->>'parent')) end)
   from jsonb_each(c.document->'images') i),'{}'::jsonb))
 from public.photo_catalog_collections c where c.id=p_id;
$$;
create or replace function public.photo_catalog_index() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('format','prodigo-collections','collections',coalesce(jsonb_agg(
  jsonb_build_object('id',c.id,'name',c.name,'version',c.version,'updated',c.updated_at,
   'total',c.done,'done',c.done) order by c.name),'[]'::jsonb)) from public.photo_catalog_collections c;
$$;
revoke all on function public.photo_catalog_read(text),public.photo_catalog_index() from public,anon,authenticated;
grant execute on function public.photo_catalog_read(text),public.photo_catalog_index() to anon,authenticated;

create or replace function public.save_photo_catalog_collection(p_id text,p_version uuid,p_document jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 previous public.photo_catalog_collections;
 saved public.photo_catalog_collections;
 doc jsonb;
 entry record;
 parent_id text;
 trail text[];
 path text;
 next_version uuid:=gen_random_uuid();
 stamp timestamptz:=clock_timestamp();
 total_count integer;
 done_count integer;
begin
 if actor is null or not public.inventory_is_member() then
  raise exception 'No tenés acceso al catalogador.' using errcode='42501';
 end if;
 if p_id is null or p_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_id)>60
  or jsonb_typeof(p_document) is distinct from 'object'
  or (p_document->>'id') is distinct from p_id
  or length(btrim(coalesce(p_document->>'name',''))) not between 1 and 100
  or octet_length(p_document::text)>33554432
  or jsonb_typeof(p_document->'images') is distinct from 'object'
  or jsonb_typeof(p_document->'folders') is distinct from 'object'
  or jsonb_typeof(p_document->'terms') is distinct from 'object'
  or jsonb_typeof(p_document->'signatures') is distinct from 'object' then
  raise exception 'Colección inválida.' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('photo-catalog:'||p_id,0));
 select * into previous from public.photo_catalog_collections where id=p_id for update;
 if (previous.id is null and p_version is not null)
  or (previous.id is not null and p_version is distinct from previous.version) then
  raise exception 'La colección cambió. Exportá tus cambios y actualizá antes de guardar.' using errcode='40001';
 end if;
 for entry in select key,value from jsonb_each(p_document->'images') loop
  if entry.key !~ '^[a-f0-9]{64}$' or (entry.value->>'id') is distinct from entry.key
   or jsonb_typeof(entry.value->'record') is distinct from 'object'
   or jsonb_typeof(entry.value->'relative') is distinct from 'string'
   or entry.value->>'status' is null or entry.value->>'status' not in ('pending','draft','done') then
   raise exception 'Ficha inválida: %',entry.key using errcode='22023';
  end if;
  -- Preserve pre-existing broken links until they are explicitly edited.
  -- Every new or changed edge must form a valid chain.
  parent_id:=case when previous.document #>> array['images',entry.key,'record','parent']
    is distinct from entry.value->'record'->>'parent'
    then nullif(entry.value->'record'->>'parent','') else null end;trail:=array[entry.key];
  while parent_id is not null loop
   if parent_id=any(trail) or not (p_document->'images' ? parent_id) then
    raise exception 'Vínculo inválido o circular: %',entry.key using errcode='22023';
   end if;
   trail:=array_append(trail,parent_id);
   parent_id:=nullif(p_document->'images'->parent_id->'record'->>'parent','');
  end loop;
  if entry.value ? 'media' then
   foreach path in array array[entry.value->'media'->>'src',entry.value->'media'->>'thumb'] loop
    if path is null or (path !~ ('^media/'||p_id||'/[a-f0-9]+-[a-f0-9]+(-thumb)?\.(webp|jpg)$')
     and path !~ ('^supabase/'||p_id||'/[a-f0-9-]{36}(-thumb)?\.(webp|jpg)$')) then
     raise exception 'Ruta de imagen inválida.' using errcode='22023';
    end if;
   end loop;
  end if;
 end loop;
 select count(*),count(*) filter(where value->>'status'='done' and coalesce(value->>'excluded','false')<>'true')
  into total_count,done_count from jsonb_each(p_document->'images');
 doc:=p_document||jsonb_build_object('version',next_version,'updated',stamp);
 if previous.id is not null then
  insert into public.photo_catalog_history(collection_id,version,document,saved_by)
   values(p_id,previous.version,previous.document,previous.updated_by) on conflict do nothing;
  update public.photo_catalog_collections set name=btrim(doc->>'name'),version=next_version,
   document=doc,total=total_count,done=done_count,updated_at=stamp,updated_by=actor where id=p_id returning * into saved;
 else
  insert into public.photo_catalog_collections(id,name,version,document,total,done,updated_at,updated_by)
   values(p_id,btrim(doc->>'name'),next_version,doc,total_count,done_count,stamp,actor) returning * into saved;
 end if;
 return saved.document;
end;
$$;
revoke all on function public.save_photo_catalog_collection(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_photo_catalog_collection(text,uuid,jsonb) to authenticated;

-- Reduced views remain public by URL, as in the old public GitHub repository.
-- Immutable object names: no UPDATE or DELETE permissions are granted.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('photo-catalog-media','photo-catalog-media',true,8388608,array['image/webp','image/jpeg']) on conflict(id) do nothing;
drop policy if exists photo_catalog_upload on storage.objects;
create policy photo_catalog_upload on storage.objects for insert to authenticated with check (
 bucket_id='photo-catalog-media' and (select public.inventory_is_member())
 and name ~ '^[a-z0-9-]+/[a-f0-9-]{36}(-thumb)?\.(webp|jpg)$'
 and exists(select 1 from public.photo_catalog_collections c where c.id=(storage.foldername(storage.objects.name))[1])
);
notify pgrst,'reload schema';
commit;
