import { webcrypto } from 'node:crypto';
import { calcDriverPayCPM } from '../../shared/math/driverPay/entry';
import { calcFSC } from '../../shared/math/fsc/entry';
import { calculateSettlement, validateSettlement } from '../../shared/math/settlements/entry';
import { enforceReadIsolation, enforceUpdateIsolation, enforceDeleteIsolation } from '../../shared/enforcement/tenantIsolation/entry';
import { hasPermission } from '../../shared/security/authorize/entry';
import { backfillOrgRecords, handleBackfillRequest } from '../../../shared/security/orgBackfill';
import { documentOwnership } from '../../../shared/security/documentOwnership';
import { getPublicTracking } from '../../../shared/security/publicTracking';
import { MAX_DOCUMENT_BYTES, validateDocumentSize, withUploadTimeout } from '../../../../src/lib/documentUpload';

Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });

describe('Qwen financial boundary regressions', () => {
  test.each([null, undefined, '', ' ', true, false, [], {}, NaN, Infinity, -1, '12junk'])('rejects invalid CPM input %p', value => {
    expect(() => calcDriverPayCPM(value, 45)).toThrow();
    expect(() => calcDriverPayCPM(100, value)).toThrow();
  });
  test('accepts numeric form strings, zero, and fractional cents once', () => {
    expect(calcDriverPayCPM('100.25', '45.5')).toBe(4561);
    expect(calcDriverPayCPM(0, 45)).toBe(0);
    expect(() => calcDriverPayCPM(Number.MAX_VALUE, 100)).toThrow();
  });
  const brackets = [{ minPrice: 3, maxPrice: 3.5, centsPerMile: 35 }, { minPrice: 3.5, maxPrice: 4, centsPerMile: 40 }];
  test('FSC preserves cents that uploaded formula would round to dollars', () => expect(calcFSC(1.25, 3.75, brackets)).toBe(50));
  test('FSC clamps outside brackets by default', () => {
    expect(calcFSC(100, 5, brackets)).toBe(4000);
    expect(calcFSC(100, 5, [...brackets].reverse(), 'clamp')).toBe(4000);
    expect(calcFSC(100, 2, brackets, 'clamp')).toBe(3500);
    expect(calcFSC(100, 3.5, brackets)).toBe(4000);
    expect(calcFSC(100, 4, brackets, 'clamp')).toBe(4000);
  });
  test('FSC rejects invalid schedules and clamps schedule gaps', () => {
    expect(() => calcFSC(10, 3, [])).toThrow();
    expect(() => calcFSC(10, NaN, brackets)).toThrow();
    expect(() => calcFSC(10, 3, [{ minPrice: 3, maxPrice: 2, centsPerMile: 1 }])).toThrow();
    expect(() => calcFSC(10, 3, [brackets[0], { minPrice: 3.25, maxPrice: 4, centsPerMile: 20 }])).toThrow();
    expect(calcFSC(10, 3.75, [brackets[0], { minPrice: 4, maxPrice: 5, centsPerMile: 20 }])).toBe(350);
    expect(calcFSC(0, 3.75, brackets)).toBe(0);
    expect(calcFSC(-10, 3.75, brackets)).toBe(0);
  });
  test('settlement validation enforces a zero negative-net threshold', () => {
    const result = calculateSettlement({ loadPays: [100], advances: [101] });
    expect(validateSettlement(result, { allowNegativeNet: true, maxNegativeNet: 0 }).valid).toBe(false);
    expect(() => calculateSettlement({ loadPays: [NaN] })).toThrow();
    expect(() => calculateSettlement({ loadPays: [10.5] })).toThrow();
    expect(() => calculateSettlement({ loadPays: [Number.MAX_SAFE_INTEGER, 1] })).toThrow();
  });
});

describe('Tenant and document fail-closed checks', () => {
  const user = { id: 'user-a', email: 'synthetic@example.invalid' };
  const client = memberships => ({ asServiceRole: { entities: { Membership: { filter: jest.fn().mockResolvedValue(memberships) } } } });
  test('supplied org filter cannot bypass missing membership', async () => expect((await enforceReadIsolation({ query: { org_id: 'org-b' }, user, base44: client([]) })).ok).toBe(false));
  test('ambiguous organizations require verified choice or primary', async () => {
    const base44 = client([{ org_id: 'org-a' }, { org_id: 'org-b' }]);
    expect((await enforceReadIsolation({ query: {}, user, base44 })).ok).toBe(false);
    expect((await enforceReadIsolation({ query: {}, user: { ...user, org_id: 'org-b' }, base44 })).query.org_id).toBe('org-b');
  });
  test.each([null, '', undefined])('cannot erase a record tenant using %p', async org_id => {
    const result = await enforceUpdateIsolation({ data: { org_id }, existingData: { org_id: 'org-a' }, user, base44: client([{ org_id: 'org-a' }]) });
    expect(result.ok).toBe(false);
  });
  test('unowned update and delete require explicit repair', async () => {
    const base44 = client([{ org_id: 'org-a' }]);
    expect((await enforceUpdateIsolation({ data: {}, existingData: {}, user, base44 })).ok).toBe(false);
    expect((await enforceDeleteIsolation({ existingData: {}, user, base44 })).ok).toBe(false);
  });
  test('role rule cannot be replaced by caller condition', () => {
    const carrier = { ...user, role: 'carrier' };
    expect(hasPermission(carrier, { resource: 'load', action: 'read', condition: () => true }, { carrier_id: 'someone-else' })).toBe(false);
    expect(hasPermission(carrier, { resource: 'load', action: 'read' })).toBe(false);
  });
  test('document org is stamped and must match verified parent', async () => {
    const base44 = { entities: { Load: { get: jest.fn().mockResolvedValue({ org_id: 'org-a' }) } } };
    expect((await documentOwnership({ base44, data: { load_id: 'load-a' }, orgId: 'org-a' })).data.org_id).toBe('org-a');
    expect((await documentOwnership({ base44, data: { load_id: 'load-a' }, orgId: 'org-b' })).ok).toBe(false);
    expect((await documentOwnership({ base44, data: { org_id: null }, existingData: { org_id: 'org-a' }, orgId: 'org-a' })).ok).toBe(false);
    expect((await documentOwnership({ base44, data: {}, existingData: {}, orgId: 'org-a' })).ok).toBe(false);
  });
});

describe('Explicit backfill preview and apply', () => {
  const actor = { id: 'admin-a', email: 'synthetic-admin@example.invalid', role: 'admin' };
  function fixture() {
    const records = { Load: { 'load-a': { id: 'load-a' } }, Document: { 'doc-a': { id: 'doc-a', load_id: 'load-a' } }, Customer: {}, Carrier: {}, User: {} };
    const entities:any = { Organization: { get: jest.fn().mockResolvedValue({ id: 'org-a', is_active: true }) }, Membership: { filter: jest.fn().mockResolvedValue([]) }, AuditLog: { create: jest.fn().mockResolvedValue({ id: 'audit' }) } };
    for (const [name, items] of Object.entries(records)) entities[name] = { get: jest.fn(async id => items[id]), update: jest.fn(async (id, data) => Object.assign(items[id], data)) };
    return { asServiceRole: { entities }, records };
  }
  const assignments = [{ entity: 'Load', recordId: 'load-a', orgId: 'org-a' }, { entity: 'Document', recordId: 'doc-a', orgId: 'org-a' }];
  test('preview performs no writes; hash-confirmed apply inherits parent and audits', async () => {
    const c = fixture();const preview = await backfillOrgRecords(c, actor, { assignments });
    expect(preview.updated).toBe(0);expect(c.asServiceRole.entities.Load.update).not.toHaveBeenCalled();
    const applied = await backfillOrgRecords(c, actor, { assignments, mode: 'apply', confirmationHash: preview.planHash });
    expect(applied.updated).toBe(2);expect(c.records.Document['doc-a'].org_id).toBe('org-a');expect(c.asServiceRole.entities.AuditLog.create).toHaveBeenCalledTimes(2);
  });
  test('no generic default, no non-admin, no missing hash and no cross-tenant document', async () => {
    const c = fixture();expect((await backfillOrgRecords(c, actor, {})).status).toBe(400);
    expect((await backfillOrgRecords(c, { ...actor, role: 'user' }, { assignments })).status).toBe(403);
    expect((await backfillOrgRecords(c, actor, { assignments, mode: 'apply' })).status).toBe(409);
    expect((await backfillOrgRecords(c, actor, { assignments: [assignments[1]] })).status).toBe(409);
    expect(c.asServiceRole.entities.Load.update).not.toHaveBeenCalled();
  });
  test('changed ownership and audit failure prevent mutation', async () => {
    const c = fixture();const preview = await backfillOrgRecords(c, actor, { assignments });
    c.asServiceRole.entities.AuditLog.create.mockRejectedValue(new Error('Audit offline'));
    const r = await backfillOrgRecords(c, actor, { assignments, mode: 'apply', confirmationHash: preview.planHash });
    expect(r.success).toBe(false);expect(c.asServiceRole.entities.Load.update).not.toHaveBeenCalled();
  });
  test('failure after a successful repair returns an honest partial journal', async () => {
    const c = fixture();const preview = await backfillOrgRecords(c, actor, { assignments });c.asServiceRole.entities.Document.update.mockRejectedValue(new Error('Write failed'));
    const r = await backfillOrgRecords(c, actor, { assignments, mode: 'apply', confirmationHash: preview.planHash });
    expect(r.partial).toBe(true);expect(r.updated).toBe(1);expect(r.success).toBe(false);
  });
  test('HTTP entry denies unauthenticated, non-admin and malformed requests', async () => {
    const base44 = { auth: { me: jest.fn().mockRejectedValue({ status: 401 }) } };
    const req = () => new Request('https://example.invalid', { method: 'POST', body: '{}' });
    expect((await handleBackfillRequest(req(), base44)).status).toBe(401);
    base44.auth.me.mockResolvedValue({ role: 'user' });expect((await handleBackfillRequest(req(), base44)).status).toBe(403);
  });
});

describe('Narrow public tracking and upload resilience', () => {
  const token = 'a'.repeat(48), time = Date.parse('2026-12-06T00:00:00Z');
  function client(extra = {}) { return { asServiceRole: { entities: { Load: { filter: jest.fn().mockResolvedValue([{ org_id: 'org-a', status: 'in_transit', reference_number: 'LD-1', tracking_expires_at: '2026-12-07T00:00:00Z', customer_rate: 100000, driver_phone: 'private', current_lat: 41, current_lng: -82, customer_id: 'private', carrier_id: 'private', carrier_rate: 2000, current_location: { address: 'private' }, ...extra }]) } } } }; }
  test('rejects empty tokens before querying; returns only projection', async () => {
    const c = client();expect((await getPublicTracking(c, '')).found).toBe(false);expect(c.asServiceRole.entities.Load.filter).not.toHaveBeenCalled();
    const r = await getPublicTracking(c, token, time);expect(r.found).toBe(true);expect(r.data.customer_rate).toBeUndefined();expect(r.data.driver_phone).toBeUndefined();expect(r.data.current_lat).toBeUndefined();
    expect(Object.keys(r.data).some(k => ['customer_id', 'carrier_id', 'carrier_rate', 'current_location'].includes(k))).toBe(false);
    expect(c.asServiceRole.entities.Load.filter).toHaveBeenCalledWith({ tracking_token: token }, undefined, 2);
  });
  test.each([{ tracking_expires_at: null }, { tracking_expires_at: '2026-12-05' }, { tracking_revoked_at: '2026-12-05' }, { org_id: null }])('rejects expired/revoked/unowned link %p', async extra => expect((await getPublicTracking(client(extra), token, time)).found).toBe(false));
  test('precise location is explicitly gated', async () => expect((await getPublicTracking(client({ tracking_location_enabled: true }), token, time)).data.current_lat).toBe(41));
  test('rejects empty and oversized documents', () => {
    expect(() => validateDocumentSize({ size: 0 })).toThrow();expect(() => validateDocumentSize({ size: MAX_DOCUMENT_BYTES + 1 })).toThrow();expect(() => validateDocumentSize({ size: MAX_DOCUMENT_BYTES })).not.toThrow();
  });
  test('timeout settles UI and explicitly reports unknown server outcome', async () => {
    jest.useFakeTimers();const result = withUploadTimeout(new Promise(() => {}), 30000);const assertion = expect(result).rejects.toThrow('outcome is unknown');jest.advanceTimersByTime(30000);await assertion;jest.useRealTimers();
    await expect(withUploadTimeout(Promise.resolve({ file_uri: 'private://file' }))).resolves.toEqual({ file_uri: 'private://file' });
  });
});
