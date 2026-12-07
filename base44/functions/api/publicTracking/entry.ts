import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { handlePublicTracking } from '../../../shared/security/publicTracking.ts';
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    return await handlePublicTracking(req, { asServiceRole: { entities: { Load: base44.asServiceRole.entities.Load } } });
  } catch { return Response.json({ error: 'Tracking lookup unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
