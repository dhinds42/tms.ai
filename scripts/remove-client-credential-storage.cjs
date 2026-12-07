const fs=require('fs'),parser=require('@babel/parser'),traverse=require('@babel/traverse').default;const file='src/pages/Settings.jsx';let s=fs.readFileSync(file,'utf8');const ast=parser.parse(s,{sourceType:'module',plugins:['jsx']});const edits=[];const names=new Set(['CREDENTIAL_KEYS','encryptValue','decryptValue','setCredential','getCredential']);
traverse(ast,{
VariableDeclaration(p){if(p.node.declarations.some(d=>d.id.type==='Identifier'&&names.has(d.id.name))){edits.push({start:p.node.start,end:p.node.end,text:''});return;}for(const d of p.node.declarations){if(d.id.type==='Identifier'&&d.id.name.startsWith('handleSave')&&d.init?.type==='ArrowFunctionExpression'&&s.slice(d.init.start,d.init.end).includes('setCredential('))edits.push({start:p.node.start,end:p.node.end,text:''});}},
ExpressionStatement(p){if(p.node.expression.type==='CallExpression'&&p.node.expression.callee.name==='useEffect'&&s.slice(p.node.start,p.node.end).includes('getCredential('))edits.push({start:p.node.start,end:p.node.end,text:''});},
JSXElement(p){const n=p.node;if(n.openingElement.name.name!=='TabsContent')return;const value=n.openingElement.attributes.find(a=>a.type==='JSXAttribute'&&a.name.name==='value')?.value?.value;if(!value||['users','production'].includes(value))return;edits.push({start:n.start,end:n.end,text:`<TabsContent value=${JSON.stringify(value)}><ServerIntegrationNotice name=${JSON.stringify(value[0].toUpperCase()+value.slice(1))} /></TabsContent>`});},
});
for(const e of edits.sort((a,b)=>b.start-a.start))s=s.slice(0,e.start)+e.text+s.slice(e.end);
s="import ServerIntegrationNotice from '@/components/settings/ServerIntegrationNotice';\n"+s;
s=s.replace('🔐 Secure Credential Storage','Server-side credential storage required').replace('All credentials are encrypted and stored securely. Access is controlled by your operating mode.','Provider credentials belong in server-side Secrets. Browser credential storage has been disabled.');
fs.writeFileSync(file,s);
