/* Public photo catalog: Supabase first; the old JSON is a read-only rollout fallback. */
(function(root){
'use strict';
const base='https://wgtircsltokentekqgdq.supabase.co',key='sb_publishable_IiOilYnrWkqTHhvZSLeU_w_F2WS54gi';
const legacy='https://raw.githubusercontent.com/frankhode/prodigo-catalogador/main/';
function mediaURL(path){
 if(typeof path!=='string')return '';
 if(/^media\/[a-z0-9-]+\/[a-f0-9]+-[a-f0-9]+(?:-thumb)?\.(webp|jpg)$/.test(path))return legacy+path;
 if(/^supabase\/[a-z0-9-]+\/[a-f0-9-]{36}(?:-thumb)?\.(webp|jpg)$/.test(path))return base+'/storage/v1/object/public/photo-catalog-media/'+path.slice(9);
 return '';
}
function create(fetcher=root.fetch.bind(root)){
 let mode=null;
 async function json(url,options={}){const r=await fetcher(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(25000),...options});const data=await r.json();if(!r.ok){const e=Error(data?.message||'No se pudo leer el catálogo fotográfico.');e.status=r.status;e.code=data?.code;throw e;}return data;}
 async function rpc(name,body){return json(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body)});}
 async function list(){
  // Recheck on each refresh so an open visor switches when the migration is activated.
  try{const result=await rpc('photo_catalog_index',{});mode='supabase';return result;}
  catch(e){if(mode==='supabase'||e.status!==404||!['PGRST202','PGRST205'].includes(e.code))throw e;mode='legacy';return json(legacy+'data/index.json?v='+Date.now());}
 }
 async function open(id){if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))throw Error('Colección inválida.');if(!mode)await list();const doc=mode==='legacy'?await json(legacy+'data/collections/'+id+'.json?v='+Date.now()):await rpc('photo_catalog_read',{p_id:id});if(!doc)throw Error('Colección inexistente.');return doc;}
 return {list,open,get mode(){return mode;}};
}
root.PhotoCatalogSource={base,key,legacy,mediaURL,create};
if(typeof module!=='undefined'&&module.exports)module.exports=root.PhotoCatalogSource;
})(globalThis);
