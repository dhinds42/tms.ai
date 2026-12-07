# Security updates — review branch

Baseline: `3034d72ba29f34c229d0cf279b956b84620323ee`. These changes are for review; the live Base44 app has not been updated or released.

## Audit result

`npm audit --json` before: 53 affected-package entries (2 critical, 22 high, 28 moderate, 1 low).
After the changes: **0 critical, 0 high, 23 moderate**. Affected-package counts are not distinct exploit counts. The result covers the checked-in npm dependency graph, not Base44's hosted platform/runtime or separately resolved `npm:` backend imports.

| Package | Previous locked version | New locked version | Change / validation |
| --- | --- | --- | --- |
| cross-spawn | 7.0.6 | 7.1.2 | Critical remediation within v7. Updated separately; 430 tests passed immediately afterwards. |
| jspdf | 2.5.2 | 4.2.1 | Critical remediation; separate install and 430-test pass. Real PDF-buffer generation is now regression-tested. |
| zod | 3.25.76 | 4.6.7 | Required major upgrade for the reported high advisory; 430 original tests passed, then an additional adapter test exposed the compatibility issue below. |
| @hookform/resolvers | 4.1.3 | 5.9.2 | Zod-4-compatible adapter. Valid, negative and NaN inputs are tested. |
| ws | 8.21.0 | 8.23.0 | Narrow root override within v8 fixes the transitive high advisory without downgrading Base44 SDK; 430 tests passed after the override. |
| vite | 6.3.6 | 6.4.6 | Compatible audit fix; local dev server and production build tested. |
| rollup | 4.52.0 | 4.70.0 | Compatible audit fix; production bundle tested. |
| lodash | 4.17.21 | 4.18.1 | Compatible audit fix; suite/build pass. |
| dompurify | 2.5.8 | 3.5.1 | Updated through jsPDF plus compatible fixes. |
| socket.io-parser | 4.2.6 | 4.2.7 | Compatible audit fix. Live provider/realtime acceptance is still separate. |

The complete 96-entry locked-version change inventory is in `docs/readiness/dependency-version-changes.json`.

## Commands and regression checkpoints

1. `npm update cross-spawn --ignore-scripts --no-audit --no-fund`, then `npm test -- --runInBand`: 430 passed.
2. `npm install jspdf@4.2.1 --save-exact --ignore-scripts --no-audit --no-fund`, then tests: 430 passed.
3. `npm audit fix --ignore-scripts --no-fund`, then tests: 430 passed. Audit reduced to zero critical / five high.
4. Install Zod 4.6.7, then tests: 430 passed.
5. Pin `overrides.ws` to 8.23.0 and reinstall, then tests: 430 passed. Audit reached zero critical/high.
6. Additional real dependency compatibility tests found the old resolver throwing instead of returning validation errors for Zod 4 invalid input. Updated to resolver 5.9.2. Final suite: **54 suites / 455 tests passed**.

No `npm audit fix --force`, SDK downgrade or arbitrary old-version rollback was used. The audit's proposed SDK downgrade to 0.7.1 was not accepted. Twenty-three moderate entries remain, predominantly test tooling and the unused legacy rich-text dependency chain; they are not marked resolved or accepted here.

## Breaking changes

- **jsPDF 2 → 4:** upstream major API/security behavior changes, including reduced legacy-browser support and stricter handling of potentially unsafe output/file operations. No application jsPDF imports were located before this change. The new dependency test generates a real `%PDF-` buffer. Do not assume every optional HTML/image/plugin pathway has been accepted.
- **Zod 3 → 4:** changed error/schema APIs affect adapters. The old resolver failed the new invalid-input test; updating the resolver fixes that path. Future legacy `.errors`-based code must migrate to the appropriate v4 interface. Existing app source did not import Zod or the resolver directly, but their interoperability is now tested.
- **Client credential workflow:** Settings no longer collects, decrypts or stores integration credentials in localStorage. Insecure reversible encoding is removed. Integration tabs explicitly require server setup, without claiming a successful save. Existing browser copies are not silently deleted or migrated; the owner must rotate/remove any previously used provider credentials after server-side provisioning.
- **Webhook simulator:** the browser-generated signing-secret/delivery simulator is disabled, and the browser verifier is deprecated in favor of server-only verification. The page no longer exposes signing secrets or reports simulated delivery as a real integration. This is deliberate fail-closed behavior until a real server integration is configured.

## Backend and deployment limits

The new `testRLS` entry uses the installed SDK version 0.8.64 and typed SDK clients. Older backend entries still have separately pinned imports; the lockfile override cannot prove their hosted transitive resolution is patched. Resolve/inspect the actual deployed backend dependency graph in staging before release.

The current Base44 workspace refused direct sandbox-bridge access with PREMIUM_REQUIRED. No plan upgrade, paid commitment, builder-AI turn, main edit or production publish was performed. A source branch is not data isolation: Base44 documents shared data across ordinary branches. Live RLS acceptance requires a verified isolated test environment and two regular, distinct-tenant sessions.

## Primary references

- jsPDF patched advisory: https://github.com/parallax/jsPDF/security/advisories/GHSA-wfv2-pwc8-crg5
- cross-spawn advisory identified by audit: https://github.com/advisories/GHSA-w3gc-668g-rf8f
- MacroPoint official callback authentication: https://docs.macropoint.com/
- Base44 branch/data isolation: https://base44.com/blog/news/introducing-branches
