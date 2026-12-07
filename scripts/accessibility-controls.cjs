const fs=require('fs'),path=require('path'),parser=require('@babel/parser'),traverse=require('@babel/traverse').default;
const changes=[],unresolved=[];const names={X:'Close',XCircle:'Cancel',Plus:'Add',Trash:'Delete',Trash2:'Delete',Edit:'Edit',Edit2:'Edit',Edit3:'Edit',Pencil:'Edit',Eye:'View details',MoreHorizontal:'More actions',MoreVertical:'More actions',ChevronLeft:'Previous',ChevronRight:'Next',ChevronUp:'Move up',ChevronDown:'Expand',Search:'Search',Download:'Download',Upload:'Upload',RefreshCw:'Refresh',Copy:'Copy',Send:'Send',Check:'Confirm',CheckCircle:'Confirm',ArrowLeft:'Go back',ArrowRight:'Continue',Settings:'Settings',Menu:'Open navigation',Filter:'Filter'};
function scan(dir){for(const f of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,f.name);if(f.isDirectory()){if(!['docs','__tests__'].includes(f.name))scan(file);continue;}if(!/\.[jt]sx$/.test(file)||file.endsWith('.md.jsx'))continue;let s=fs.readFileSync(file,'utf8'),ast;try{ast=parser.parse(s,{sourceType:'module',plugins:['jsx','typescript']});}catch{continue;}const edits=[];let labels=0,modals=0;
traverse(ast,{JSXElement(p){const n=p.node,o=n.openingElement;if(o.name.type!=='JSXIdentifier')return;const tag=o.name.name;
if(['Button','button'].includes(tag)&&!o.attributes.some(a=>a.type==='JSXAttribute'&&['aria-label','aria-labelledby'].includes(a.name.name))){
 const children=n.children.filter(c=>c.type!=='JSXText'||c.value.trim());
 const icons=children.filter(c=>c.type==='JSXElement');
 if(children.length===1&&icons.length===1){const icon=icons[0].openingElement.name;if(icon.type==='JSXIdentifier'&&(icon.name==='svg'||/^[A-Z]/.test(icon.name))){const title=o.attributes.find(a=>a.type==='JSXAttribute'&&a.name.name==='title');let label=title?.value? s.slice(title.value.start,title.value.end):null;
 if(!label&&icon.name!=='Icon'&&icon.name!=='svg')label=JSON.stringify(names[icon.name]||icon.name.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/\d+$/,''));
 if(label){edits.push({start:o.name.end,end:o.name.end,text:` aria-label=${label}`});labels++;}else unresolved.push({file,line:o.loc.start.line,kind:'dynamic-icon-button'});
 }} }
if(file.includes('Modal')&&tag==='div'&&n.closingElement&&p.scope.hasBinding('onClose')){const c=o.attributes.find(a=>a.type==='JSXAttribute'&&a.name.name==='className');if(c?.value?.type==='StringLiteral'&&c.value.value.includes('fixed')&&c.value.value.includes('inset-0')){
 if(p.findParent(a=>a.isJSXElement()&&/Dialog|Sheet|FocusManagedDialog/.test(a.node.openingElement.name.name||'')))return;
 if(p.findParent(a=>a.isJSXElement()&&s.slice(a.node.openingElement.start,a.node.openingElement.end).includes('inset-0')))return;
 const title=path.basename(file).replace(/\.[jt]sx$/,'').replace(/Modal$/,'').replace(/([a-z])([A-Z])/g,'$1 $2');
 edits.push({start:n.start,end:n.start,text:`<FocusManagedDialog title=${JSON.stringify(title)} onClose={onClose}>`},{start:n.end,end:n.end,text:'</FocusManagedDialog>'});modals++;
 }}
}});
if(edits.length){for(const e of edits.sort((a,b)=>b.start-a.start))s=s.slice(0,e.start)+e.text+s.slice(e.end);if(modals)s="import FocusManagedDialog from '@/components/ui/FocusManagedDialog';\n"+s;fs.writeFileSync(file,s);changes.push({file,labels,modals});}}}scan('src');fs.writeFileSync('docs/priority-fixes/accessibility-changes.json',JSON.stringify({changes,unresolved},null,2)+'\n');console.log(JSON.stringify({files:changes.length,labels:changes.reduce((n,x)=>n+x.labels,0),modals:changes.reduce((n,x)=>n+x.modals,0),unresolved}));
