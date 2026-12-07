import { enforceCreate } from '../../../shared/enforcement/requestContext/entry.ts';
import { documentOwnership } from '../../../../shared/security/documentOwnership.ts';

export default async function beforeCreate({ data, user, base44 }) {
  const result = await enforceCreate({ base44, user, entityName: 'Document', data });
  if (!result.ok) return result;
  return documentOwnership({ base44, data: result.data, existingData: null, orgId: result.data.org_id });
}
