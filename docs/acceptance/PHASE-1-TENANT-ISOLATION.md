# Phase 1 — tenant isolation acceptance

## Scope and decision

This adds the requested acceptance endpoint to PR #4 without replacing its existing tested RLS verifier. Base44 entities use `org_id`; `organization_id` is the request-context field, not a PostgreSQL column. No SQL, frontend auth client, external database driver or service-role isolation probe is used.

All check statuses and the overall gate are `PASS` or `BLOCKED`. `security_failure: true` distinguishes a demonstrated vulnerability or cleanup failure from missing prerequisites. BLOCKED never authorizes merge/release. An HTTP 200 is only transport success. Unit tests validate harness behavior; only real regular-user sessions against confirmed isolated data establish live acceptance.

No live configuration, records or permissions were changed, and no live acceptance request was sent during implementation. The checked-in live evidence records missing protected environment values, not a fabricated security pass. Phase 2 is not started.

## Complete source files

- `base44/functions/api/tenantIsolationAcceptance/entry.ts`: request-bound deployed handler and anonymous tracking client.
- `base44/shared/security/tenantIsolationAcceptance.ts`: authorization, positive controls, read/update checks, gate reporting, bounded input and staging binding.
- `base44/functions/__tests__/tenantIsolationAcceptance.test.ts`: executable Jest regressions.
- `scripts/run-tenant-isolation-acceptance.mjs`: operator runner; no secrets printed.
- Reused: `base44/shared/security/rlsVerification.ts` and `organizationContext.ts` from PR #4.

## Server configuration — owner steps

1. Establish an independently isolated Base44 staging application/dataset. Ordinary code branches alone do not isolate live data. Do not configure the production app or upgrade a plan as part of this procedure.
2. Provision two distinct regular app users (`role: user`), each with exactly one active Membership and a matching locked user `org_id`, in distinct active organizations. An additional administrator in organization A invokes the diagnostic. Probe users must not be administrators or service-role clients.
3. In that isolated dataset create or identify two synthetic loads through their owning users. Both `load_number` and `reference_number` must begin with `RLS-QA-`; references must differ and uniquely match their respective fixtures. Both loads must be positively readable by their owners. Do not use real shipment or customer records. Disable external notifications, payments and provider callbacks for these synthetic fixtures. Keep the dataset quiescent during pagination and mutation acceptance.
4. Through the staging app's supported private-upload workflow, obtain an existing synthetic `private://` file URI. Retain the file as an operator-owned test fixture; the harness deletes only the temporary Document record, never the uploaded file or existing loads.
5. Give load A a matching, active, nonrevoked tracking token and a future `tracking_expires_at`. Register the reviewed anonymous `getPublicTracking` handler and verify its SDK invocation name. Its expected envelope is `{ found: true, data: ... }`; wrong registration/contract is BLOCKED, never silently adapted. No real tracking provider is invoked.
6. Register/deploy the reviewed acceptance handler through the supported Base44 workflow in the isolated app only. Keep its dependencies available. The requested nested source path does not independently prove platform registration or deployment. A missing endpoint is BLOCKED.
7. In the isolated app's backend Secrets settings, configure `TENANT_ACCEPTANCE_BINDING` with the actual app ID, organization IDs, synthetic load IDs, private file URI and a future expiration at most 24 hours away. These values are a server-owned allowlist, never request-body overrides. Use this exact JSON shape with real isolated-fixture values:

```json
{
  "app_id": "isolated-app-id",
  "organization_a": "alpha-org-id",
  "organization_b": "beta-org-id",
  "load_a": "alpha-synthetic-load-id",
  "load_b": "beta-synthetic-load-id",
  "isolated": true,
  "expires_at": "2026-12-08T00:00:00.000Z",
  "private_file_uri": "private://synthetic-upload-reference"
}
```

The displayed values illustrate the schema, not provisioned records; compute a current expiration rather than copying that date. The application binding must match platform-provided `BASE44_APP_ID`. Missing, wrong-app, expired, over-24-hour or nonisolated binding blocks all probe construction. The flag is an operator attestation, not automatic discovery of database isolation. Remove the binding after acceptance.

## Local verification commands

Run from the repository root:

```sh
npx jest --runInBand base44/functions/__tests__/tenantIsolationAcceptance.test.ts
npx tsc -p tsconfig.readiness.json
npm test -- --runInBand
npm run build
```

The repository's pre-existing 33 legacy exclusion patterns remain unchanged. Do not interpret included-suite success as all repository tests passing or live isolation passing.

## Generate live PASS/BLOCKED evidence

Supply the following environment values through a protected local session/secret manager; do not paste tokens into chat, commit them, put them in command-line arguments, or enable shell tracing:

| Variable | Value |
| --- | --- |
| `TMS_ACCEPTANCE_APP_ID` | Confirmed isolated staging app ID |
| `TMS_ACCEPTANCE_ORG_A` | Bound organization A ID |
| `TMS_ACCEPTANCE_ADMIN_TOKEN` | Short-lived authenticated administrator session for organization A |
| `TMS_ACCEPTANCE_USER_A_TOKEN` | Short-lived regular-user A session |
| `TMS_ACCEPTANCE_USER_B_TOKEN` | Short-lived regular-user B session |
| `TMS_ACCEPTANCE_ALLOW_MUTATIONS` | Omit/false first; set to `true` only for the explicit isolated-fixture write exercise |

With protected variables loaded, first run read-only:

```sh
node scripts/run-tenant-isolation-acceptance.mjs docs/acceptance/phase1-readonly-evidence.json
```

Then enable `TMS_ACCEPTANCE_ALLOW_MUTATIONS=true` in the same protected environment and run:

```sh
node scripts/run-tenant-isolation-acceptance.mjs docs/acceptance/phase1-live-evidence.json
```

No live request is sent if required variables are missing. Exit 0 means all checks PASS; exit 2 means BLOCKED (including observed security failures). Unexpected local runner/file errors exit nonzero. Inspect all reasons and `security_failure`, not only HTTP status or exit code. Missing configuration cannot pass mutation or document inheritance checks.

## Acceptance coverage

- **Reads:** owner ID and exact-reference positive controls; both directions of foreign get/filter/reference checks; bounded pagination of unfiltered entity lists (maximum 2,000 rows per user, exhausted coverage => BLOCKED). Every returned list row must have the caller's organization. A later API failure does not erase an already observed leak.
- **Updates:** foreign-session attempts change only the synthetic reference. Only 403/404 plus unchanged owner readback qualifies as PASS. 401, 429, timeout or outage is BLOCKED. Accepted or persisted writes are security failures. Any changed reference is restored through the owning session and verified. Separate writes are not described as atomic.
- **Documents:** actual create deliberately omits `org_id`; persisted fetch must match parent load and organization. Private fixture URI only. Finally deletion must be followed by owner get returning 404. A failure blocks cleanup. If create times out or returns no usable ID, review synthetic documents created in that window; automatic recovery cannot identify an unacknowledged row with certainty.
- **Tracking:** reuse the safe primitive-field allowlist, reference binding, coordinate-consent checks, invalid-token response and anonymous direct-load denial. Additionally validate the public response envelope and deny authenticated user B's exact token query. No token, full load, document content or provider response is included in the report.

## Limits and operator cleanup

This is a controlled sequential fixture test, not a concurrency proof, complete schema audit or production-wide scan. The gate does not itself apply permissions. It does not test every endpoint or prove expired/revoked-token behavior beyond the existing active-token/invalid-token checks. Those remain separate release checks. Admin platform reads cannot substitute for signed probes.

If `cleanup` is BLOCKED, stop reruns and inspect the two allowlisted synthetic loads and temporary RLS-QA Document records through their owners. Restore the known reference values and remove orphan test documents, then rerun. Revoke the short-lived sessions and remove the server binding after collecting evidence. Existing test loads/private upload are operator-maintained fixtures and are intentionally retained.

## Implementation verification checkpoint

- 22 new gate regression tests pass.
- All 56 included Jest suites / 488 tests pass; legacy exclusions unchanged.
- Strict readiness TypeScript and runner syntax checks pass.
- Production build passes with the pre-existing large-bundle warning.
- `phase1-live-evidence.json`: BLOCKED because protected environment values are absent. No live request was sent.
- This checkpoint validates the harness source, not deployment, runtime permissions or signed tenant isolation.
