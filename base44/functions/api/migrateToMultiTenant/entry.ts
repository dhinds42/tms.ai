import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { handleBackfillRequest } from '../../../shared/security/orgBackfill.ts';

// Preview first. Applying requires explicit ownership mappings and the current preview hash.
export default async function(req) {
  return handleBackfillRequest(req, createClientFromRequest(req));
}
