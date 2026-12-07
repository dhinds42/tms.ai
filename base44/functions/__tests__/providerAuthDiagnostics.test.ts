import { handleProviderAuthDiagnostic, testProviderAuth } from '../../shared/security/providerAuthDiagnostics';
import type { OrganizationClient } from '../../shared/security/organizationContext';
const readSecret = jest.fn(() => 'synthetic-credential-not-deployed');
function client(role = 'admin', org = 'org-a'): OrganizationClient {
  return {
    auth: { me: async () => ({ id: 'user-a', role, org_id: org }) },
    entities: {
      Membership: { filter: async () => [{ user_id: 'user-a', org_id: org, status: 'active' }] },
      Organization: { get: async () => ({ id: org, is_active: true }) },
    },
  };
}
const request = (body: unknown = { organization_id: 'org-a' }): Request => new Request('https://example.invalid/diagnostic', { method: 'POST', body: JSON.stringify(body) });
test('present credentials never manufacture PASS and are not returned', () => {
  const result = testProviderAuth(readSecret);
  expect(Object.keys(result)).toHaveLength(5);
  expect(Object.values(result).every(value => value.status === 'BLOCKED')).toBe(true);
  expect(JSON.stringify(result)).not.toContain('synthetic-credential');
});
test.each([undefined, '', '  ', 'your_sandbox_key_here', 'placeholder'])('rejects absent or placeholder credentials %p', value => {
  expect(testProviderAuth(() => value).highway.reason).toBe('CREDENTIAL_MISSING_OR_PLACEHOLDER');
});
test('unauthenticated callers cannot inspect credential configuration', async () => {
  const sdk = client(); sdk.auth.me = async () => null;
  expect((await handleProviderAuthDiagnostic(request(), sdk, readSecret)).status).toBe(401);
  expect(readSecret).not.toHaveBeenCalled();
});
test('non-admin and cross-tenant admin callers cannot inspect configuration', async () => {
  expect((await handleProviderAuthDiagnostic(request(), client('user'), readSecret)).status).toBe(403);
  expect((await handleProviderAuthDiagnostic(request({ organization_id: 'org-b' }), client(), readSecret)).status).toBe(403);
  expect(readSecret).not.toHaveBeenCalled();
});
test('rejects arbitrary endpoint input, malformed JSON and oversized bodies before secrets', async () => {
  expect((await handleProviderAuthDiagnostic(request({ organization_id: 'org-a', url: 'https://example.invalid' }), client(), readSecret)).status).toBe(400);
  const invalid = new Request('https://example.invalid', { method: 'POST', body: '{' });
  expect((await handleProviderAuthDiagnostic(invalid, client(), readSecret)).status).toBe(400);
  expect((await handleProviderAuthDiagnostic(request('x'.repeat(5000)), client(), readSecret)).status).toBe(413);
  expect(readSecret).not.toHaveBeenCalled();
});
test('requires active membership before secrets are read', async () => {
  const sdk = client(); sdk.entities.Membership.filter = async () => [];
  expect((await handleProviderAuthDiagnostic(request(), sdk, readSecret)).status).toBe(403);
  expect(readSecret).not.toHaveBeenCalled();
});
test('verified org admin receives explicitly unverified, non-cacheable configuration only', async () => {
  const response = await handleProviderAuthDiagnostic(request(), client(), readSecret);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toMatchObject({ verified: false, mode: 'configuration_only', results: { highway: { status: 'BLOCKED' } } });
});
