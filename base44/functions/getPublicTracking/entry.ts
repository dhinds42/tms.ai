import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { getPublicTracking } from '../../shared/security/publicTracking.ts';

export default async function(req) {
  if (req.method !== 'POST') return Response.json({ error: 'POST required' }, { status: 405 });
  try {
    const body = await req.json().catch(() => ({}));
    const base44 = createClientFromRequest(req);
    return Response.json(await getPublicTracking(base44, body?.trackingToken), { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } catch {
    return Response.json({ error: 'Tracking lookup unavailable' }, { status: 503 });
  }
}
