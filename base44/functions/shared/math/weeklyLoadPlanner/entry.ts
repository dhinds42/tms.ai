/** Exact, bounded load-chain DP. Revenue is dollars; miles have at most two decimals. */
export interface Load { id: string; origin: string; dest: string; distance: number; revenue: number }
export interface WeeklyLoadPlan { loadChain: string[]; totalRevenue: number; totalMilesUsed: number }
interface Candidate { maxRevenue: number; loadChain: string[]; milesUsed: number }
interface PreparedLoad { id: string; origin: string; dest: string; distanceUnits: number; revenueCents: number; bit: number }
export const MAX_PLANNER_LOADS = 20;
export const MAX_PLANNER_STATES = 100_000;
export class PlannerCapacityError extends Error {}
function city(value: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 128) throw new TypeError('City must be a nonblank string of at most 128 characters');
  return value.trim().toLowerCase();
}
function units(value: number, field: string, positive = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (positive && value === 0)) throw new TypeError(`${field} must be finite and ${positive ? 'positive' : 'nonnegative'}`);
  const scaled = value * 100;
  const rounded = Math.round(scaled);
  if (!Number.isSafeInteger(rounded) || Math.abs(scaled - rounded) > 0.000001 || (positive && rounded === 0)) throw new TypeError(`${field} requires safe precision of at most two decimal places`);
  return rounded;
}
function better(candidate: Candidate, incumbent: Candidate): boolean {
  if (candidate.maxRevenue !== incumbent.maxRevenue) return candidate.maxRevenue > incumbent.maxRevenue;
  if (candidate.milesUsed !== incumbent.milesUsed) return candidate.milesUsed < incumbent.milesUsed;
  return JSON.stringify(candidate.loadChain) < JSON.stringify(incumbent.loadChain);
}
export function planWeeklyLoads(startCity: string, maxMiles: number, availableLoads: Load[]): WeeklyLoadPlan {
  const start = city(startCity);
  const budget = units(maxMiles, 'maxMiles');
  if (!Array.isArray(availableLoads)) throw new TypeError('availableLoads must be an array');
  if (availableLoads.length > MAX_PLANNER_LOADS) throw new PlannerCapacityError(`Exact planner accepts at most ${MAX_PLANNER_LOADS} loads per batch`);
  const ids = new Set<string>();
  const prepared: PreparedLoad[] = availableLoads.map((load: Load, index: number) => {
    if (!load || typeof load !== 'object' || typeof load.id !== 'string' || !load.id.trim() || load.id !== load.id.trim() || load.id.length > 128 || ids.has(load.id)) throw new TypeError('Every load requires a unique nonblank ID');
    ids.add(load.id);
    return { id: load.id, origin: city(load.origin), dest: city(load.dest), distanceUnits: units(load.distance, 'Load distance', true), revenueCents: units(load.revenue, 'Load revenue'), bit: 1 << index };
  });
  const memo = new Map<string, Candidate>();
  let visited = 0;
  function solve(currentCity: string, remainingMiles: number, used: number): Candidate {
    // The used set is essential: city + remaining miles alone can rebook a shipment.
    const key = JSON.stringify([currentCity, remainingMiles, used]);
    const cached = memo.get(key);
    if (cached) return cached;
    if (++visited > MAX_PLANNER_STATES) throw new PlannerCapacityError('Exact planning capacity exceeded; narrow the load batch');
    let best: Candidate = { maxRevenue: 0, loadChain: [], milesUsed: 0 };
    for (const load of prepared) {
      if ((used & load.bit) !== 0 || load.origin !== currentCity || load.distanceUnits > remainingMiles) continue;
      const next = solve(load.dest, remainingMiles - load.distanceUnits, used | load.bit);
      const revenue = load.revenueCents + next.maxRevenue;
      const miles = load.distanceUnits + next.milesUsed;
      if (!Number.isSafeInteger(revenue) || !Number.isSafeInteger(miles)) throw new RangeError('Plan totals exceed safe numeric precision');
      const candidate: Candidate = { maxRevenue: revenue, loadChain: [load.id, ...next.loadChain], milesUsed: miles };
      if (better(candidate, best)) best = candidate;
    }
    memo.set(key, best);
    return best;
  }
  const optimal = solve(start, budget, 0);
  return { loadChain: [...optimal.loadChain], totalRevenue: optimal.maxRevenue / 100, totalMilesUsed: optimal.milesUsed / 100 };
}
