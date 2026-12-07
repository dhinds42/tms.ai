# Production readiness — HOLD

## Verified project state

- Primary source: `dhinds42/tms.ai`, Base44 React/Vite. The live app profile confirms `vite_spa`, current backend runtime and platform authentication. No Next.js or Supabase backend was found for this app, and no unrelated Supabase/TBHI resources were queried or changed.
- PR #4 remained **open, draft, unmerged** when checked. Earlier fixes were source changes; they were not a production rollout.
- Matched Base44 app: `690ad9e79a3ab2ecec0ce973`, TMS.ai. Only main exists. The live package file does not include the review branch's virtualization addition.
- No logistics-app code, .NET code or external database driver was imported.

## Gates

| Gate | Result | Evidence / scope |
| --- | --- | --- |
| Critical/high npm advisories | PASS on review lockfile | 0 critical / 0 high after targeted updates; 23 moderate remain. See root SECURITY-UPDATES.md. Hosted dependencies are a separate acceptance item. |
| Included unit/regression tests | PASS | 54 suites / 455 tests; 33 legacy exclusions remain unchanged. |
| Scoped strict TypeScript | PASS | Readiness, enterprise and priority-fix configurations. Wider legacy JS typing backlog is outside this scope. |
| Changed configured JSX lint / Vite build | PASS | No new build failures. Existing bundle/browser-data warnings remain. |
| Isolated browser interactions | PASS | Real headless Chromium, synthetic data: modal focus both directions, Escape/focus restoration, debounce, render-error retry, skip link, rejection callback, HOS block, 1,000-row scroll/full-access/print mode and a 390px modal check. This does not certify every app page, native devices, notifications or signed-in Base44 workflows. |
| Live Load policy | FAIL | Live read rule grants a complete record merely when tracking_token is non-null, without checking the supplied token. See live-rls-policy-snapshot.json. |
| Live Membership policy | FAIL | No explicit Membership RLS rules in live schema. User org field is editor-locked, but an unprotected membership boundary still needs remediation. |
| Live Document organization boundary | FAIL / runtime BLOCKED | Creator bypass exists in live policy. Source hooks are not proof of an actual create-time platform hook/trigger. No document was created in the live app. |
| Signed two-tenant RLS acceptance | BLOCKED | No isolated staging dataset or two regular probe sessions/fixtures are provisioned. Privileged MCP schema access cannot establish user-token isolation. |
| Live data impact preflight | BLOCKED | Two bounded ID/org-only queries for unowned Load/Document records were rate-limited (429), including a later retry after the returned interval. No affected-row count or clean-data claim is made. |
| Provider webhooks | BLOCKED | No provider secrets listed; no Macropoint/Denim backend receivers located in reviewed source. MacroPoint's official callbacks specify Basic/OAuth, not the previously assumed HMAC header. Denim's provider documentation could not be read publicly. Do not fabricate a contract. |
| Three prior integrations | SOURCE ONLY | Vetting remains explicit simulation; planner and AI logger/card have tests. Real FMCSA, actual provider token-metering and authorized dispatch callbacks remain pending from the preceding phase. |

## RLS diagnostic implementation

Exact requested path: `base44/functions/api/testRLS/entry.ts`; core implementation: `base44/shared/security/rlsVerification.ts`.

- POST, authenticated administrator, valid organization_id, active membership and active Organization required before probe processing.
- Uses two separate real regular-user SDK clients from short-lived session headers; no service-role client is used to claim tenant isolation. Admin probes are blocked.
- Requires known existing `RLS-QA-` fixtures positively readable by their respective users, then verifies cross-tenant get and filter denial in both directions. Missing fixture IDs and expired sessions are BLOCKED, not PASS.
- Document test is read-only by default. An explicitly enabled synthetic write with an existing private QA file deliberately omits org_id, creates through the real SDK, reads back parent ownership and attempts cleanup. The verifier does not call its own ownership helper to manufacture success. Failure or inability to exercise creation is not a trigger pass.
- Public test uses an anonymous client and a known active fixture token, checks the endpoint projection, denial of direct entity access and invalid-token behavior. No loads, documents, tokens or PII are returned in diagnostics.
- Returns per-check `PASS`, `FAIL` or `BLOCKED` plus overall result. No records/tokens are logged or persisted by the diagnostic code. Temporary documents are the only optional writes; use only verified isolated QA data, never a normal branch that shares live data.

After deployment under the verified function name, a secure test operator invokes it with ordinary authenticated admin headers plus `X-RLS-Probe-A` and `X-RLS-Probe-B`. These are short-lived regular-user tokens supplied through a protected channel, never committed, entered into chat or printed in logs. Body fields:

```json
{
  "organization_id": "qa-org-a",
  "other_organization_id": "qa-org-b",
  "load_a_id": "known-qa-load-a",
  "load_b_id": "known-qa-load-b",
  "tracking_token": "active-token-on-the-synthetic-a-fixture",
  "allow_test_document_write": false
}
```

Only when explicitly exercising the create-time test in isolated data, set allow_test_document_write=true and supply private_file_uri referring to an existing private synthetic file. The handler defaults to no document writes. Verify actual function registration/path in the Base44 deployment; a nested source path alone is not proof of an invocable hook or function.

Live proposed policy changes are reviewable in live-rls-proposed-policies.json. They are not applied. They remove token/creator read bypasses and protect Membership operations. A policy change takes immediate effect on shared data; assess orphan records, preserve a rollback snapshot, verify parent/organization immutability in real server write paths, and run signed-user tests before release. No claim is made that these three policy objects constitute a complete database security audit.

## Webhook verification implementation

`base44/shared/security/webhookSignatures.ts` implements the requested HMAC-SHA256 concept using Base44-compatible Web Crypto rather than browser/Node crypto imports.

- Verifies the exact raw bytes, including Unicode/whitespace.
- Rejects missing, non-hex, wrong-length, wrong-key or altered signatures; malformed lengths cannot throw a timingSafeEqual length error.
- Bounds streamed bodies to 1 MiB, verifies before JSON parsing and checks organization_id against a trusted server-side provider binding.
- No receiver reads an unset provider secret or accepts a secret/account binding from request data. No provider-specific header, signing encoding or Basic/OAuth behavior is invented. The generic helper is not declared a working MacroPoint or Denim receiver.
- Signature validity alone does not provide replay/idempotency handling. Timestamp canonicalization, replay storage, provider account-to-tenant mapping, credential rotation and payment/dispatch approval still require their actual provider contracts and acceptance before processing consequential events.

Existing frontend signing/verification stubs fail closed, and the webhook screen explicitly says server setup is required. No external webhook was sent and no payment was processed.

## Browser replay

The standard Chromium launcher initially pointed to a missing binary. A separate scratch-only Chromium runtime was installed through npm to run the tests; no browser package was added to production dependencies.

With Playwright available in the test environment and a valid Chromium executable:

```sh
QA_CHROMIUM_PATH=/path/to/chromium node scripts/run-local-browser-checks.cjs
```

The runner starts and stops Vite and the browser in the same execution environment. Results are in `docs/priority-fixes/browser-checks.json`. The isolated fixture calls no Base44 backend and creates no real customer data. No screenshots, login credentials or financial records were saved.

## Release decision

**Do not release yet.** The branch resolves the reported critical/high npm entries and completes isolated browser checks, but live tenant policy failures remain. An isolated staging app/dataset and two regular tenant accounts are needed for the remaining runtime tests. Ordinary Base44 branches share live data; the current plan denied direct sandbox access, and test data availability must be confirmed before any test mutation. No upgrade or paid commitment was made.

Next consequential work is to establish isolated acceptance data, apply reviewed live-policy corrections with impact/rollback evidence, verify registered document ownership enforcement, configure provider authentication under the real contracts, and exercise all signed and anonymous tests. Main, live policies, live records and production publishing remain unchanged in this phase.

## Follow-up: provider diagnostic and development accessibility

Added `base44/functions/api/testProviderAuth/entry.ts` using the request-bound SDK, admin authorization and active organization/membership checks. It accepts only `organization_id`, bounds input to 4 KiB and returns non-cacheable configuration diagnostics. All five providers (including Truckstop) remain BLOCKED. Missing/placeholder credentials and unverified sandbox authentication contracts are distinguished; a present key or HTTP 200 never manufactures authentication evidence. No provider API, webhook, tracking order, payment or carrier lookup was invoked. The supplied all-PASS JSON is a reported result, not independently verified evidence.

Added exact development dependency `@axe-core/react` 4.14.1 and Vite development-only dynamic initialization before React mounts. Production excludes the checker. Initialization failures leave the app usable; errors log a fixed message without credentials. This enables console diagnostics, not a WCAG AA certification. Interactive axe findings across authenticated pages remain unverified.

Follow-up verification: 55 included Jest suites / 466 tests passed, including authorization, tenant mismatch, malformed/oversized requests and credential-redaction cases. Scoped strict readiness TypeScript passes. Production build succeeds and emitted assets contain no axe checker. The dependency audit still reports 0 critical, 0 high and 23 moderate. The 33 pre-existing legacy test exclusions remain. Live RLS and provider acceptance remain blocked; the release decision remains HOLD.

## Acceptance-gate Phase 1 follow-up

Added the requested `tenantIsolationAcceptance` endpoint, shared checks, protected-session CLI runner and complete operator instructions in `docs/acceptance/PHASE-1-TENANT-ISOLATION.md`. Reuses PR #4's existing verifier while adding list/reference coverage, bidirectional update-denial/readback/restoration, authenticated token-filter denial and verified document cleanup. A current server-owned isolated-app/fixture binding is required; mutation checks require separate explicit opt-in. No raw SQL or service-role isolation proof.

Latest verification: 22 additional regression tests; 56 included suites / 488 tests pass, scoped strict readiness TypeScript passes, runner syntax passes and production build passes. The pre-existing legacy exclusions are unchanged. Saved live gate evidence is BLOCKED due absent isolated staging configuration and protected sessions; no live request, live mutation, main merge or production deployment occurred. Phase 2 awaits owner confirmation.
