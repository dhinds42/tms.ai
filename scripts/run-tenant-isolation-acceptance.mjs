import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createClient } from '@base44/sdk';

const checkNames = ['cross_tenant_read', 'cross_tenant_update', 'document_inheritance', 'public_tracking', 'cleanup'];
function blocked(reason) {
  return { version: 1, run_id: randomUUID(), overall: 'BLOCKED', security_failure: false,
    checks: Object.fromEntries(checkNames.map(name => [name, { status: 'BLOCKED', reason, security_failure: false }])) };
}
async function run() {
  const names = ['TMS_ACCEPTANCE_APP_ID', 'TMS_ACCEPTANCE_ORG_A', 'TMS_ACCEPTANCE_ADMIN_TOKEN', 'TMS_ACCEPTANCE_USER_A_TOKEN', 'TMS_ACCEPTANCE_USER_B_TOKEN'];
  if (names.some(name => !process.env[name]?.trim())) return blocked('Required protected environment values are absent; no live request was sent');
  const sdk = createClient({ appId: process.env.TMS_ACCEPTANCE_APP_ID, token: process.env.TMS_ACCEPTANCE_ADMIN_TOKEN });
  try {
    const response = await sdk.functions.fetch('tenantIsolationAcceptance', {
      method: 'POST',
      signal: AbortSignal.timeout(120000),
      headers: { 'Content-Type': 'application/json', 'X-RLS-Probe-A': process.env.TMS_ACCEPTANCE_USER_A_TOKEN, 'X-RLS-Probe-B': process.env.TMS_ACCEPTANCE_USER_B_TOKEN },
      body: JSON.stringify({ organization_id: process.env.TMS_ACCEPTANCE_ORG_A, allow_mutations: process.env.TMS_ACCEPTANCE_ALLOW_MUTATIONS === 'true' }),
    });
    if (response.status !== 200) return blocked(`Acceptance endpoint returned HTTP ${response.status}; no successful acceptance claimed`);
    const body = await response.json();
    if (!body || !['PASS', 'BLOCKED'].includes(body.overall) || typeof body.security_failure !== 'boolean' || !body.checks) return blocked('Acceptance endpoint response shape was invalid');
    // Persist only the known report fields; never arbitrary backend bodies or session material.
    const checks = {};
    for (const name of checkNames) {
      const item = body.checks[name];
      if (!item || !['PASS', 'BLOCKED'].includes(item.status) || typeof item.reason !== 'string' || typeof item.security_failure !== 'boolean') return blocked('Acceptance endpoint check shape was invalid');
      checks[name] = { status: item.status, reason: item.reason, security_failure: item.security_failure };
    }
    const securityFailure = body.security_failure || Object.values(checks).some(check => check.security_failure);
    return { version: 1, run_id: typeof body.run_id === 'string' ? body.run_id : randomUUID(),
      overall: !securityFailure && Object.values(checks).every(check => check.status === 'PASS') ? 'PASS' : 'BLOCKED', security_failure: securityFailure, checks };
  } catch { return blocked('Acceptance endpoint unavailable, session rejected or request timed out; no successful acceptance claimed'); }
}
const report = await run();
const output = JSON.stringify(report, null, 2) + '\n';
if (process.argv[2]) await writeFile(process.argv[2], output, { mode: 0o600 });
else process.stdout.write(output);
process.exitCode = report.overall === 'PASS' ? 0 : 2;
