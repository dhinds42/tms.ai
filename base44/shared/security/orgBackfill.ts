/** Explicit, bounded tenant repair. Never creates or guesses a default organization. */
const ENTITIES = new Set(['Load', 'Customer', 'Carrier', 'User', 'Document']);
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export async function backfillOrgRecords(base44, actor, options = {}) {
  if (!actor?.id || actor.role !== 'admin') return { status: 403, error: 'Administrator required' };
  const { assignments = [], mode = 'preview', confirmationHash } = options;
  if (!['preview', 'apply'].includes(mode) || !Array.isArray(assignments) || !assignments.length || assignments.length > 100) return { status: 400, error: 'Supply 1–100 explicit assignments and preview/apply mode' };
  const svc = base44.asServiceRole.entities;
  const plan = [];
  const keys = new Set();
  // Preflight the complete bounded batch before any write.
  for (const item of assignments) {
    if (!item || !ENTITIES.has(item.entity) || !identifier(item.recordId) || !identifier(item.orgId)) return { status: 400, error: 'Invalid assignment' };
    const key = `${item.entity}:${item.recordId}`;
    if (keys.has(key)) return { status: 400, error: 'Duplicate assignment' };
    keys.add(key);
    const [record, org] = await Promise.all([svc[item.entity].get(item.recordId), svc.Organization.get(item.orgId)]);
    if (!record || !org || org.is_active === false) return { status: 409, error: 'Record or active organization missing' };
    if (record.org_id && record.org_id !== item.orgId) return { status: 409, error: 'Existing ownership must not be reassigned by backfill' };
    if (record.organization_id && record.organization_id !== item.orgId) return { status: 409, error: 'Legacy organization alias conflicts with assignment' };
    if (item.entity === 'Document' && record.load_id) {
      const parent = await svc.Load.get(record.load_id);
      // A root load repaired in the same batch must be listed before its document.
      const parentOrg = parent?.org_id || plan.find(p => p.entity === 'Load' && p.recordId === record.load_id)?.orgId;
      if (!parentOrg || parentOrg !== item.orgId) return { status: 409, error: 'Document organization must match its verified parent load' };
    }
    if (item.entity === 'User') {
      const memberships = await svc.Membership.filter({ user_id: record.id, org_id: item.orgId, status: 'active' }, undefined, 2);
      if (!memberships.length) return { status: 409, error: 'User assignment requires verified active membership' };
    }
    plan.push({ entity: item.entity, recordId: item.recordId, orgId: item.orgId, previousOrg: record.org_id ?? null, change: !record.org_id });
  }
  const bytes = new TextEncoder().encode(JSON.stringify({ actor: actor.id, plan }));
  const planHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
  if (mode === 'preview') return { status: 200, success: true, mode, planHash, plan, updated: 0 };
  if (!confirmationHash || confirmationHash !== planHash) return { status: 409, error: 'Preview changed or confirmation hash missing; preview this exact batch again' };
  const journal = [];
  for (const item of plan.filter(p => p.change)) {
    try {
      // Recheck ownership immediately before mutation. The SDK has no multi-record transaction.
      const current = await svc[item.entity].get(item.recordId);
      if (current.org_id) throw new Error('Ownership changed since preview');
      if (item.entity === 'Document' && current.load_id) {
        const parent = await svc.Load.get(current.load_id);
        if (parent?.org_id !== item.orgId) throw new Error('Parent ownership changed since preview');
      }
      await svc.AuditLog.create({ org_id: item.orgId, entity_type: item.entity, entity_id: item.recordId, action: 'MULTI_TENANT_MIGRATION', actor_email: actor.email, actor_role: actor.role, metadata: { phase: 'before_write', planHash, previous_org_id: null, next_org_id: item.orgId } });
      await svc[item.entity].update(item.recordId, { org_id: item.orgId });
      journal.push({ ...item, updated: true });
    } catch {
      return { status: 409, success: false, partial: journal.length > 0, updated: journal.length, journal, failed: item, error: 'Repair stopped. Inspect journal and audit entries before retrying.' };
    }
  }
  return { status: 200, success: true, mode, planHash, updated: journal.length, journal };
}

export async function handleBackfillRequest(req, base44) {
  if (req.method !== 'POST') return Response.json({ error: 'POST required' }, { status: 405 });
  try {
    const actor = await base44.auth.me().catch(e => e.status === 401 ? null : Promise.reject(e));
    if (!actor) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (actor.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return Response.json({ error: 'JSON object required' }, { status: 400 });
    const result = await backfillOrgRecords(base44, actor, body);
    return Response.json(result, { status: result.status });
  } catch (error) {
    return Response.json({ error: 'Backfill preflight failed; no automatic default assignment performed' }, { status: error.status === 404 ? 409 : 500 });
  }
}
