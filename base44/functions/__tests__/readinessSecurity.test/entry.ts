import { webcrypto, createHmac } from 'node:crypto';
import { verifyWebhookSignature, verifyBoundWebhook } from '../../../shared/security/webhookSignatures';
import { runRlsVerification, handleTestRls, type RlsProbeClient, type PublicProbe } from '../../../shared/security/rlsVerification';
Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
const secret='synthetic-test-secret-that-is-not-deployed';
const sign=(body:string):string=>createHmac('sha256',secret).update(body).digest('hex');
describe('server HMAC boundary',()=>{
 test('verifies raw Unicode bytes and rejects altered whitespace',async()=>{
  const body='{"organization_id":"org-a","message":"Café 🚚"}';
  expect(await verifyWebhookSignature(body,sign(body),secret)).toBe(true);
  expect(await verifyWebhookSignature(body+' ',sign(body),secret)).toBe(false);
 });
 test.each(['','x','aa','g'.repeat(64),'aa'.repeat(33),'sha256='+'a'.repeat(64)])('rejects malformed signature %p without a timing-length exception',async signature=>expect(await verifyWebhookSignature('{}',signature,secret)).toBe(false));
 test('rejects wrong or empty secrets and wrong valid-length signatures',async()=>{
  expect(await verifyWebhookSignature('{}',sign('{}'),'wrong')).toBe(false);
  expect(await verifyWebhookSignature('{}',sign('{}'),'')).toBe(false);
  expect(await verifyWebhookSignature('{}','0'.repeat(64),secret)).toBe(false);
 });
 const binding={organizationId:'org-a',provider:'denim' as const,secret,signatureHeader:'X-QA-Signature'};
 const request=(body:string,signature=sign(body))=>new Request('https://example.invalid/webhook',{method:'POST',headers:{'X-QA-Signature':signature},body});
 test('rejects missing provider binding; body organization cannot select a tenant',async()=>{
  expect((await verifyBoundWebhook(request('{}'),null)).ok).toBe(false);
  expect(await verifyBoundWebhook(request('{"organization_id":"org-b"}'),binding)).toMatchObject({ok:false,status:401});
  expect(await verifyBoundWebhook(request('{"organization_id":"org-a"}'),binding)).toMatchObject({ok:true,organizationId:'org-a'});
 });
 test('signature is checked before JSON and wrong signature never reaches payload handling',async()=>{
  expect(await verifyBoundWebhook(request('not-json','0'.repeat(64)),binding)).toMatchObject({ok:false,status:401});
  expect(await verifyBoundWebhook(request('not-json'),binding)).toMatchObject({ok:false,status:400});
  expect(await verifyBoundWebhook(request('[]'),binding)).toMatchObject({ok:false,status:400});
 });
 test('bounds streamed request size',async()=>expect(await verifyBoundWebhook(request('a'.repeat(1048577)),binding)).toMatchObject({ok:false,status:413}));
});
const trackingToken='a'.repeat(48);
function fixture(leak=false,inherit=true):{a:RlsProbeClient;b:RlsProbeClient;publicProbe:PublicProbe}{
 const loads=[{id:'load-a',org_id:'org-a',load_number:'RLS-QA-A',status:'in_transit',tracking_token:trackingToken,tracking_expires_at:new Date(Date.now()+86400000).toISOString()},{id:'load-b',org_id:'org-b',load_number:'RLS-QA-B',status:'available'}];
 function client(organization:string,user:string):RlsProbeClient{
  let document:Record<string,unknown>|undefined;
  return{auth:{me:async()=>({id:user,role:'user',org_id:organization})},entities:{
   Membership:{filter:jest.fn().mockResolvedValue([{user_id:user,org_id:organization,status:'active'}])},
   Organization:{get:jest.fn(async id=>({id,is_active:true}))},
   Load:{get:jest.fn(async id=>{const row=loads.find(l=>l.id===id);if(!row||(!leak&&row.org_id!==organization))throw{status:404};return row;}),filter:jest.fn(async query=>loads.filter(l=>l.id===query.id&&(leak||l.org_id===organization)))},
   Document:{create:jest.fn(async data=>{document={...data,id:'document-qa',...(inherit?{org_id:organization}:{})};return document;}),get:jest.fn(async()=>document),delete:jest.fn(async()=>{document=undefined;return true;})},
  }};
 }
 return{a:client('org-a','user-a'),b:client('org-b','user-b'),publicProbe:{getLoad:jest.fn(async()=>{throw{status:404};}),lookup:jest.fn(async token=>token===trackingToken?{status:200,body:{found:true,data:{reference_number:'RLS-QA-A',status:'in_transit',eta:'2026-12-08'}}}:{status:404,body:{found:false}})}};
}
const options={organizationId:'org-a',otherOrganizationId:'org-b',loadAId:'load-a',loadBId:'load-b',trackingToken,allowTestDocumentWrite:true,privateFileUri:'private://synthetic-qa-file'};
describe('RLS verification reports actual probe behavior',()=>{
 test('positive controls, real negative reads, creation/readback and public endpoint all pass',async()=>{
  const f=fixture();const result=await runRlsVerification(f.a,f.b,f.publicProbe,options);expect(result.overall).toBe('PASS');
  expect(f.a.entities.Document.create).toHaveBeenCalledWith(expect.not.objectContaining({org_id:expect.anything()}));
  expect(f.a.entities.Document.delete).toHaveBeenCalledWith('document-qa');
 });
 test('detects tenant leaks instead of using a service client to fake isolation',async()=>{
  const f=fixture(true);expect((await runRlsVerification(f.a,f.b,f.publicProbe,options)).checks.find(c=>c.name==='tenant_isolation')?.status).toBe('FAIL');
 });
 test('requires positive existing fixtures; a nonexistent foreign ID cannot pass',async()=>{
  const f=fixture();expect((await runRlsVerification(f.a,f.b,f.publicProbe,{...options,loadBId:'nonexistent'})).overall).toBe('BLOCKED');
 });
 test('rejects admin probes and duplicate organizations',async()=>{
  const f=fixture();f.a.auth.me=async()=>({id:'admin',role:'admin',org_id:'org-a'});
  expect((await runRlsVerification(f.a,f.b,f.publicProbe,options)).overall).toBe('BLOCKED');
  const g=fixture();expect((await runRlsVerification(g.a,g.b,g.publicProbe,{...options,otherOrganizationId:'org-a'})).overall).toBe('BLOCKED');
 });
 test('read-only mode reports inheritance blocked, not passed',async()=>{
  const f=fixture();const report=await runRlsVerification(f.a,f.b,f.publicProbe,{...options,allowTestDocumentWrite:false});
  expect(report.checks.find(c=>c.name==='document_inheritance')?.status).toBe('BLOCKED');expect(f.a.entities.Document.create).not.toHaveBeenCalled();
 });
 test('detects missing inheritance and failed cleanup',async()=>{
  const f=fixture(false,false);expect((await runRlsVerification(f.a,f.b,f.publicProbe,options)).checks.find(c=>c.name==='document_inheritance')?.status).toBe('FAIL');
  const g=fixture();g.a.entities.Document.delete=async()=>{throw new Error('cleanup denied');};expect((await runRlsVerification(g.a,g.b,g.publicProbe,options)).checks).toContainEqual(expect.objectContaining({name:'document_fixture_cleanup',status:'FAIL'}));
 });
 test('rejects financial fields and direct anonymous entity access',async()=>{
  const f=fixture();f.publicProbe.lookup=async token=>token===trackingToken?{status:200,body:{found:true,data:{reference_number:'RLS-QA-A',status:'in_transit',customer_rate:4000}}}:{status:404,body:{found:false}};
  expect((await runRlsVerification(f.a,f.b,f.publicProbe,options)).checks.find(c=>c.name==='public_tracking')?.status).toBe('FAIL');
  const g=fixture();g.publicProbe.getLoad=async()=>({id:'load-a'});expect((await runRlsVerification(g.a,g.b,g.publicProbe,options)).overall).toBe('FAIL');
 });
 test('API rejects non-admin and mismatched organization before making probes',async()=>{
  const f=fixture();const factory=jest.fn(()=>f.a);const req=(org:string)=>new Request('https://example.invalid/test',{method:'POST',body:JSON.stringify({organization_id:org})});
  expect((await handleTestRls(req('org-a'),f.a,factory,f.publicProbe)).status).toBe(403);
  f.a.auth.me=async()=>({id:'user-a',role:'admin',org_id:'org-a'});
  expect((await handleTestRls(req('org-b'),f.a,factory,f.publicProbe)).status).toBe(403);expect(factory).not.toHaveBeenCalled();
  const response=await handleTestRls(req('org-a'),f.a,factory,f.publicProbe);expect((await response.json()).overall).toBe('BLOCKED');
 });
});
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ServerIntegrationNotice from '../../../../src/components/settings/ServerIntegrationNotice';
test('server setup notice has no credential input or fake connected status',()=>{
 const html=renderToStaticMarkup(createElement(ServerIntegrationNotice,{name:'Tracking'}));
 expect(html).toContain('server setup required');expect(html).not.toContain('<input');expect(html).not.toContain('stored securely');
});
test('an expired probe session is blocked rather than counted as successful tenant isolation',async()=>{
 const f=fixture();const original=f.a.entities.Load.get;
 f.a.entities.Load.get=async id=>{if(id==='load-b')throw{status:401};return original(id);};
 expect((await runRlsVerification(f.a,f.b,f.publicProbe,options)).checks.find(c=>c.name==='tenant_isolation')?.status).toBe('BLOCKED');
});
test('explicit forbidden filter responses satisfy negative controls after positive reads',async()=>{
 const f=fixture();f.a.entities.Load.filter=async()=>{throw{status:403};};f.b.entities.Load.filter=async()=>{throw{status:403};};
 expect((await runRlsVerification(f.a,f.b,f.publicProbe,options)).checks.find(c=>c.name==='tenant_isolation')?.status).toBe('PASS');
});
test('public projection cannot disclose coordinates without fixture opt-in',async()=>{
 const f=fixture();f.publicProbe.lookup=async token=>token===trackingToken?{status:200,body:{found:true,data:{reference_number:'RLS-QA-A',status:'in_transit',current_lat:41,current_lng:-82}}}:{status:404,body:{found:false}};
 expect((await runRlsVerification(f.a,f.b,f.publicProbe,options)).checks.find(c=>c.name==='public_tracking')?.status).toBe('FAIL');
});
