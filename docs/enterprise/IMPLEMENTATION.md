# Enterprise logistics modules — source implementation

All three modules were implemented sequentially on the existing review branch. This is source completion and local verification, not a deployed/live acceptance claim. No logistics-app files were read or copied. The scoring, DP, usage accounting and approval UX were written from the supplied requirements.

## Paths and exact contents

The application is Base44 + React/Vite, not Next.js. These paths follow the existing repo and the requested directory names. Open each file for its full, exact contents:

| Module | Requested entry | Supporting implementation |
| --- | --- | --- |
| 1 | [fmcsaVetting/entry.ts](../../base44/functions/api/fmcsaVetting/entry.ts) | [typed risk engine](../../base44/shared/logistics/fmcsaVetting.ts), [HTTP handler](../../base44/shared/logistics/fmcsaVettingHandler.ts), [tenant guard](../../base44/shared/security/organizationContext.ts) |
| 2 | [weeklyLoadPlanner/entry.ts](../../base44/functions/shared/math/weeklyLoadPlanner/entry.ts) | Pure, typed, bounded exact DP; no DB driver or external routing package |
| 3A | [costTracking.ts](../../base44/functions/shared/ai/costTracking.ts) | [logger and calculation](../../base44/shared/ai/costTracking.ts), [AILog Base44 schema candidate](entity-schema-candidates/AILog.json) |
| 3B | [AIRecommendationCard.tsx](../../src/components/dispatch/AIRecommendationCard.tsx) | Typed React/Tailwind component; no extra UI dependencies |
| Tests | [server/financial tests](../../base44/functions/__tests__/enterpriseModules.test/entry.ts) | [card rendering/decision tests](../../base44/functions/__tests__/aiRecommendationCard.test/entry.ts) |

Shared server code lives in base44/shared to keep it out of client bundles. Entry files retain the exact requested paths. The app's Base44 deployment must register the nested HTTP entry as function `fmcsaVetting`; the SDK invokes single function names, not nested URL paths.

## Module 1 completion and assumptions

`vetCarrier(mcNumber)` is exported from the requested entry, backed by a typed provider adapter. MC input accepts 1–8 digits with optional MC prefix. `rawFmcsaData` is a typed, normalized projection, not `any`. The OOS rate uses percentage points: 16 means 16%, not 0.16.

Scoring adds 50 for non-ACTIVE authority, 30 for insurance expiring within 30 calendar days inclusive, 40 for CONDITIONAL/UNSATISFACTORY, and 20 for OOS >15; total is capped at 100. `isApproved` is exactly `riskScore < 50`. Unknown/malformed data, expired insurance and simulation impose a score floor of 50; this fail-closed extension prevents an expired policy or a mock response from approving a carrier. Dates are compared as UTC calendar dates, with invalid dates rejected. NOT_RATED is flagged but has no extra points under the supplied scoring policy. The policy can score CONDITIONAL/UNSATISFACTORY below 50 in isolation: this is only the requested triage threshold, not a regulatory/insurance determination or an instruction to dispatch.

The default provider is a clearly labeled, unknown-data simulation. It does not invent FMCSA records and never returns approval. `createCarrierVetter(provider, clock)` accepts a trusted backend provider for tests/future integration. The HTTP body cannot select a verified source or inject registry results. No FMCSA API key, provider identity or actual response contract has been supplied. There is no live SAFER integration, no carrier-account activation, no identity/double-brokering guarantee, and no carrier write or dispatch side effect in this module. A real adapter needs authoritative mapping, bounded timeout, freshness evidence and staging acceptance before use.

Every POST authenticates first, requires `organization_id`, compares it with the signed-in user's tenant field(s), checks exactly one active membership owned by that user, and confirms an explicitly active Organization. Missing, conflicting, duplicate, inactive and unavailable context is denied; admins do not bypass it. All reads are user-scoped SDK calls. Authentication is 401, mismatched membership is 403, invalid input is 400, upstream failure is 503. No confidential exception payload is returned.

Client invocation after the backend function is registered:

```ts
const { data } = await base44.functions.invoke('fmcsaVetting', {
  organization_id: verifiedCurrentOrgId,
  mcNumber: 'MC-123456',
});
// Default result is explicitly simulated and isApproved === false.
```

Jest example (complete executable tests are in the linked suite):

```ts
const vet = createCarrierVetter(async () => ({
  source: 'verified_provider',
  data: { authorityStatus: 'REVOKED', insuranceExpiryDate: '2027-06-01',
          safetyRating: 'SATISFACTORY', outOfServiceRate: 10 },
}), () => new Date('2026-12-06T12:00:00Z'));
expect(await vet('123456')).toMatchObject({ riskScore: 50, isApproved: false });
```

## Module 2 completion and assumptions

`planWeeklyLoads(startCity, maxMiles, availableLoads)` returns the optimal connected chain within the mileage cap. Revenue is dollars with at most two decimal places, and distances/mileage caps support hundredths of a mile. Both become safe integers internally; zero/negative/NaN/missing distances and invalid revenues are rejected. A zero budget or no connected loads returns the requested empty plan. City comparison trims whitespace and ignores case, with no fuzzy geographic matching.

The memoized state includes `[city, remainingMiles, usedLoadBitset]`. City and mileage alone are insufficient for real one-off loads: a cycle can otherwise book the same shipment repeatedly. Each ID can be used once; duplicate input IDs fail. Ties prefer fewer miles, then a stable ID chain. The result is exact for the supplied candidate set. It accepts at most 20 loads and 100,000 visited states, failing explicitly when exhausted rather than returning a silently suboptimal plan. This bounded subset-DP is exponential in the worst case. It is not an unlimited fleet optimizer.

Only connected, loaded legs are modeled. There is no implicit free repositioning; loads at another city are unavailable. Pickup/delivery time windows, driving time, HOS, equipment, empty-mile distance/cost, return-to-base requirements and actual weekly scheduling cannot be inferred from the five-field Load interface. Revenue optimization is not net-profit optimization. No booking or dispatch occurs.

```ts
test('avoids a high-RPM dead end', () => {
  expect(planWeeklyLoads('A', 400, [
    { id: 'trap', origin: 'A', dest: 'Z', distance: 100, revenue: 500 },
    { id: 'one', origin: 'A', dest: 'B', distance: 200, revenue: 600 },
    { id: 'two', origin: 'B', dest: 'C', distance: 200, revenue: 700 },
  ])).toEqual({ loadChain: ['one', 'two'], totalRevenue: 1300, totalMilesUsed: 400 });
});
```

## Module 3A completion and assumptions

`createAIUsageLogger(client, organizationId)` authenticates a backend request and returns the requested five-argument named `logAIUsage` wrapper. A request-bound factory is necessary because a standalone backend singleton cannot know the signed-in tenant. It rechecks auth and membership immediately before each append, including after long-running model work, and rejects a different org ID. Only a narrow service-role AILog append is elevated, after the tenant gate; this prevents ordinary users forging accounting through direct entity creates. No public usage-writing API was added. Use the returned function only with actual server-observed provider usage, never browser-supplied counts.

```ts
// Inside a trusted backend request with its already-created Base44 client:
const logAIUsage = await createAIUsageLogger({
  auth: base44.auth,
  entities: { Membership: base44.entities.Membership, Organization: base44.entities.Organization },
  asServiceRole: { entities: { AILog: base44.asServiceRole.entities.AILog } },
}, organizationId);
await logAIUsage(organizationId, 'dispatch', 'gpt-4o', providerInputTokens, providerOutputTokens);
```

The example map uses the brief's illustrative USD/1,000-token rates, not a current price quote. Unknown model pricing is rejected. Counts must be nonnegative safe integers. Integer arithmetic converts USD/1K into cents and rounds half-up once per call; very small calls can round to zero cents. With 1,000 input and 1,000 output tokens at the sample rates the recorded estimate is 2 cents. A zero-token call records zero. Costs are estimates, not provider invoices, credits, taxes or billing authorization. No prompts, document contents, personal data or model outputs are written to AILog. Token counts and timestamp remain available for reconciliation. No automatic write retry or exactly-once billing claim is made; a failed/unknown acknowledgment needs inspection before retry.

The entity schema includes all seven requested fields. **Compatibility adjustment:** `organization_id` stores the canonical Base44 Organization ID. This repo's IDs are opaque string references, with no UUID mapping in Organization. Enforcing UUID-only would break existing tenants. The primary candidate accepts either the existing opaque ID or a canonical UUID; [AILog.uuid.example.json](entity-schema-candidates/AILog.uuid.example.json) gives the requested strict UUID variant only for deployments whose Organization IDs are actually UUIDs. Do not apply both. No UUID conversion or new tenant identity is fabricated.

Schema rules restrict reads to the existing locked `user.org_id` and nonblank matching organization IDs. App-user creates/updates/deletes are restricted to actual platform editors; the trusted server append uses service role. Boolean `false` is deliberately not used for create/update because Base44 does not enforce it for those operations. Editors retain administrative access under platform permissions. Read rules do not provide a global admin bypass. Membership protections and User org locks from the prior hardening remain rollout prerequisites.

Managed `base44/entities/**` snapshots are unchanged, per this repo's ownership rules. Apply the chosen new entity through Base44 and let it sync before invoking the logger. The current legacy InvokeLLM call sites do not expose verified token metadata in this source; they were not relabeled as metered calls or given fabricated usage. Wiring those provider-specific calls after actual usage metadata is available is still required for whole-app spend coverage. No claim is made that all historical/current AI spend is captured.

## Module 3B completion and assumptions

The React card contains the requested heading, truck ID, margin, text/color HOS status, explicit Approve & Dispatch / Reject controls, and a labeled rejection textarea with Submit Rejection. The callback receives trimmed, nonblank text of at most 1,000 characters. Unknown/noncompliant HOS and invalid margin or missing IDs block approval. Margin uses a supported -100% to 100% range; wider values require explicit product policy. Async callbacks display pending/error states; repeated in-flight decisions are blocked, and a confirmed outcome locks the card. Changing the actual recommendation resets local decision state. Failed callbacks remain retryable; the server must make real dispatch commands idempotent because transport failures can have an unknown outcome.

Native semantic controls use existing Tailwind/Shadcn styling conventions without importing the legacy untyped UI wrappers. No new dependencies were introduced. Rejection remains in the provided callback; it is not automatically transmitted for fine-tuning. Any future training/export needs a separate approved data-handling process.

This component does not dispatch on render or infer truck assignments from a driver's ID. It is a reusable component, not a new blanket replacement for every legacy AI page. The host passes an actual truck proposal and a server-authorized dispatch callback. That server must independently recheck tenant access, HOS freshness, truck availability, equipment and conflicts and persist the approval/rejection; client props are not a security boundary. No automatic load update, external communication or payment is added.

## Verification and remaining gates

- Module 1: 21 targeted tests passed before proceeding to Module 2.
- Modules 1–2: 35 targeted tests passed before proceeding to Module 3.
- Full included Jest runner: 50 suites / 408 tests passed (61 new cases beyond the prior 347), including card SSR and callback gates. These are mocked SDK/unit tests, not live signed-account acceptance. The 33 legacy exclusions remain unchanged.
- `npx tsc -p tsconfig.enterprise.json`: strict, no-emit check passed for all new modules and tests, using a pinned npm SDK declaration. The wider repository's existing JS type backlog is outside this passing scope.
- `npm run build`: passed. Existing bundle-size, browser-data and legacy browser crypto warnings remain.
- No package/lockfile changes. Existing dependency advisories from the previous assessment remain unresolved.
- No production deploy, schema application, live API invocation, real dispatch, AI request, model training, billing or data backfill performed.
- Required before release: Base44 function registration/bundling; AILog candidate application and signed direct-entity access tests; two-tenant auth tests with live sessions; trusted FMCSA provider; actual usage-metadata instrumentation; callback integration/persistence and browser/device rejection/approval acceptance. React server rendering and pure callback tests do not establish keyboard/mobile/browser interaction acceptance.
