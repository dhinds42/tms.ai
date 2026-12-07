import { enforceRequestContext } from '../../../shared/enforcement/requestContext/entry.ts';

export default async function beforeDelete({ existingData, user, base44 }) {
  if (!existingData?.org_id) return { ok: false, errors: [{ code: 'ORGANIZATION_REQUIRED', message: 'Document ownership requires repair' }] };
  return enforceRequestContext({ base44, user, entityName: 'Document', entity: existingData, existingData, action: 'delete', requireAudit: true });
}
