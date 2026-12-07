import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const destination=path.join(root,'docs/qwen/entity-schema-candidates');mkdirSync(destination,{recursive:true});
const admin={user_condition:{role:'admin'}};
const tenant={$and:[{'data.org_id':'{{user.data.org_id}}'},{'data.org_id':{$ne:null}},{'data.org_id':{$ne:''}}]};
for(const name of ['Load','Customer','Carrier','Document']){
 const schema=JSON.parse(readFileSync(path.join(root,'base44/entities',name+'.jsonc'),'utf8'));
 schema.required=[...new Set([...(schema.required||[]),'org_id'])];
 schema.rls=Object.fromEntries(['read','create','update','delete'].map(operation=>[operation,{$or:[admin,tenant]}]));
 if(name==='Load')Object.assign(schema.properties,{tracking_expires_at:{type:'string',format:'date-time'},tracking_revoked_at:{type:'string',format:'date-time'},tracking_location_enabled:{type:'boolean',default:false}});
 writeFileSync(path.join(destination,name+'.json'),JSON.stringify(schema,null,2)+'\n');
}
const membership=JSON.parse(readFileSync(path.join(root,'base44/entities/Membership.jsonc'),'utf8'));
membership.rls={read:{$or:[admin,{'data.user_id':'{{user.id}}'}]},create:admin,update:admin,delete:admin};
writeFileSync(path.join(destination,'Membership.json'),JSON.stringify(membership,null,2)+'\n');
console.log('Wrote review candidates only. Managed base44/entities snapshots are unchanged; nothing deployed.');
