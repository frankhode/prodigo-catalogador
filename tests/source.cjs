const assert=require('node:assert/strict'),source=require('../assets/photo-source.js');
(async()=>{
 let available=false,failed=false,requests=[];
 const reader=source.create(async(url,o={})=>{requests.push(url);if(failed)return {ok:false,status:503,json:async()=>({message:'No connection'})};if(url.includes('/rpc/')&&!available)return {ok:false,status:404,json:async()=>({code:'PGRST202'})};return {ok:true,json:async()=>url.includes('index.json')||url.endsWith('_index')?{collections:[{id:'bixio',version:available?'supa':'old'}]}:{id:'bixio'}}});
 assert.equal((await reader.list()).collections[0].version,'old');assert.equal(reader.mode,'legacy');await reader.open('bixio');
 available=true;assert.equal((await reader.list()).collections[0].version,'supa');assert.equal(reader.mode,'supabase');await reader.open('bixio');
 const count=requests.filter(u=>u.includes('githubusercontent')).length;available=false;await assert.rejects(reader.list());assert.equal(requests.filter(u=>u.includes('githubusercontent')).length,count);
 failed=true;await assert.rejects(reader.list(),/No connection/);
 await assert.rejects(()=>reader.open('../private'),/inválida/);
 assert(source.mediaURL('supabase/bixio/00000000-0000-0000-0000-000000000001-thumb.webp').includes('/photo-catalog-media/bixio/'));
 assert.equal(source.mediaURL('https://example.com/a.webp'),'');assert.equal(source.mediaURL('supabase/../../private.webp'),'');
 const fs=require('node:fs'),path=require('node:path');for(const rel of ['prodigo-dashboard/js/photo-source.js','prodigo_colecciones_fotograficas/photo-source.js'])if(fs.existsSync(path.join(__dirname,'../..',rel)))assert.equal(fs.readFileSync(path.join(__dirname,'../..',rel),'utf8'),fs.readFileSync(path.join(__dirname,'../assets/photo-source.js'),'utf8'));
 console.log('PASS: cambio de fuente al activar, errores sin volver a datos viejos, URLs limitadas y lectores idénticos.');
})().catch(e=>{console.error(e);process.exitCode=1});
