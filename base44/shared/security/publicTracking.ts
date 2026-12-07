/** A deliberate public capability lookup; never make complete Load records public. */
export async function getPublicTracking(base44, token, currentTime = Date.now()) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return { found: false };
  const loads = await base44.asServiceRole.entities.Load.filter({ tracking_token: token }, undefined, 2);
  if (loads.length !== 1) return { found: false };
  const load = loads[0];
  const expiry = Date.parse(load.tracking_expires_at);
  if (!load.org_id || load.tracking_revoked_at || !Number.isFinite(expiry) || expiry <= currentTime) return { found: false };
  return { found: true, data: {
    reference_number: load.reference_number || load.load_number,
    status: load.status,
    origin_city: load.pickup_location?.city,
    origin_state: load.pickup_location?.state,
    dest_city: load.dropoff_location?.city,
    dest_state: load.dropoff_location?.state,
    pickup_date: load.pickup_date,
    delivery_date: load.delivery_date,
    eta: load.eta,
    ...(load.tracking_location_enabled === true ? { current_lat: load.current_lat, current_lng: load.current_lng, current_location_updated_at: load.current_location_updated_at } : {})
  } };
}
