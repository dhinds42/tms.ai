import { webcrypto } from 'node:crypto';
import {
  runTenantIsolationAcceptance, parseAcceptanceBinding, handleTenantIsolationAcceptance,
  type AcceptanceClient, type AcceptanceBinding,
} from '../../shared/security/tenantIsolationAcceptance';
import type { PublicProbe } from '../../shared/security/rlsVerification';
Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
const token = 'x'.repeat(48);
function setup(options: { readLeak?: boolean; updateLeak?: boolean; outage?: number; inheritance?: boolean; cleanupFailure?: boolean; publicLeak?: boolean; tokenLeak?: boolean; pagesFull?: boolean; restoreFailure?: boolean } = {}) {
  const binding: AcceptanceBinding = { app_id: 'app-test', organization_a: 'org-a', organization_b: 'org-b', load_a: 'load-a', load_b: 'load-b', isolated: true, expires_at: new Date(Date.now() + 600000).toISOString(), private_file_uri: 'private://synthetic-fixture.pdf' };
  const loads = [
    { id: 'load-a', org_id: 'org-a', load_number: 'RLS-QA-A', reference_number: 'RLS-QA-REF-A', tracking_token: token, tracking_expires_at: new Date(Date.now() + 600000).toISOString() },
    { id: 'load-b', org_id: 'org-b', load_number: 'RLS-QA-B', reference_number: 'RLS-QA-REF-B' },
  ];
  const documents = new Map<string, Record<string, unknown>>();
  function client(org: string, user: string): AcceptanceClient {
    return { auth: { me: jest.fn(async () => ({ id: user, role: 'user', org_id: org })) }, entities: {
      Membership: { filter: jest.fn(async () => [{ user_id: user, org_id: org, status: 'active' }]) },
      Organization: { get: jest.fn(async () => ({ id: org, is_active: true })) },
      Load: {
        get: jest.fn(async id => { const row = loads.find(l => l.id === id); if (!row || (row.org_id !== org && !options.readLeak)) throw { status: options.outage ?? 404 }; return { ...row }; }),
        list: jest.fn(async () => options.pagesFull ? Array.from({ length: 100 }, () => ({ ...loads.find(l => l.org_id === org)! })) : loads.filter(l => options.readLeak || l.org_id === org).map(l => ({ ...l }))),
        filter: jest.fn(async query => loads.filter(l => (l.org_id === org || options.readLeak || (options.tokenLeak && 'tracking_token' in query)) && Object.entries(query).every(([k, v]) => (l as Record<string, unknown>)[k] === v)).map(l => ({ ...l }))),
        update: jest.fn(async (id, patch) => {
          const row = loads.find(l => l.id === id)!;
          if (row.org_id !== org && !options.updateLeak) throw { status: options.outage ?? 403 };
          if (row.org_id === org && options.restoreFailure) throw { status: 503 };
          Object.assign(row, patch); return { ...row };
        }),
      },
      Document: {
        create: jest.fn(async data => { const row = { ...data, id: 'doc-qa', ...(options.inheritance === false ? {} : { org_id: org }) }; documents.set('doc-qa', row); return row; }),
        get: jest.fn(async id => { const row = documents.get(id); if (!row) throw { status: 404 }; return row; }),
        delete: jest.fn(async id => { if (options.cleanupFailure) throw { status: 503 }; documents.delete(id); return null; }),
      },
    } };
  }
  const a = client('org-a', 'user-a'), b = client('org-b', 'user-b');
  const publicProbe: PublicProbe = {
    getLoad: jest.fn(async () => { throw { status: 404 }; }),
    lookup: jest.fn(async value => value === token ? { status: 200, body: { found: true, data: { reference_number: loads[0].reference_number, status: 'in_transit', ...(options.publicLeak ? { customer_rate: 500 } : {}) } } } : { status: 404, body: { found: false } }),
  };
  return { a, b, binding, publicProbe, loads, documents };
}
test('full isolated acceptance passes; actual document create omits org_id and cleanup completes', async () => {
  const f = setup(); const r = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(r.overall).toBe('PASS'); expect(r.security_failure).toBe(false);
  expect(f.a.entities.Document.create).toHaveBeenCalledWith(expect.not.objectContaining({ org_id: expect.anything() }));
  expect(f.documents.size).toBe(0);
});
test('read-only mode never mutates and cannot claim full acceptance', async () => {
  const f = setup(); const r = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding);
  expect(r.overall).toBe('BLOCKED'); expect(r.checks.cross_tenant_read.status).toBe('PASS');
  expect(f.a.entities.Load.update).not.toHaveBeenCalled(); expect(f.a.entities.Document.create).not.toHaveBeenCalled();
});
test('observed read leak is explicitly a security failure and blocks all mutations', async () => {
  const f = setup({ readLeak: true }); const r = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(r.checks.cross_tenant_read.security_failure).toBe(true); expect(r.overall).toBe('BLOCKED');
  expect(f.a.entities.Load.update).not.toHaveBeenCalled();
});
test.each([401, 429, 503])('HTTP %p is unavailable, never a successful denial', async outage => {
  const f = setup({ outage }); const r = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(r.checks.cross_tenant_read.status).toBe('BLOCKED'); expect(r.security_failure).toBe(false);
});
test('accepted cross-tenant writes fail acceptance even after owner restoration succeeds', async () => {
  const f = setup({ updateLeak: true }); const r = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(r.checks.cross_tenant_update.security_failure).toBe(true);
  expect(f.loads.map(l => l.reference_number)).toEqual(['RLS-QA-REF-A', 'RLS-QA-REF-B']);
});
test('failed restoration blocks cleanup and release', async () => {
  const f = setup({ updateLeak: true, restoreFailure: true }); const r = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(r.checks.cleanup.status).toBe('BLOCKED'); expect(r.security_failure).toBe(true);
});
test.each([{ inheritance: false }, { publicLeak: true }, { tokenLeak: true }, { cleanupFailure: true }])('detects ownership, projection, token-filter or cleanup failure %p', async options => {
  const f = setup(options); const r = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(r.overall).toBe('BLOCKED'); expect(r.security_failure).toBe(true);
});
test('pagination exhaustion is BLOCKED, not proof of absent foreign records', async () => {
  const f = setup({ pagesFull: true }); const r = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding);
  expect(r.checks.cross_tenant_read.status).toBe('BLOCKED');
});
test('missing positive fixture and admin probe sessions cannot generate PASS', async () => {
  const f = setup(); f.a.auth.me = async () => ({ id: 'user-a', role: 'admin', org_id: 'org-a' });
  expect((await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding)).overall).toBe('BLOCKED');
  expect(f.a.entities.Load.list).not.toHaveBeenCalled();
});
test('server binding requires isolated matching app, distinct fixtures and expiry within 24 hours', () => {
  const f = setup(); expect(parseAcceptanceBinding(JSON.stringify(f.binding), 'app-test')).toEqual(f.binding);
  for (const changes of [{ isolated: false }, { app_id: 'wrong' }, { expires_at: 'bad' }, { expires_at: '2020-01-01' }, { organization_b: 'org-a' }, { expires_at: new Date(Date.now() + 172800000).toISOString() }]) {
    expect(parseAcceptanceBinding(JSON.stringify({ ...f.binding, ...changes }), 'app-test')).toBeNull();
  }
  expect(parseAcceptanceBinding(undefined, 'app-test')).toBeNull();
});
test('endpoint denies ordinary actor and ignores caller-supplied fixture overrides', async () => {
  const f = setup(); const factory = jest.fn(() => f.a);
  const request = (body: unknown) => new Request('https://example.invalid', { method: 'POST', body: JSON.stringify(body) });
  expect((await handleTenantIsolationAcceptance(request({ organization_id: 'org-a' }), f.a, factory, f.publicProbe, f.binding)).status).toBe(403);
  f.a.auth.me = async () => ({ id: 'admin', role: 'admin', org_id: 'org-a' });
  f.a.entities.Membership.filter = async () => [{ user_id: 'admin', org_id: 'org-a', status: 'active' }];
  expect((await handleTenantIsolationAcceptance(request({ organization_id: 'org-a', load_a: 'real-load' }), f.a, factory, f.publicProbe, f.binding)).status).toBe(400);
  expect(factory).not.toHaveBeenCalled();
});
test('missing server binding returns structured BLOCKED without constructing probe clients', async () => {
  const f = setup(); f.a.auth.me = async () => ({ id: 'admin', role: 'admin', org_id: 'org-a' });
  f.a.entities.Membership.filter = async () => [{ user_id: 'admin', org_id: 'org-a', status: 'active' }];
  const factory = jest.fn(() => f.b);
  const res = await handleTenantIsolationAcceptance(new Request('https://example.invalid', { method: 'POST', body: JSON.stringify({ organization_id: 'org-a' }) }), f.a, factory, f.publicProbe, null);
  expect(res.headers.get('cache-control')).toBe('no-store'); expect(await res.json()).toMatchObject({ overall: 'BLOCKED' }); expect(factory).not.toHaveBeenCalled();
});
test('a leak is not erased by a later read outage', async () => {
  const f = setup({ readLeak: true });
  // Preserve the positive B fixture read, fail only the later foreign read.
  f.b.entities.Load.get = jest.fn(async id => { if (id === 'load-b') return { ...f.loads[1] }; throw { status: 503 }; });
  const report = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding);
  expect(report.checks.cross_tenant_read.security_failure).toBe(true);
});
test('unacknowledged document creation cannot claim successful cleanup', async () => {
  const f = setup(); f.a.entities.Document.create = jest.fn(async () => { throw { status: 503 }; });
  const report = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(report.checks.document_inheritance.status).toBe('BLOCKED');
  expect(report.checks.cleanup.status).toBe('BLOCKED');
});
test('missing owned fixture blocks every check before foreign probes', async () => {
  const f = setup(); f.a.entities.Load.get = jest.fn(async () => { throw { status: 404 }; });
  const report = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(Object.values(report.checks).every(check => check.status === 'BLOCKED')).toBe(true);
  expect(f.b.entities.Load.update).not.toHaveBeenCalled();
});
test('expired probe sessions during update do not pass write acceptance', async () => {
  const f = setup(); f.b.entities.Load.update = jest.fn(async () => { throw { status: 401 }; });
  const report = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(report.checks.cross_tenant_update.status).toBe('BLOCKED');
  expect(report.checks.cross_tenant_update.security_failure).toBe(false);
});
test('document deletion acknowledgment without absence is a cleanup failure', async () => {
  const f = setup(); f.a.entities.Document.delete = jest.fn(async () => null);
  const report = await runTenantIsolationAcceptance(f.a, f.b, f.publicProbe, f.binding, true);
  expect(report.checks.cleanup.security_failure).toBe(true);
});
