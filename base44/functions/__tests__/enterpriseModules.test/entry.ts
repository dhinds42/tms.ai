import { createCarrierVetter, scoreFmcsaData, normalizeMcNumber } from '../../../shared/logistics/fmcsaVetting.ts';
import { handleFmcsaVetting } from '../../../shared/logistics/fmcsaVettingHandler.ts';
import type { OrganizationClient } from '../../../shared/security/organizationContext.ts';
const now = new Date('2026-12-06T12:00:00Z');
const safe = { authorityStatus: 'ACTIVE', insuranceExpiryDate: '2027-06-01', safetyRating: 'SATISFACTORY', outOfServiceRate: 15 };
function client(overrides: { user?: unknown; membership?: unknown; org?: unknown } = {}): OrganizationClient {
  return { auth: { me: async () => overrides.user === undefined ? { id: 'user-a', org_id: 'org-a' } : overrides.user }, entities: {
    Membership: { filter: jest.fn().mockResolvedValue(overrides.membership === undefined ? [{ user_id: 'user-a', org_id: 'org-a', status: 'active' }] : overrides.membership) },
    Organization: { get: jest.fn().mockResolvedValue(overrides.org === undefined ? { id: 'org-a', is_active: true } : overrides.org) },
  } };
}
const request = (body: unknown): Request => new Request('https://example.invalid/functions/fmcsaVetting', { method: 'POST', body: JSON.stringify(body) });
describe('Module 1 — carrier vetting', () => {
  test('a verified safe fixture scores zero; simulated data cannot approve', async () => {
    const vet = createCarrierVetter(async () => ({ source: 'verified_provider', data: safe }), () => now);
    expect(await vet('MC-123456')).toMatchObject({ riskScore: 0, isApproved: true });
    expect(scoreFmcsaData(safe, 'simulation', now)).toMatchObject({ riskScore: 50, isApproved: false });
  });
  test.each([
    [{ authorityStatus: 'REVOKED' }, 50], [{ insuranceExpiryDate: '2027-01-05' }, 30],
    [{ safetyRating: 'CONDITIONAL' }, 40], [{ safetyRating: 'UNSATISFACTORY' }, 40], [{ outOfServiceRate: 15.01 }, 20],
  ])('applies requested risk points to %p', (extra, risk) => {
    expect(scoreFmcsaData({ ...safe, ...extra }, 'verified_provider', now)).toMatchObject({ riskScore: risk, isApproved: risk < 50 });
  });
  test('caps cumulative score at 100 and blocks exactly 50', () => {
    expect(scoreFmcsaData({ ...safe, insuranceExpiryDate: '2026-12-15', safetyRating: 'CONDITIONAL', authorityStatus: 'REVOKED', outOfServiceRate: 16 }, 'verified_provider', now).riskScore).toBe(100);
    expect(scoreFmcsaData({ ...safe, insuranceExpiryDate: '2026-12-15', outOfServiceRate: 16 }, 'verified_provider', now).isApproved).toBe(false);
  });
  test.each([null, undefined, {}, { ...safe, outOfServiceRate: NaN }, { ...safe, insuranceExpiryDate: '2027-02-30' }, { ...safe, insuranceExpiryDate: '2026-12-05' }])('fails closed for missing/invalid/expired data %p', data => expect(scoreFmcsaData(data, 'verified_provider', now).isApproved).toBe(false));
  test('validates date boundaries and MC input', () => {
    expect(scoreFmcsaData({ ...safe, insuranceExpiryDate: '2027-01-06' }, 'verified_provider', now).riskScore).toBe(0);
    expect(normalizeMcNumber(' mc 123 ')).toBe('123');
    expect(() => normalizeMcNumber('MC<script>')).toThrow();
    expect(() => scoreFmcsaData(safe, 'verified_provider', new Date(NaN))).toThrow();
  });
  test.each([
    [{ organization_id: 'org-b', mcNumber: '123' }, {}, 403],
    [{ organization_id: null, mcNumber: '123' }, {}, 400],
    [{ organization_id: 'org-a', mcNumber: '123' }, { user: null }, 401],
    [{ organization_id: 'org-a', mcNumber: '123' }, { membership: [] }, 403],
    [{ organization_id: 'org-a', mcNumber: '123' }, { org: { id: 'org-a', is_active: false } }, 403],
    [{ organization_id: 'org-a', mcNumber: '123' }, { user: { id: 'user-a', org_id: 'org-a', organization_id: 'org-b' } }, 403],
  ])('does not vet before verifying tenant context', async (body, overrides, status) => {
    const vet = jest.fn(); const response = await handleFmcsaVetting(request(body), client(overrides), vet);
    expect(response.status).toBe(status); expect(vet).not.toHaveBeenCalled();
  });
  test('authenticated member can request simulation; provider failure returns 503', async () => {
    expect((await handleFmcsaVetting(request({ organization_id: 'org-a', mcNumber: '123' }), client())).status).toBe(200);
    expect((await handleFmcsaVetting(request({ organization_id: 'org-a', mcNumber: '123' }), client(), async () => { throw new Error('outage'); })).status).toBe(503);
  });
});

import { planWeeklyLoads, type Load, PlannerCapacityError } from '../../shared/math/weeklyLoadPlanner/entry.ts';
describe('Module 2 — weekly load planner', () => {
  const loads: Load[] = [
    { id: 'high-rpm-dead-end', origin: 'A', dest: 'Z', distance: 100, revenue: 500 },
    { id: 'chain-start', origin: 'A', dest: 'B', distance: 200, revenue: 600 },
    { id: 'chain-finish', origin: 'B', dest: 'C', distance: 200, revenue: 700 },
  ];
  test('maximizes chain revenue instead of isolated RPM', () => expect(planWeeklyLoads('A', 400, loads)).toEqual({ loadChain: ['chain-start', 'chain-finish'], totalRevenue: 1300, totalMilesUsed: 400 }));
  test('returns empty for no connected loads or zero budget', () => {
    expect(planWeeklyLoads('X', 400, loads)).toEqual({ loadChain: [], totalRevenue: 0, totalMilesUsed: 0 });
    expect(planWeeklyLoads('A', 0, loads).loadChain).toEqual([]);
    expect(planWeeklyLoads('A', 100, []).loadChain).toEqual([]);
  });
  test('does not reuse shipments in cycles and respects the mileage ceiling', () => {
    const result = planWeeklyLoads('A', 600, [loads[1], { id: 'back', origin: 'B', dest: 'A', distance: 100, revenue: 500 }]);
    expect(result).toEqual({ loadChain: ['chain-start', 'back'], totalRevenue: 1100, totalMilesUsed: 300 });
    expect(planWeeklyLoads('A', 399.99, loads).totalMilesUsed).toBeLessThanOrEqual(399.99);
  });
  test('avoids memo collision when the same city and budget have different used shipments', () => {
    const routes: Load[] = [
      { id: 'loop', origin: 'A', dest: 'A', distance: 1, revenue: 100 },
      { id: 'out', origin: 'A', dest: 'B', distance: 1, revenue: 0 },
      { id: 'back', origin: 'B', dest: 'A', distance: 1, revenue: 0 },
    ];
    expect(planWeeklyLoads('A', 5, routes).totalRevenue).toBe(100);
  });
  test('handles fractional miles and dollar cents without floating accumulation', () => expect(planWeeklyLoads(' a ', 0.3, [
    { id: 'a', origin: 'A', dest: 'B', distance: 0.1, revenue: 0.1 },
    { id: 'b', origin: 'B', dest: 'C', distance: 0.2, revenue: 0.2 },
  ])).toEqual({ loadChain: ['a', 'b'], totalRevenue: 0.3, totalMilesUsed: 0.3 }));
  test.each([null, undefined, NaN, Infinity, -1, 0.001])('rejects invalid mileage budgets %p', value => expect(() => planWeeklyLoads('A', value as number, loads)).toThrow());
  test('rejects malformed/duplicate/zero-distance loads and excessive batches', () => {
    expect(() => planWeeklyLoads(' ', 1, [])).toThrow();
    expect(() => planWeeklyLoads('A', 1, null as unknown as Load[])).toThrow();
    expect(() => planWeeklyLoads('A', 1, [{ ...loads[0], distance: 0 }])).toThrow();
    expect(() => planWeeklyLoads('A', 1, [{ ...loads[0], revenue: NaN }])).toThrow();
    expect(() => planWeeklyLoads('A', 1, [loads[0], loads[0]])).toThrow();
    expect(() => planWeeklyLoads('A', 1, Array.from({ length: 21 }, (_, i) => ({ ...loads[0], id: String(i) })))).toThrow(PlannerCapacityError);
  });
  test('uses stable tie breaks independent of input order', () => {
    const options: Load[] = [{ id: 'z', origin: 'A', dest: 'B', distance: 2, revenue: 10 }, { id: 'a', origin: 'A', dest: 'C', distance: 1, revenue: 10 }];
    expect(planWeeklyLoads('A', 2, options).loadChain).toEqual(['a']);
    expect(planWeeklyLoads('A', 2, [...options].reverse()).loadChain).toEqual(['a']);
  });
  test('matches a brute-force oracle for small graphs', () => {
    function oracle(at: string, remaining: number, list: Load[]): number {
      return Math.max(0, ...list.filter(l => l.origin === at && l.distance <= remaining).map(l => l.revenue + oracle(l.dest, remaining - l.distance, list.filter(other => other.id !== l.id))));
    }
    for (let budget = 0; budget <= 600; budget += 100) expect(planWeeklyLoads('A', budget, loads).totalRevenue).toBe(oracle('A', budget, loads));
  });
});

import { calculateAICostCents, createAIUsageLogger, type AIUsageClient } from '../../../shared/ai/costTracking.ts';
describe('Module 3A — tenant AI accounting', () => {
  function loggingClient(): AIUsageClient {
    return { ...client(), asServiceRole: { entities: { AILog: { create: jest.fn(async data => ({ id: 'log-a', ...data })) } } } };
  }
  test('converts illustrative USD per 1K to integer cents once', () => {
    expect(calculateAICostCents('gpt-4o', 1000, 1000)).toBe(2);
    expect(calculateAICostCents('gpt-4o', 1000, 0)).toBe(1);
    expect(calculateAICostCents('gpt-4o', 0, 0)).toBe(0);
    expect(calculateAICostCents('gpt-4o', 1, 0)).toBe(0);
  });
  test.each([null, undefined, NaN, Infinity, -1, 1.1, Number.MAX_SAFE_INTEGER + 1])('rejects invalid tokens %p', count => expect(() => calculateAICostCents('gpt-4o', count as number, 0)).toThrow());
  test('rejects unknown model pricing instead of inventing a free rate', () => {
    expect(() => calculateAICostCents('unknown-model', 1000, 1000)).toThrow();
    expect(() => calculateAICostCents('__proto__', 1000, 1000)).toThrow();
  });
  test('persists server-confirmed tenant usage and time without prompt content', async () => {
    const c = loggingClient(); const logAIUsage = await createAIUsageLogger(c, 'org-a', () => now);
    const log = await logAIUsage('org-a', 'dispatch', 'gpt-4o', 1000, 1000);
    expect(log).toEqual({ id: 'log-a', organization_id: 'org-a', feature: 'dispatch', model: 'gpt-4o', input_tokens: 1000, output_tokens: 1000, cost_cents: 2, timestamp: now.toISOString() });
  });
  test('rejects cross-tenant usage without writing', async () => {
    const c = loggingClient(); const log = await createAIUsageLogger(c, 'org-a');
    await expect(log('org-b', 'dispatch', 'gpt-4o', 1, 1)).rejects.toThrow(); expect(c.asServiceRole.entities.AILog.create).not.toHaveBeenCalled();
  });
  test('revoked membership, invalid clocks and storage failure fail closed', async () => {
    const c = loggingClient(); const log = await createAIUsageLogger(c, 'org-a');
    jest.mocked(c.entities.Membership.filter).mockResolvedValue([]);
    await expect(log('org-a', 'dispatch', 'gpt-4o', 1, 1)).rejects.toThrow(); expect(c.asServiceRole.entities.AILog.create).not.toHaveBeenCalled();
    const c2 = loggingClient(); const invalidTime = await createAIUsageLogger(c2, 'org-a', () => new Date(NaN));
    await expect(invalidTime('org-a', 'dispatch', 'gpt-4o', 1, 1)).rejects.toThrow();
    const log2 = await createAIUsageLogger(c2, 'org-a');jest.mocked(c2.asServiceRole.entities.AILog.create).mockRejectedValue(new Error('storage offline'));
    await expect(log2('org-a', 'dispatch', 'gpt-4o', 1, 1)).rejects.toThrow('storage offline');
  });
});
