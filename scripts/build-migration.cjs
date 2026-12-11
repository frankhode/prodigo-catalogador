'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),schema=fs.readFileSync(path.join(root,'supabase/schema.sql'),'utf8');
const registry=JSON.parse(fs.readFileSync(path.join(root,'data/index.json')));
let sql=schema.replace(/commit;\s*$/,'');
sql+='\n-- Snapshot original: se inserta solo si la colección todavía no existe.\n';
let total=0;
for(const c of registry.collections){
 assert.match(c.id,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
 const db=JSON.parse(fs.readFileSync(path.join(root,c.path)));
 assert.equal(db.version,c.version);assert.equal(db.id,c.id);assert.equal(db.name,c.name);
 const images=Object.values(db.images),done=images.filter(i=>i.status==='done'&&!i.excluded).length;
 assert.equal(images.length,c.total);total+=images.length;
 const json=JSON.stringify(db);assert(!json.includes('$photo_seed$'));
 sql+=`insert into public.photo_catalog_collections(id,name,version,document,total,done,updated_at)\nselect d->>'id',d->>'name',(d->>'version')::uuid,d,${images.length},${done},(d->>'updated')::timestamptz\nfrom (select $photo_seed$${json}$photo_seed$::jsonb d) snapshot\non conflict(id) do nothing;\n`;
}
sql+="notify pgrst,'reload schema';\ncommit;\nselect id,name,total,done,version from public.photo_catalog_collections order by name;\n";
const out=path.join(root,'supabase/202612110001_photographs.sql');fs.writeFileSync(out,sql);
console.log(`${registry.collections.length} colecciones · ${total} imágenes · ${Buffer.byteLength(sql)} bytes → ${out}`);
