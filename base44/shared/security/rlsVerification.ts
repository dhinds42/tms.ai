import { authenticateOrganizationUser, requireOrganization, recordOf, identifier, organizationErrorResponse, PRIVATE_RESPONSE_HEADERS, type OrganizationClient } from './organizationContext.ts';
export type CheckStatus = 'PASS' | 'FAIL' | 'BLOCKED';
export interface RlsCheck { name: string; status: CheckStatus; detail: string }
export interface RlsReport { overall: CheckStatus; checks: RlsCheck[] }
interface LoadProbe { get(id: string): Promise<unknown>; filter(query: { id: string }, sort?: string, limit?: number): Promise<unknown> }
export interface RlsProbeClient extends OrganizationClient {
  entities: OrganizationClient['entities'] & {
    Load: LoadProbe;
    Document: { create(data: Record<string, unknown>): Promise<unknown>; get(id: string): Promise<unknown>; delete(id: string): Promise<unknown> };
  };
}
export interface RlsFixtures {
  organizationId: string; otherOrganizationId: string; loadAId: string; loadBId: string;
  trackingToken?: string; allowTestDocumentWrite?: boolean; privateFileUri?: string;
}
export interface PublicProbe {
  lookup(token: string): Promise<{ status: number; body: unknown }>;
  getLoad(id: string): Promise<unknown>;
}
const names = ['tenant_isolation', 'document_inheritance', 'public_tracking'];
export function blockedRlsReport(detail: string): RlsReport { return { overall: 'BLOCKED', checks: names.map(name => ({ name, status: 'BLOCKED', detail })) }; }
function statusOf(error: unknown): unknown { return recordOf(error)?.status; }
async function denied(work: () => Promise<unknown>, anonymous = false): Promise<boolean> {
  try { await work(); return false; }
  catch (error: unknown) { if ((anonymous ? [401,403,404] : [403,404]).includes(Number(statusOf(error)))) return true; throw error; }
}
async function emptyOrDenied(work: () => Promise<unknown>): Promise<boolean> {
  try { const value = await work(); return Array.isArray(value) && value.length === 0; }
  catch (error: unknown) { if ([403,404].includes(Number(statusOf(error)))) return true; throw error; }
}
const allowedFields = new Set(['reference_number','status','origin_city','origin_state','dest_city','dest_state','pickup_date','delivery_date','eta','current_lat','current_lng','current_location_updated_at']);
export async function runRlsVerification(a: RlsProbeClient, b: RlsProbeClient, publicProbe: PublicProbe, fixtures: RlsFixtures): Promise<RlsReport> {
  const checks: RlsCheck[] = [];
  let loadA: Record<string,unknown>, loadB: Record<string,unknown>;
  try {
    if (!identifier(fixtures.organizationId) || !identifier(fixtures.otherOrganizationId) || fixtures.organizationId === fixtures.otherOrganizationId || !identifier(fixtures.loadAId) || !identifier(fixtures.loadBId)) return blockedRlsReport('Two distinct organizations and known synthetic load fixtures are required');
    const [ua,ub] = await Promise.all([authenticateOrganizationUser(a),authenticateOrganizationUser(b)]);
    if (ua.id === ub.id || ua.role !== 'user' || ub.role !== 'user') return blockedRlsReport('Probe sessions must be two distinct regular app users, not admin/service clients');
    await Promise.all([requireOrganization(a,ua,fixtures.organizationId),requireOrganization(b,ub,fixtures.otherOrganizationId)]);
    const [ra,rb] = await Promise.all([a.entities.Load.get(fixtures.loadAId),b.entities.Load.get(fixtures.loadBId)]);
    const pa=recordOf(ra),pb=recordOf(rb);
    if (!pa || !pb || pa.id !== fixtures.loadAId || pb.id !== fixtures.loadBId || pa.org_id !== fixtures.organizationId || pb.org_id !== fixtures.otherOrganizationId || typeof pa.load_number !== 'string' || !pa.load_number.startsWith('RLS-QA-') || typeof pb.load_number !== 'string' || !pb.load_number.startsWith('RLS-QA-')) return blockedRlsReport('Each user must positively read its own existing RLS-QA- synthetic fixture');
    loadA=pa;loadB=pb;
  } catch { return blockedRlsReport('Probe authentication, membership or positive fixture access could not be verified'); }
  try {
    const [aDenied,bDenied,ab,ba]=await Promise.all([
      denied(()=>a.entities.Load.get(String(loadB.id))), denied(()=>b.entities.Load.get(String(loadA.id))),
      emptyOrDenied(()=>a.entities.Load.filter({id:String(loadB.id)},undefined,2)),emptyOrDenied(()=>b.entities.Load.filter({id:String(loadA.id)},undefined,2)),
    ]);
    const isolated=aDenied&&bDenied&&ab&&ba;
    checks.push({name:'tenant_isolation',status:isolated?'PASS':'FAIL',detail:isolated?'Known foreign fixtures are denied by both get and filter for both real sessions':'At least one foreign fixture read was allowed'});
  } catch { checks.push({name:'tenant_isolation',status:'BLOCKED',detail:'Unexpected API failure; denial was not counted as a pass'}); }
  if (!fixtures.allowTestDocumentWrite) checks.push({name:'document_inheritance',status:'BLOCKED',detail:'Read-only mode: explicit synthetic document-write exercise is required to test creation-time inheritance'});
  else if (typeof fixtures.privateFileUri !== 'string' || !fixtures.privateFileUri.startsWith('private://') || fixtures.privateFileUri.length>2048) checks.push({name:'document_inheritance',status:'BLOCKED',detail:'An existing private synthetic file reference is required'});
  else {
    let createdId: string|undefined;
    try {
      // Deliberately omit org_id. Only the actual platform hook can populate it.
      const created=recordOf(await a.entities.Document.create({load_id:fixtures.loadAId,document_type:'other',file_url:fixtures.privateFileUri,file_name:`RLS-QA-${crypto.randomUUID()}.txt`,notes:'Temporary RLS diagnostic fixture'}));
      if (!created || !identifier(created.id)) throw new Error('No document acknowledgment');
      createdId=created.id;
      const readback=recordOf(await a.entities.Document.get(createdId));
      const inherited=readback?.org_id===fixtures.organizationId&&readback?.load_id===fixtures.loadAId;
      checks.push({name:'document_inheritance',status:inherited?'PASS':'FAIL',detail:inherited?'New document readback inherited its verified parent organization without client stamping':'Created document did not inherit the expected parent ownership'});
    } catch { checks.push({name:'document_inheritance',status:'BLOCKED',detail:'Creation/readback could not complete; no trigger/hook success is claimed'}); }
    finally {
      if(createdId)try{await a.entities.Document.delete(createdId);}catch{checks.push({name:'document_fixture_cleanup',status:'FAIL',detail:'Temporary fixture cleanup failed; operator review required'});}
    }
  }
  try {
    const token=fixtures.trackingToken;
    if(typeof token!=='string'||! /^[A-Za-z0-9_-]{32,128}$/.test(token)||loadA.tracking_token!==token||loadA.tracking_revoked_at||typeof loadA.tracking_expires_at!=='string'||!Number.isFinite(Date.parse(loadA.tracking_expires_at))||Date.parse(loadA.tracking_expires_at)<=Date.now()) checks.push({name:'public_tracking',status:'BLOCKED',detail:'A matching active unexpired token on the synthetic A fixture is required'});
    else {
      const result=await publicProbe.lookup(token);const envelope=recordOf(result.body);const data=recordOf(envelope?.data);
      if(result.status!==200||envelope?.found!==true||!data)checks.push({name:'public_tracking',status:'BLOCKED',detail:'Public endpoint did not return the known active fixture; cannot claim projection acceptance'});
      else {
        const hasCoordinates='current_lat' in data||'current_lng' in data;
        const locationSafe=!hasCoordinates||(loadA.tracking_location_enabled===true&&typeof data.current_lat==='number'&&Number.isFinite(data.current_lat)&&Math.abs(data.current_lat)<=90&&typeof data.current_lng==='number'&&Number.isFinite(data.current_lng)&&Math.abs(data.current_lng)<=180);
        const safe=locationSafe&&Object.keys(data).every(k=>allowedFields.has(k))&&typeof data.status==='string'&&data.reference_number===(loadA.reference_number||loadA.load_number)&&Object.values(data).every(v=>v===null||['string','number'].includes(typeof v));
        const directDenied=await denied(()=>publicProbe.getLoad(fixtures.loadAId),true);
        const invalid=await publicProbe.lookup('invalid');const bad=recordOf(invalid.body);
        const invalidDenied=invalid.status===404&&bad?.found===false;
        checks.push({name:'public_tracking',status:safe&&directDenied&&invalidDenied?'PASS':'FAIL',detail:safe&&directDenied&&invalidDenied?'Anonymous endpoint projection is narrow and direct entity reads/invalid tokens are denied':'Unsafe projection, direct entity access or invalid-token behavior detected'});
      }
    }
  } catch { checks.push({name:'public_tracking',status:'BLOCKED',detail:'Public probe could not complete; no anonymous-security pass is claimed'}); }
  return {overall:checks.some(c=>c.status==='FAIL')?'FAIL':checks.some(c=>c.status==='BLOCKED')?'BLOCKED':'PASS',checks};
}
export async function handleTestRls(req: Request, actorClient: OrganizationClient, probeFactory: (token: string)=>RlsProbeClient, publicProbe: PublicProbe): Promise<Response> {
  if(req.method!=='POST')return Response.json({error:'POST required'},{status:405,headers:PRIVATE_RESPONSE_HEADERS});
  try {
    const actor=await authenticateOrganizationUser(actorClient);
    if(actor.role!=='admin')return Response.json({error:'Administrator required'},{status:403,headers:PRIVATE_RESPONSE_HEADERS});
    const body=recordOf(await req.json().catch(()=>null));if(!body)return Response.json({error:'JSON object required'},{status:400,headers:PRIVATE_RESPONSE_HEADERS});
    const context=await requireOrganization(actorClient,actor,body.organization_id);
    const tokenA=req.headers.get('X-RLS-Probe-A'),tokenB=req.headers.get('X-RLS-Probe-B');
    if(!tokenA||!tokenB||tokenA.length<32||tokenB.length<32||tokenA.length>8192||tokenB.length>8192)return Response.json(blockedRlsReport('Two short-lived regular-user probe sessions must be supplied through protected request headers'),{headers:PRIVATE_RESPONSE_HEADERS});
    if(!identifier(body.other_organization_id)||!identifier(body.load_a_id)||!identifier(body.load_b_id))return Response.json({error:'Valid synthetic fixture IDs required'},{status:400,headers:PRIVATE_RESPONSE_HEADERS});
    const report=await runRlsVerification(probeFactory(tokenA),probeFactory(tokenB),publicProbe,{organizationId:context.organizationId,otherOrganizationId:body.other_organization_id,loadAId:body.load_a_id,loadBId:body.load_b_id,trackingToken:typeof body.tracking_token==='string'?body.tracking_token:undefined,allowTestDocumentWrite:body.allow_test_document_write===true,privateFileUri:typeof body.private_file_uri==='string'?body.private_file_uri:undefined});
    return Response.json(report,{headers:PRIVATE_RESPONSE_HEADERS});
  } catch(error:unknown){return organizationErrorResponse(error);}
}
