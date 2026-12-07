import { recordOf } from './organizationContext.ts';
export interface TrackingClient { asServiceRole: { entities: { Load: { filter(query: { tracking_token: string }, sort?: string, limit?: number): Promise<unknown> } } } }
export interface PublicTrackingData {
  reference_number?: string; status?: string; origin_city?: string; origin_state?: string;
  dest_city?: string; dest_state?: string; pickup_date?: string; delivery_date?: string; eta?: string;
  current_lat?: number; current_lng?: number; current_location_updated_at?: string;
}
export type TrackingResult = { found: false } | { found: true; data: PublicTrackingData };
const text = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined;
/** Deliberate public capability: exact high-entropy token, live expiry and revocation. */
export async function getPublicTracking(base44: TrackingClient, token: unknown, currentTime = Date.now()): Promise<TrackingResult> {
  if (!Number.isFinite(currentTime) || typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return { found: false };
  const loads = await base44.asServiceRole.entities.Load.filter({ tracking_token: token }, undefined, 2);
  if (!Array.isArray(loads) || loads.length !== 1) return { found: false };
  const load = recordOf(loads[0]);
  if (!load || typeof load.org_id !== 'string' || !load.org_id.trim() || load.tracking_revoked_at || typeof load.tracking_expires_at !== 'string') return { found: false };
  const expiry = Date.parse(load.tracking_expires_at);
  if (!Number.isFinite(expiry) || expiry <= currentTime) return { found: false };
  const origin = recordOf(load.pickup_location), dest = recordOf(load.dropoff_location);
  const data: PublicTrackingData = {
    reference_number: text(load.reference_number) || text(load.load_number), status: text(load.status),
    origin_city: text(origin?.city), origin_state: text(origin?.state), dest_city: text(dest?.city), dest_state: text(dest?.state),
    pickup_date: text(load.pickup_date), delivery_date: text(load.delivery_date), eta: text(load.eta),
  };
  if (load.tracking_location_enabled === true && typeof load.current_lat === 'number' && Number.isFinite(load.current_lat) && Math.abs(load.current_lat) <= 90 && typeof load.current_lng === 'number' && Number.isFinite(load.current_lng) && Math.abs(load.current_lng) <= 180) {
    data.current_lat = load.current_lat; data.current_lng = load.current_lng;
    data.current_location_updated_at = text(load.current_location_updated_at);
  }
  return { found: true, data };
}
export async function handlePublicTracking(req: Request, client: TrackingClient): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (req.method !== 'POST') return Response.json({ error: 'POST required' }, { status: 405, headers });
  try {
    const body = recordOf(await req.json().catch(() => null));
    if (!body) return Response.json({ error: 'JSON object required' }, { status: 400, headers });
    const result = await getPublicTracking(client, body.trackingToken);
    return Response.json(result, { status: result.found ? 200 : 404, headers });
  } catch { return Response.json({ error: 'Tracking lookup unavailable' }, { status: 503, headers }); }
}
