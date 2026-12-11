const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const db=new PGlite(),root=path.join(__dirname,'..');
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);insert into auth.users values('00000000-0000-0000-0000-000000000001');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
 create function public.inventory_is_member() returns boolean language sql stable as $$select coalesce(current_setting('test.member',true),'false')='true'$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text);alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 grant usage on schema public,auth,storage to anon,authenticated;
 grant execute on function auth.uid(),public.inventory_is_member(),storage.foldername(text) to anon,authenticated;
 grant insert,select on storage.objects to authenticated;`);
 const sql=fs.readFileSync(path.join(root,'supabase/202612110001_photographs.sql'),'utf8');await db.exec(sql);
 const rows=(await db.query('select id,total,done,document from photo_catalog_collections')).rows;
 assert.equal(rows.length,3);assert.equal(rows.reduce((n,r)=>n+r.total,0),410);
 for(const row of rows)assert.deepEqual(row.document,JSON.parse(fs.readFileSync(path.join(root,'data/collections/'+row.id+'.json'))));
 await db.exec('set role anon');
 await assert.rejects(db.query('select * from photo_catalog_collections'),/permission denied/);
 const publicDoc=(await db.query("select photo_catalog_read('e-bixio') doc")).rows[0].doc;
 for(const i of Object.values(publicDoc.images))if(i.status!=='done'){assert.equal(i.media,undefined);assert.deepEqual(Object.keys(i.record),['parent']);}
 assert(!JSON.stringify(publicDoc).includes('fieldReviews'));
 await assert.rejects(db.query("select save_photo_catalog_collection('x',null,'{}')"),/permission denied/);
 await db.exec('reset role;set role authenticated');
 assert.equal((await db.query('select * from photo_catalog_collections')).rows.length,0);
 await db.exec("select set_config('test.user','00000000-0000-0000-0000-000000000001',false)");
 await assert.rejects(db.query("select save_photo_catalog_collection('x',null,'{}')"),/acceso/);
 await db.exec("select set_config('test.member','true',false)");
 const original=rows.find(r=>r.id==='bixio').document;
 const save=(doc,version=original.version)=>db.query('select save_photo_catalog_collection($1,$2,$3::jsonb) doc',['bixio',version,JSON.stringify(doc)]);
 const edited=structuredClone(original),id=Object.keys(edited.images)[0];edited.images[id].record.color='sepia';
 const saved=(await save(edited)).rows[0].doc;assert.notEqual(saved.version,original.version);assert.equal(saved.images[id].record.color,'sepia');
 await assert.rejects(save(original),/cambió/);assert.deepEqual((await db.query("select document from photo_catalog_collections where id='bixio'")).rows[0].document,saved);
 assert.deepEqual((await db.query("select document from photo_catalog_history where collection_id='bixio'")).rows[0].document,original);
 const circular=structuredClone(saved);circular.images[id].record.parent=id;await assert.rejects(save(circular,saved.version),/circular/);
 const badMedia=structuredClone(saved);badMedia.images[id].media.src='https://evil.example/a.jpg';await assert.rejects(save(badMedia,saved.version),/Ruta/);
 // A draft can remain in the relationship graph without leaking its fields or media.
 const linked=structuredClone(saved),ids=Object.keys(linked.images).slice(0,3);
 linked.images[ids[0]].record.parent='';linked.images[ids[1]].record.parent=ids[0];linked.images[ids[2]].record.parent=ids[1];linked.images[ids[1]].status='draft';linked.images[ids[1]].record.notes='PRIVATE_DRAFT';
 const linkedSaved=(await save(linked,saved.version)).rows[0].doc;
 const visible=(await db.query("select photo_catalog_read('bixio') doc")).rows[0].doc;
 assert.equal(visible.images[ids[1]].record.parent,ids[0]);assert(!JSON.stringify(visible).includes('PRIVATE_DRAFT'));
 await db.query("insert into storage.objects(name,bucket_id) values('bixio/00000000-0000-0000-0000-000000000002.webp','photo-catalog-media')");
 await assert.rejects(db.query("insert into storage.objects(name,bucket_id) values('unknown/00000000-0000-0000-0000-000000000002.webp','photo-catalog-media')"),/row-level security/);
 await db.exec('reset role');await db.exec(sql); // An installer rerun never overwrites later cataloguing.
 assert.deepEqual((await db.query("select document from photo_catalog_collections where id='bixio'")).rows[0].document,linkedSaved);
 await db.close();console.log('PASS: SQL real, 410 fichas preservadas, RLS, conflictos, historial, vínculos, borradores privados, uploads limitados e instalación repetible.');
})().catch(e=>{console.error(e.message);process.exitCode=1});
