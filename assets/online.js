'use strict';
let collectionBusy=false;
const setNotice=text=>$('#notice').textContent=text;
function downloadBackup(){const snapshot=CatalogStore.db;if(active&&dirty&&snapshot.images[active.id]){snapshot.images[active.id].record=recordForEditing(record);snapshot.images[active.id].status='draft';}const blob=new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='prodigo-'+CatalogStore.id+'-respaldo.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function collections(){const index=await CatalogStore.list();$('#collection').replaceChildren();for(const c of index.collections)$('#collection').add(new Option(c.name,c.id));$('#collection').value=CatalogStore.id;}
function guarded(){if(collectionBusy||busy){setNotice('Esperá a que termine la operación en curso.');return false;}if(dirty){setNotice('Guardá o cerrá la ficha antes de cambiar de colección.');return false;}return true;}
function lock(value){collectionBusy=value;for(const id of ['collection','new-collection','import','import-json','refresh','resume','connect'])$('#'+id).disabled=value;}
$('#backup').onclick=downloadBackup;$('#backup-current').onclick=downloadBackup;
function accountButton(){$('#connect').textContent=CatalogStore.connected?'Cerrar sesión':'Iniciar sesión';}
$('#connect').onclick=async()=>{if(!guarded())return;if(CatalogStore.connected){lock(true);try{await CatalogStore.disconnect();accountButton();await CatalogStore.open(CatalogStore.id);await load();setNotice('Sesión de Pródigo cerrada.');}catch(e){setNotice(e.message);}finally{lock(false);}return;}$('#connection-error').textContent='';$('#connection').showModal();$('#account-identity').focus();};
$('#cancel-connect').onclick=()=>$('#connection').close();$('#connection').addEventListener('close',()=>$('#account-password').value='');
$('#connection-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await CatalogStore.connect($('#account-identity').value,$('#account-password').value);accountButton();await CatalogStore.open(CatalogStore.id);await collections();await load();$('#connection').close();setNotice('Sesión iniciada. Los cambios se guardan en Supabase.');}catch(error){$('#connection-error').textContent=error.message;}finally{$('#account-password').value='';b.disabled=false;if(db)lock(false);}};
$('#new-collection').onclick=()=>{if(!guarded())return;try{CatalogStore.requireAuth();$('#collection-error').textContent='';$('#collection-dialog').showModal();$('#collection-name').focus();}catch(e){setNotice(e.message);}};
$('#cancel-collection').onclick=()=>$('#collection-dialog').close();$('#collection-form').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{await CatalogStore.create($('#collection-name').value.trim());await collections();await load();$('#collection-dialog').close();setNotice('Colección creada. Ya podés leer su carpeta de imágenes.');}catch(error){$('#collection-error').textContent=error.message;}finally{e.submitter.disabled=false;}};
$('#collection').onchange=async e=>{if(!guarded()){e.target.value=CatalogStore.id;return;}lock(true);try{await CatalogStore.open(e.target.value);await load();setNotice('Colección cargada.');}catch(error){setNotice(error.message);e.target.value=CatalogStore.id;}finally{lock(false);}};
$('#refresh').onclick=async()=>{if(!guarded())return;lock(true);try{await CatalogStore.open(CatalogStore.id);await load();setNotice('Colección actualizada.');}catch(e){setNotice(e.message);}finally{lock(false);}};
$('#import').onclick=()=>{if(!guarded())return;try{CatalogStore.requireAuth();$('#local-folder').click();}catch(e){setNotice(e.message);}};
$('#local-folder').onchange=async event=>{
 const files=[...event.target.files].filter(f=>/\.(tiff?|jpe?g|png|webp)$/i.test(f.name));event.target.value='';if(!files.length)return;
 if(!guarded())return;lock(true);let saved=0,skipped=0;
 try{
  CatalogStore.requireAuth();let next=CatalogStore.db,extra=[],batch=0;
  for(let n=0;n<files.length;n++){
   const file=files[n],parts=(file.webkitRelativePath||file.name).split('/'),rootName=parts.length>1?parts.shift():'Imágenes',relative=parts.join('/');
   if(parts.includes('.bixio-vistas')){skipped++;continue;}
   const folder=await OnlineImages.hash(rootName);next.folders[folder]={name:rootName,path:rootName};
   const candidates=Object.values(next.images).filter(i=>i.relative===relative),matching=candidates.filter(i=>next.folders[i.folder]?.name===rootName);
   if(matching.length>1||!matching.length&&candidates.length>1)throw Error('Hay rutas repetidas para '+relative+'. Elegí una carpeta más específica.');
   const previous=matching[0]||(candidates.length===1?candidates[0]:null),id=previous?.id||await OnlineImages.hash(rootName+'/'+relative),fingerprint=(await OnlineImages.hash(file.size+':'+file.lastModified)).slice(0,16);
   if(previous?.media&&previous.fingerprint===fingerprint){skipped++;continue;}
   setNotice(`Preparando y subiendo ${n+1} de ${files.length} · ${relative}`);
   const prepared=await OnlineImages.prepare(file),image=previous?{...previous,folder,fingerprint}:{id,relative,folder,status:'pending',record:{},revision:0,fingerprint};
   extra.push(...await CatalogStore.imageEntries(image,prepared.thumb,prepared.full));next.images[id]=image;batch++;
   if(batch===5||n===files.length-1){await CatalogStore.commit(next,extra);saved+=batch;batch=0;extra=[];next=CatalogStore.db;await load();}
  }
  if(batch){await CatalogStore.commit(next,extra);saved+=batch;await load();}
  setNotice(`${saved} imágenes guardadas en Supabase. ${skipped} ya disponibles o vistas auxiliares omitidas.`);
 }catch(e){setNotice(`${e.message} Se conservaron ${saved} imágenes de esta lectura. Podés volver a elegir la carpeta para retomar.`);}finally{await collections().catch(()=>{});lock(false);}
};
$('#import-json').onclick=()=>{if(!guarded())return;try{CatalogStore.requireAuth();$('#json-file').click();}catch(e){setNotice(e.message);}};
$('#json-file').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file||!guarded())return;lock(true);try{
 const source=JSON.parse(await file.text());if(!source.images||typeof source.images!=='object')throw Error('El archivo no es un respaldo del catalogador.');
 let next=CatalogStore.db,added=0;for(const [oldId,image]of Object.entries(source.images)){
  if(!image||typeof image.relative!=='string')throw Error('El JSON contiene una ruta de imagen inválida.');
  const id=/^[a-f0-9]{64}$/.test(oldId)?oldId:await OnlineImages.hash(oldId);
  if(next.images[id])continue;
  const oldFolder=source.folders?.[image.folder],name=oldFolder?.name||String(oldFolder?.path||'Imágenes').split(/[\\/]/).pop(),folder=await OnlineImages.hash(name);next.folders[folder]={name,path:name};
  next.images[id]={id,relative:image.relative,folder,status:['done','draft','pending'].includes(image.status)?image.status:'pending',record:{...image.record},fieldReviews:{...(image.fieldReviews||{})},revision:0};added++;
 }
 // Reasignar vínculos si el respaldo usa identificadores cortos.
 for(const image of Object.values(next.images))if(image.record.parent&&!/^[a-f0-9]{64}$/.test(image.record.parent))image.record.parent=await OnlineImages.hash(image.record.parent);
 for(const [key,value]of Object.entries(source.signatures||{})){
  if(next.signatures[key]&&next.signatures[key]!==value&&key.startsWith('BIX-'))throw Error('La firma '+key+' tiene otra descripción en esta colección. Importá en una colección nueva para conservar sus códigos.');
  next.signatures[key]=value;
 }
 next.authors=[...new Set([...(next.authors||[]),...(source.authors||[]).filter(v=>typeof v==='string')])];
 // Los respaldos antiguos no incluían el repertorio de firmas: mantener las iniciales.
 for(const key of ['people','objects','highlights'])next.terms[key]=[...new Set([...(next.terms[key]||[]),...(source.terms?.[key]||[])])];
 await CatalogStore.commit(next);await load();await collections();setNotice(`${added} fichas recuperadas. Ahora elegí Leer carpeta de imágenes para generar y publicar sus vistas.`);
 }catch(error){setNotice(error.message);}finally{lock(false);}};
(async()=>{lock(true);try{await RecordFields.loadOptions();await CatalogStore.resume();accountButton();await collections();const id=$('#collection').value||'bixio';await CatalogStore.open(id);await load();setNotice(CatalogStore.connected?'Los cambios se guardan en Supabase.':'Ingresá con tu usuario de Pródigo para catalogar.');}catch(e){setNotice(e.message);}finally{lock(!RecordFields.ready||!db);$('#connect').disabled=false;}})();

window.addEventListener('storage',e=>{if(e.key===ProdigoSession.storageKey){accountButton();if(!dirty&&!busy&&!collectionBusy)CatalogStore.resume().then(async()=>{accountButton();await CatalogStore.open(CatalogStore.id);await load();}).catch(e=>setNotice(e.message));}});
