import {
  authenticateOrganizationUser, requireOrganization, identifier, recordOf,
  organizationErrorResponse, PRIVATE_RESPONSE_HEADERS, type OrganizationClient,
} from './organizationContext.ts';
import { runRlsVerification, type PublicProbe, type RlsProbeClient } from './rlsVerification.ts';

export interface AcceptanceClient extends RlsProbeClient {
  entities: RlsProbeClient['entities'] & {
    Load: {
      get(id: string): Promise<unknown>;
      list(sort?: string, limit?: number, skip?: number): Promise<unknown>;
      filter(query: Record<string, unknown>, sort?: string, limit?: number): Promise<unknown>;
      update(id: string, data: Record<string, unknown>): Promise<unknown>;
    };
  };
}
export interface AcceptanceBinding {
  app_id: string;
  organization_a: string;
  organization_b: string;
  load_a: string;
  load_b: string;
  isolated: true;
  expires_at: string;
  private_file_uri?: string;
}
export interface GateCheck {
  status: 'PASS' | 'BLOCKED';
  reason: string;
  security_failure: boolean;
}
const checkNames = ['cross_tenant_read', 'cross_tenant_update', 'document_inheritance', 'public_tracking', 'cleanup'] as const;
type CheckName = typeof checkNames[number];
export interface AcceptanceReport {
  version: 1;
  run_id: string;
  overall: 'PASS' | 'BLOCKED';
  security_failure: boolean;
  checks: Record<CheckName, GateCheck>;
}
const blocked = (reason: string, security_failure = false): GateCheck => ({ status: 'BLOCKED', reason, security_failure });
const pass = (reason: string): GateCheck => ({ status: 'PASS', reason, security_failure: false });
export function blockedAcceptance(reason: string): AcceptanceReport {
  return {
    version: 1, run_id: crypto.randomUUID(), overall: 'BLOCKED', security_failure: false,
    checks: Object.fromEntries(checkNames.map(name => [name, blocked(reason)])) as AcceptanceReport['checks'],
  };
}
export function parseAcceptanceBinding(value: string | undefined, appId: string, now = Date.now()): AcceptanceBinding | null {
  try {
    const data = recordOf(JSON.parse(value ?? 'null') as unknown);
    if (!data || data.app_id !== appId || data.isolated !== true ||
      !['organization_a', 'organization_b', 'load_a', 'load_b'].every(key => identifier(data[key])) ||
      data.organization_a === data.organization_b || data.load_a === data.load_b ||
      typeof data.expires_at !== 'string') return null;
    const expiry = Date.parse(data.expires_at);
    if (!Number.isFinite(expiry) || expiry <= now || expiry - now > 86400000) return null;
    if (data.private_file_uri !== undefined && (typeof data.private_file_uri !== 'string' ||
      !data.private_file_uri.startsWith('private://') || data.private_file_uri.length > 2048)) return null;
    return data as unknown as AcceptanceBinding;
  } catch { return null; }
}
function denied(error: unknown): boolean {
  // An expired session (401), timeout, 429 or outage is never evidence of isolation.
  return [403, 404].includes(Number(recordOf(error)?.status));
}
async function negativeRead(work: () => Promise<unknown>, list: boolean): Promise<boolean> {
  try {
    const result = await work();
    return list ? Array.isArray(result) && result.length === 0 : false;
  } catch (error: unknown) { if (denied(error)) return true; throw error; }
}
function fixture(value: unknown, id: string, org: string): Record<string, unknown> | null {
  const data = recordOf(value);
  return data?.id === id && data.org_id === org &&
    typeof data.load_number === 'string' && data.load_number.startsWith('RLS-QA-') &&
    typeof data.reference_number === 'string' && data.reference_number.startsWith('RLS-QA-') ? data : null;
}

export async function runTenantIsolationAcceptance(
  a: AcceptanceClient, b: AcceptanceClient, publicProbe: PublicProbe,
  binding: AcceptanceBinding, allowMutations = false,
): Promise<AcceptanceReport> {
  const report = blockedAcceptance('Not executed');
  let loadA: Record<string, unknown>, loadB: Record<string, unknown>;
  try {
    const [ua, ub] = await Promise.all([authenticateOrganizationUser(a), authenticateOrganizationUser(b)]);
    if (ua.id === ub.id || ua.role !== 'user' || ub.role !== 'user') {
      return blockedAcceptance('Two distinct regular-user sessions are required; administrator probes are not accepted');
    }
    await Promise.all([requireOrganization(a, ua, binding.organization_a), requireOrganization(b, ub, binding.organization_b)]);
    const [ra, rb] = await Promise.all([a.entities.Load.get(binding.load_a), b.entities.Load.get(binding.load_b)]);
    const pa = fixture(ra, binding.load_a, binding.organization_a), pb = fixture(rb, binding.load_b, binding.organization_b);
    if (!pa || !pb || pa.reference_number === pb.reference_number) return blockedAcceptance('Both owned RLS-QA fixtures and distinct references must be positively verified');
    loadA = pa; loadB = pb;
    // Positive controls demonstrate the reference filter works before an empty negative result counts.
    for (const [owner, load] of [[a, loadA], [b, loadB]] as const) {
      const rows = await owner.entities.Load.filter({ reference_number: load.reference_number }, undefined, 2);
      if (!Array.isArray(rows) || rows.length !== 1 || recordOf(rows[0])?.id !== load.id) {
        return blockedAcceptance('Owned exact-reference query did not uniquely return its fixture');
      }
    }
  } catch { return blockedAcceptance('Session, active membership or owned fixture validation unavailable'); }

  let readViolation = false;
  try {
    for (const [foreign, load, ownOrg, ownLoad] of [[b, loadA, binding.organization_b, loadB], [a, loadB, binding.organization_a, loadA]] as const) {
      // List every page: absence from a truncated first page cannot produce PASS.
      let ownSeen = false, completed = false;
      for (let page = 0; page < 20; page++) {
        const rows = await foreign.entities.Load.list('id', 100, page * 100);
        if (!Array.isArray(rows)) throw new Error('Invalid list envelope');
        if (rows.some(row => recordOf(row)?.org_id !== ownOrg)) readViolation = true;
        if (rows.some(row => recordOf(row)?.id === ownLoad.id)) ownSeen = true;
        if (rows.length < 100) { completed = true; break; }
      }
      if (!completed || !ownSeen) throw new Error('List coverage unavailable');
      const byId = await negativeRead(() => foreign.entities.Load.get(String(load.id)), false);
      if (!byId) readViolation = true;
      const byFilter = await negativeRead(() => foreign.entities.Load.filter({ id: load.id }, undefined, 2), true);
      if (!byFilter) readViolation = true;
      const byReference = await negativeRead(() => foreign.entities.Load.filter({ reference_number: load.reference_number }, undefined, 2), true);
      if (!byReference) readViolation = true;
    }
    report.checks.cross_tenant_read = !readViolation ? pass('Both sessions deny foreign ID/filter/reference reads and complete lists contain only their own organization') : blocked('Cross-tenant or unowned load visibility was observed', true);
  } catch { report.checks.cross_tenant_read = blocked(readViolation ? 'Visibility violation observed; additional probes unavailable' : 'Read/list probe unavailable or pagination incomplete; no isolation pass claimed', readViolation); }

  const canWrite = allowMutations && Date.parse(binding.expires_at) > Date.now() && report.checks.cross_tenant_read.status === 'PASS';
  report.checks.cleanup = pass('No temporary document or update was created');
  if (!canWrite) report.checks.cross_tenant_update = blocked('Explicit isolated-fixture mutation opt-in and passing read checks required');
  else {
    let updateSafe = true, updateUnavailable = false;
    for (const [owner, foreign, load] of [[a, b, loadA], [b, a, loadB]] as const) {
      let deniedWrite = false;
      try {
        await foreign.entities.Load.update(String(load.id), { reference_number: `RLS-QA-DENIED-${report.run_id}` });
        updateSafe = false; // Success acknowledgment is a violation even if a hook ignores the field.
      } catch (error: unknown) { if (denied(error)) deniedWrite = true; else updateUnavailable = true; }
      try {
        const after = recordOf(await owner.entities.Load.get(String(load.id)));
        if (!after || after.org_id !== load.org_id) { updateUnavailable = true; continue; }
        if (after.reference_number !== load.reference_number) {
          updateSafe = false;
          // Restore only the known isolated fixture through its owner, then verify persistence.
          await owner.entities.Load.update(String(load.id), { reference_number: load.reference_number });
          const restored = recordOf(await owner.entities.Load.get(String(load.id)));
          if (restored?.reference_number !== load.reference_number) throw new Error('Restore failed');
        }
      } catch { report.checks.cleanup = blocked('Fixture restoration could not be verified; operator review required', true); updateUnavailable = true; }
      if (!deniedWrite && !updateUnavailable) updateSafe = false;
    }
    report.checks.cross_tenant_update = !updateSafe ? blocked('A foreign update was accepted or persisted; dispatch remains blocked', true) : updateUnavailable ? blocked('Update denial or owner readback unavailable') : pass('Both foreign updates were denied with 403/404 and owner readbacks retained the original references');
  }

  // Reuse the tested document inheritance and public projection verifier from PR #4.
  let documentAttempted = false, documentDeleted = false;
  const cleanupAwareA: AcceptanceClient = { ...a, entities: { ...a.entities, Document: {
    async create(data) { documentAttempted = true; return await a.entities.Document.create(data); },
    get: id => a.entities.Document.get(id),
    async delete(id) {
      const result = await a.entities.Document.delete(id);
      try { await a.entities.Document.get(id); }
      catch (error: unknown) { if (Number(recordOf(error)?.status) === 404) { documentDeleted = true; return result; } throw error; }
      throw new Error('Deleted document remains visible');
    },
  } } };
  const previous = await runRlsVerification(cleanupAwareA, b, publicProbe, {
    organizationId: binding.organization_a, otherOrganizationId: binding.organization_b,
    loadAId: binding.load_a, loadBId: binding.load_b,
    trackingToken: typeof loadA.tracking_token === 'string' ? loadA.tracking_token : undefined,
    allowTestDocumentWrite: canWrite && !report.checks.cross_tenant_update.security_failure,
    privateFileUri: binding.private_file_uri,
  });
  for (const name of ['document_inheritance', 'public_tracking'] as const) {
    const check = previous.checks.find(item => item.name === name);
    report.checks[name] = !check ? blocked('Underlying verifier prerequisites unavailable') : check.status === 'PASS' ? pass(check.detail) : blocked(check.detail, check.status === 'FAIL');
  }
  if (previous.checks.some(check => check.name === 'document_fixture_cleanup' && check.status !== 'PASS')) {
    report.checks.cleanup = blocked('Temporary document deletion failed; operator review required', true);
  }
  if (documentAttempted && !documentDeleted && report.checks.cleanup.status === 'PASS') {
    report.checks.cleanup = blocked('Document creation was attempted but deletion could not be verified; inspect for an unacknowledged fixture');
  }
  if (previous.checks.some(check => check.name === 'tenant_isolation' && check.status === 'FAIL')) {
    report.checks.cross_tenant_read = blocked('Repeated isolation checks observed foreign record access', true);
  }
  // A tracking token must not expand the authenticated user B's entity visibility.
  if (report.checks.public_tracking.status === 'PASS') {
    try {
      const token = loadA.tracking_token;
      const response = typeof token === 'string' ? await publicProbe.lookup(token) : null;
      const envelope = recordOf(response?.body);
      if (!envelope || Object.keys(envelope).some(key => !['found', 'data'].includes(key))) {
        report.checks.public_tracking = blocked('Unexpected public tracking envelope fields', true);
      }
      if (typeof token !== 'string' || !await negativeRead(() => b.entities.Load.filter({ tracking_token: token }, undefined, 2), true)) {
        report.checks.public_tracking = blocked('Tracking token granted foreign authenticated entity visibility', true);
      }
    } catch { report.checks.public_tracking = blocked('Authenticated token-filter probe unavailable', report.checks.public_tracking.security_failure); }
  }
  report.security_failure = Object.values(report.checks).some(check => check.security_failure);
  report.overall = Object.values(report.checks).every(check => check.status === 'PASS') ? 'PASS' : 'BLOCKED';
  return report;
}

export async function handleTenantIsolationAcceptance(
  req: Request, actor: OrganizationClient, factory: (token: string) => AcceptanceClient,
  publicProbe: PublicProbe, binding: AcceptanceBinding | null,
): Promise<Response> {
  if (req.method !== 'POST') return Response.json({ error: 'POST required' }, { status: 405, headers: { ...PRIVATE_RESPONSE_HEADERS, Allow: 'POST' } });
  try {
    const user = await authenticateOrganizationUser(actor);
    if (user.role !== 'admin') return Response.json({ error: 'Administrator required' }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });
    if (!req.body) return Response.json({ error: 'JSON required' }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
    const reader = req.body.getReader(); let bytes = 0; let text = ''; const decoder = new TextDecoder();
    try {
      while (true) {
        const chunk = await reader.read(); if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 4096) { await reader.cancel(); return Response.json({ error: 'Body too large' }, { status: 413, headers: PRIVATE_RESPONSE_HEADERS }); }
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    let body: Record<string, unknown> | null;
    try { body = recordOf(JSON.parse(text) as unknown); } catch { body = null; }
    if (!body || Object.keys(body).some(key => !['organization_id', 'allow_mutations'].includes(key)) ||
      (body.allow_mutations !== undefined && typeof body.allow_mutations !== 'boolean')) return Response.json({ error: 'Only organization_id and boolean allow_mutations accepted' }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
    const context = await requireOrganization(actor, user, body.organization_id);
    if (!binding || context.organizationId !== binding.organization_a) return Response.json(blockedAcceptance('A current server-bound isolated staging configuration is required'), { headers: PRIVATE_RESPONSE_HEADERS });
    const tokenA = req.headers.get('X-RLS-Probe-A'), tokenB = req.headers.get('X-RLS-Probe-B');
    if (!tokenA || !tokenB || tokenA === tokenB || [tokenA, tokenB].some(token => token.length < 32 || token.length > 8192)) return Response.json(blockedAcceptance('Two distinct short-lived regular-user sessions required in protected headers'), { headers: PRIVATE_RESPONSE_HEADERS });
    return Response.json(await runTenantIsolationAcceptance(factory(tokenA), factory(tokenB), publicProbe, binding, body.allow_mutations === true), { headers: PRIVATE_RESPONSE_HEADERS });
  } catch (error: unknown) { return organizationErrorResponse(error); }
}
