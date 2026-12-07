import { enforceUpdate } from '../../../shared/enforcement/requestContext/entry.ts';
import { documentOwnership } from '../../../../shared/security/documentOwnership.ts';

export default async function beforeUpdate({ data, existingData, user, base44 }) {
  const result = await enforceUpdate({ base44, user, entityName: 'Document', data, existingData, requireAudit: true });
  if (!result.ok) return result;
  return documentOwnership({ base44, data: result.data, existingData, orgId: existingData?.org_id });
}
