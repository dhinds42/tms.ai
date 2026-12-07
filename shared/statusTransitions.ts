/** Pure policy shared by UI and backend hooks; no SDK or privileged code. */
export const STATUS_TRANSITIONS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  quoted: ['booked', 'cancelled'], booked: ['dispatched', 'cancelled'],
  dispatched: ['en_route_pickup', 'picked_up', 'cancelled'],
  en_route_pickup: ['at_pickup', 'cancelled'], at_pickup: ['loaded', 'cancelled'],
  loaded: ['en_route_delivery'], en_route_delivery: ['at_delivery'], at_delivery: ['delivered'],
  delivered: ['invoiced', 'archived'], invoiced: ['paid', 'closed', 'archived'], paid: ['closed', 'archived'],
  closed: ['archived'], cancelled: ['archived'], archived: [], completed: ['invoiced', 'archived'],
  // Explicit legacy paths retained while existing records migrate to the detailed lifecycle.
  quote: ['available', 'booked', 'cancelled'], available: ['tendered', 'assigned', 'booked', 'cancelled'],
  tendered: ['assigned', 'available', 'cancelled'], assigned: ['dispatched', 'tendered', 'cancelled'],
  picked_up: ['in_transit'], in_transit: ['delivered'],
});
export function canTransition(from: string, to: string): boolean {
  return typeof from === 'string' && typeof to === 'string' && Object.prototype.hasOwnProperty.call(STATUS_TRANSITIONS, from) && STATUS_TRANSITIONS[from].includes(to);
}
