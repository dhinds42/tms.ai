/** Resolve document ownership through user-scoped reads, retaining the hook/RBAC chain. */
export async function documentOwnership({ base44, data, existingData, orgId }) {
  const next = { ...existingData, ...data };
  if (existingData && (!existingData.org_id || existingData.org_id !== orgId)) return { ok: false, errors: [{ code: 'TENANT_ISOLATION_VIOLATION', message: 'Document ownership must be repaired before editing' }] };
  if (Object.prototype.hasOwnProperty.call(data, 'org_id') && data.org_id !== orgId) return { ok: false, errors: [{ code: 'TENANT_ISOLATION_VIOLATION', message: 'Cannot change document organization' }] };
  if (next.load_id) {
    try {
      const load = await base44.entities.Load.get(next.load_id);
      if (!load?.org_id || load.org_id !== orgId) return { ok: false, errors: [{ code: 'TENANT_ISOLATION_VIOLATION', message: 'Parent load belongs to another organization or is unowned' }] };
    } catch {
      return { ok: false, errors: [{ code: 'PARENT_LOAD_UNAVAILABLE', message: 'Parent load cannot be verified' }] };
    }
  }
  if (!orgId) return { ok: false, errors: [{ code: 'ORGANIZATION_REQUIRED', message: 'Explicit document organization required' }] };
  return { ok: true, data: { ...data, org_id: orgId } };
}
