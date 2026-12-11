'use strict';
// Catalogación compartida. Las credenciales de GitHub ya no forman parte de la app.
const CatalogStore=(()=>{
 const {base,key,mediaURL}=PhotoCatalogSource,auth=globalThis.ProdigoSession;
 let version=null,collectionId='bixio',collectionName='Bixio',current=null,registry=null,writing=false,accountId=null;
 const clone=v=>structuredClone(v);
 const publicSource=PhotoCatalogSource.create();
 async function request(path,{body,raw,headers={},token}={}){
  let response;try{response=await fetch(base+path,{method:body||raw?'POST':'GET',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(30000),headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:raw?{body:raw}:{})});}catch{throw Error('No se pudo conectar con Supabase. Tus cambios siguen en pantalla.');}
  const data=await response.json().catch(()=>null);
  if(!response.ok){const e=Error(data?.code==='40001'?'La colección cambió desde otra ventana. Exportá un respaldo y actualizá antes de guardar.':response.status===404?'Falta activar el catálogo fotográfico en Supabase.':response.status===401?'Ingresá nuevamente con tu usuario de Pródigo.':data?.message||'No se pudo guardar en Supabase.');e.status=response.status;e.code=data?.code;throw e;}return data;
 }
 function requireAuth(){if(!accountId||auth.get()?.user?.id!==accountId)throw Error('Ingresá con tu usuario de Pródigo para guardar.');}
 async function authorized(path,options={}){requireAuth();const s=await auth.session();if(!s||s.user?.id!==accountId)throw Error('La sesión cambió. Ingresá nuevamente.');try{return await request(path,{...options,token:s.access_token});}catch(e){if(e.status!==401)throw e;const fresh=await auth.session(s.access_token);requireAuth();if(!fresh||fresh.user?.id!==accountId)throw Error('La sesión cambió. Ingresá nuevamente.');return request(path,{...options,token:fresh.access_token});}}
 async function resume(){const m=await auth.resume();accountId=m?.user_id||null;return m;}
 async function connect(identity,password){const m=await auth.login(identity,password);accountId=m.user_id;return m;}
 async function disconnect(){if(writing)throw Error('Esperá a que termine el guardado.');try{await auth.logout();}finally{accountId=null;}}
 async function list(){
  if(!accountId){registry=await publicSource.list();return registry;}
  const rows=await authorized('/rest/v1/photo_catalog_collections?select=id,name,version,updated_at,total,done&order=name.asc&limit=1000');
  registry={format:'prodigo-collections',collections:rows.map(r=>({id:r.id,name:r.name,version:r.version,updated:r.updated_at,total:r.total,done:r.done}))};return clone(registry);
 }
 async function open(id){
  if(writing)throw Error('Esperá a que termine el guardado.');let doc;
  if(accountId){const rows=await authorized('/rest/v1/photo_catalog_collections?'+new URLSearchParams({select:'document',id:'eq.'+id,limit:'1'}));doc=rows[0]?.document;}else {doc=await publicSource.open(id);doc={...doc,images:Object.fromEntries(Object.entries(doc.images).filter(([,image])=>typeof image.relative==='string'))};}
  if(!doc)throw Error('Colección inexistente.');collectionId=id;collectionName=doc.name;current=doc;version=doc.version;return clone(doc);
 }
 async function commit(db,extra=[],newCollection=false){
  requireAuth();if(writing)throw Error('Hay otra operación de guardado en curso.');writing=true;
  try{const next=await authorized('/rest/v1/rpc/save_photo_catalog_collection',{body:{p_id:collectionId,p_version:newCollection?null:version,p_document:db}});current=next;version=next.version;collectionName=next.name;return clone(next);}finally{writing=false;}
 }
 async function create(name){
  requireAuth();const id=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60);if(!id)throw Error('Escribí un nombre de colección válido.');
  const old={collectionId,collectionName,current,version};collectionId=id;collectionName=name;
  try{return await commit({format:'prodigo-online',id,name,version:null,folders:{},images:{},terms:{},signatures:{none:'Sin firma',unidentified:'Por identificar'}},[],true);}catch(e){({collectionId,collectionName,current,version}=old);throw e;}
 }
 async function imageEntries(image,thumb,full){
  requireAuth();const path=collectionId+'/'+crypto.randomUUID();
  async function upload(prepared,suffix){if(!['webp','jpg'].includes(prepared.ext))throw Error('Formato de imagen inválido.');const bytes=Uint8Array.from(atob(prepared.base64),c=>c.charCodeAt(0));await authorized('/storage/v1/object/photo-catalog-media/'+path+suffix+'.'+prepared.ext,{raw:bytes,headers:{'Content-Type':prepared.ext==='webp'?'image/webp':'image/jpeg','x-upsert':'false','cache-control':'31536000'}});return 'supabase/'+path+suffix+'.'+prepared.ext;}
  const small=await upload(thumb,'-thumb'),large=await upload(full,'');image.media={thumb:small,src:large,w:full.width,h:full.height};return [];
 }
 function url(path){const value=mediaURL(path);if(!value)throw Error('Ruta de imagen inválida.');return value;}
 function patchField(next,id,revision,field,value){
   const definition=RecordFields.definitions[field];if(!definition)throw Error('Campo de revisión inválido.');
   const image=next.images[id];if(!image)throw Error('Imagen inexistente.');if((image.revision||0)!==revision)throw Error('El registro cambió. Recargá la colección.');
   const delta={[field]:clone(value)};
   if(definition.type==='tags'&&(!Array.isArray(delta[field])||delta[field].some(v=>typeof v!=='string')))throw Error('Elegí términos válidos.');
   if(!['tags','names'].includes(definition.type)&&typeof delta[field]!=='string')throw Error('Valor de campo inválido.');
   const normalized={...image.record,...RecordFields.normalize(delta)};
   if(field==='signature'&&normalized.signature&&!next.signatures[normalized.signature])throw Error('La firma no está disponible.');
   RecordFields.validateOptions(normalized,image.record);
   if(field==='parent'&&(normalized.parent===id||normalized.parent&&!next.images[normalized.parent]))throw Error('Vínculo de imagen inválido.');
   if(field==='identifier'||field==='parent')RecordFields.validateIdentifier(next,id,normalized);
   image.record=normalized;image.revision=(image.revision||0)+1;image.updated=new Date().toISOString();image.fieldReviews={...(image.fieldReviews||{}),[field]:image.updated};
   if(field==='author'&&normalized.author)next.authors=[...new Set([...(next.authors||[]),normalized.author])];
   if(['people','objects','highlights'].includes(field))next.terms[field]=[...new Set([...(next.terms[field]||[]),...(normalized[field]||[])])];
   return image;
 }
 async function mutate(action,input){
  if(action==='state')return {db:clone(current),token:''};
  requireAuth();const next=clone(current);
  if(action==='save'){
   const image=next.images[input.id];if(!image)throw Error('Imagen inexistente.');if((image.revision||0)!==input.revision)throw Error('El registro cambió. Recargá la colección.');
   const record=RecordFields.normalize(clone({...input.record}));RecordFields.validateOptions(record,image.record);if(!record.side)throw Error('Elegí la parte del documento.');
   if(record.parent&&(record.parent===image.id||!next.images[record.parent]))throw Error('Vínculo de imagen inválido.');
   if(record.signature&&!next.signatures[record.signature])throw Error('La firma ya no está disponible.');
   if(record.kind!=='Retrato')for(const key of ['portrait','frame','direction'])record[key]='';
   RecordFields.validateIdentifier(next,input.id,record);
   if(record.author)next.authors=[...new Set([...(next.authors||[]),record.author])];
   image.record=record;image.status=input.complete?'done':'draft';image.revision=(image.revision||0)+1;image.updated=new Date().toISOString();
   for(const key of ['people','objects','highlights'])next.terms[key]=[...new Set([...(next.terms[key]||[]),...(record[key]||[])])];
   await commit(next);return {image:clone(current.images[input.id])};
  }
  if(action==='patch_field'){
   patchField(next,input.id,input.revision,input.field,input.value);
   await commit(next);return {image:clone(current.images[input.id]),authors:clone(current.authors||[])};
  }
  if(action==='bulk_field'){
   if(!RecordFields.bulkAllowed(input.field))throw Error('La edición global solo está disponible para campos con combo.');
   if(!Array.isArray(input.targets)||!input.targets.length||input.targets.length>10000||new Set(input.targets.map(i=>i.id)).size!==input.targets.length)throw Error('Selección global inválida.');
   const definition=RecordFields.definitions[input.field];
   if(typeof input.value!=='string'||input.value&&definition.options&&!definition.options.includes(input.value))throw Error('Elegí un valor del listado.');
   if(input.field==='author'&&input.value&&!(next.authors||[]).includes(input.value)&&!Object.values(next.images).some(i=>i.record?.author===input.value))throw Error('Elegí un autor de la colección.');
   for(const target of input.targets){if(!next.images[target.id]||!RecordFields.applicable(next.images[target.id],input.field))throw Error('El campo no corresponde a una imagen seleccionada.');patchField(next,target.id,target.revision,input.field,input.value);}
   await commit(next);return {images:input.targets.map(i=>clone(current.images[i.id])),authors:clone(current.authors||[])};
  }
  if(action==='add_signature'){
   const name=input.name.trim().replace(/\s+/g,' ');if(!name||name.length>200)throw Error('Escribí una firma de hasta 200 caracteres.');
   let code=Object.keys(next.signatures).find(k=>next.signatures[k].toLocaleLowerCase()===name.toLocaleLowerCase());
   if(!code){const prefix=collectionId==='bixio'?'BIX':'FIR',pattern=new RegExp('^'+prefix+'-(\\d+)$'),max=Math.max(0,...Object.keys(next.signatures).map(k=>Number(k.match(pattern)?.[1]||0)));code=prefix+'-'+String(max+1).padStart(2,'0');next.signatures[code]=name;await commit(next);}
   return {code,signatures:clone(current.signatures)};
  }
  throw Error('Operación desconocida.');
 }
 return {list,open,connect,disconnect,resume,create,commit,imageEntries,url,mutate,requireAuth,get db(){return clone(current);},get id(){return collectionId;},get connected(){return !!accountId&&auth.get()?.user?.id===accountId;},image(id){return clone(current?.images[id]||null);}};
})();
