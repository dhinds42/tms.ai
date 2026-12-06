import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const DEFAULT_ORG_NAME = 'Default Organization';

/**
 * One-time backfill of org_id on tenant-scoped records.
 * Admin only. Safe to re-run: it only touches records that have no org_id yet.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const svc = base44.asServiceRole.entities;

    // 1. Default organization
    const existingOrgs = await svc.Organization.filter({ name: DEFAULT_ORG_NAME });
    let defaultOrg = existingOrgs[0];
    let orgCreated = false;
    if (!defaultOrg) {
      defaultOrg = await svc.Organization.create({
        name: DEFAULT_ORG_NAME,
        legal_name: DEFAULT_ORG_NAME,
        org_type: 'BROKER',
        is_active: true,
      });
      orgCreated = true;
    }
    const orgId = defaultOrg.id;

    const updated = { Load: 0, Customer: 0, Carrier: 0, User: 0, Document: 0 };
    const errors = [];

    const describeError = (error) => {
      if (!error) return 'unknown error';
      if (typeof error === 'string') return error;
      if (typeof error.message === 'string') return error.message;
      const detail = error.message ?? error;
      try {
        const props = Object.getOwnPropertyNames(detail)
          .map((key) => `${key}=${typeof detail[key] === 'string' ? detail[key] : JSON.stringify(detail[key])}`)
          .join(', ');
        return props || String(detail);
      } catch {
        return String(detail);
      }
    };

    const assign = async (entityName, resolveOrgId) => {
      const records = await svc[entityName].filter({ org_id: null });
      const payload = [];
      for (const record of records) {
        const targetOrgId = resolveOrgId ? resolveOrgId(record) : orgId;
        if (targetOrgId) payload.push({ id: record.id, org_id: targetOrgId });
      }
      for (let i = 0; i < payload.length; i += 100) {
        const chunk = payload.slice(i, i + 100);
        await svc[entityName].bulkUpdate(chunk);
        updated[entityName] += chunk.length;
      }
    };

    // 2. Parent tables first, so documents can inherit from their load
    for (const entityName of ['Load', 'Customer', 'Carrier']) {
      try {
        await assign(entityName);
      } catch (error) {
        errors.push(`${entityName}: ${describeError(error)}`);
      }
    }

    // 3. Users: the built-in User entity has no bulk operations, so update one by one
    try {
      const users = await svc.User.filter({ org_id: null });
      for (const appUser of users) {
        await svc.User.update(appUser.id, { org_id: orgId });
        updated.User += 1;
      }
    } catch (error) {
      errors.push(`User: ${describeError(error)}`);
    }

    // 4. Documents: inherit the parent load's org, otherwise fall back to the default org
    try {
      const docs = await svc.Document.filter({ org_id: null });
      const loadIds = [...new Set(docs.map((doc) => doc.load_id).filter((id) => /^[a-f0-9]{24}$/i.test(id || '')))];
      const parentOrgByLoad = new Map();
      if (loadIds.length) {
        const parents = await svc.Load.filter({ id: { $in: loadIds } });
        for (const parent of parents) {
          if (parent.org_id) parentOrgByLoad.set(parent.id, parent.org_id);
        }
      }
      await assign('Document', (doc) => (doc.load_id ? parentOrgByLoad.get(doc.load_id) : null) || orgId);
    } catch (error) {
      errors.push(`Document: ${describeError(error)}`);
    }

    await svc.AuditLog.create({
      org_id: orgId,
      entity_type: 'System',
      entity_id: 'backfill_org_id',
      action: 'MULTI_TENANT_MIGRATION',
      actor_email: user.email,
      actor_role: user.role,
      metadata: { org_created: orgCreated, updated, errors },
    });

    return Response.json({ success: true, defaultOrgId: orgId, orgCreated, updated, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}