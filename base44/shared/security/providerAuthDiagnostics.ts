import {
  authenticateOrganizationUser, requireOrganization, organizationErrorResponse,
  OrganizationAccessError, PRIVATE_RESPONSE_HEADERS, recordOf, type OrganizationClient,
} from './organizationContext.ts';

export type Provider = 'highway' | 'macropoint' | 'denim' | 'dat' | 'truckstop';
export interface ProviderAuthResult {
  status: 'BLOCKED';
  reason: 'CREDENTIAL_MISSING_OR_PLACEHOLDER' | 'SANDBOX_AUTH_CONTRACT_UNVERIFIED';
}
export type SecretReader = (name: string) => string | undefined;
const keys: Record<Provider, string> = {
  highway: 'HIGHWAY_API_KEY', macropoint: 'MACROPOINT_API_KEY', denim: 'DENIM_API_KEY',
  dat: 'DAT_API_KEY', truckstop: 'TRUCKSTOP_API_KEY',
};

/** Configuration diagnostic only. No provider request, lookup, payment or webhook is sent.
 * A secret's presence is never evidence of successful authentication. Replace this
 * gate only after reviewing each provider's sandbox, auth contract and safe probe.
 */
export function testProviderAuth(readSecret: SecretReader): Record<Provider, ProviderAuthResult> {
  const result = {} as Record<Provider, ProviderAuthResult>;
  for (const provider of Object.keys(keys) as Provider[]) {
    const secret = readSecret(keys[provider]);
    const missing = !secret?.trim() || /your[_ -]|placeholder|change[_ -]?me/i.test(secret);
    result[provider] = {
      status: 'BLOCKED',
      reason: missing ? 'CREDENTIAL_MISSING_OR_PLACEHOLDER' : 'SANDBOX_AUTH_CONTRACT_UNVERIFIED',
    };
  }
  return result;
}

export async function handleProviderAuthDiagnostic(
  req: Request, client: OrganizationClient, readSecret: SecretReader,
): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ error: 'POST required' }, { status: 405, headers: { ...PRIVATE_RESPONSE_HEADERS, Allow: 'POST' } });
  }
  try {
    const user = await authenticateOrganizationUser(client);
    if (user.role !== 'admin') throw new OrganizationAccessError(403, 'Administrator required');
    // Bound body consumption; callers cannot supply URLs, credentials or tenant bindings.
    if (!req.body) throw new OrganizationAccessError(400, 'JSON body required');
    const reader = req.body.getReader();
    let bytes = 0;
    const decoder = new TextDecoder();
    let text = '';
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 4096) {
          await reader.cancel();
          return Response.json({ error: 'Request too large' }, { status: 413, headers: PRIVATE_RESPONSE_HEADERS });
        }
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    let body: Record<string, unknown> | null;
    try { body = recordOf(JSON.parse(text) as unknown); }
    catch { throw new OrganizationAccessError(400, 'Valid JSON required'); }
    if (!body || Object.keys(body).some(key => key !== 'organization_id')) {
      throw new OrganizationAccessError(400, 'Only organization_id is accepted');
    }
    await requireOrganization(client, user, body.organization_id);
    return Response.json({
      mode: 'configuration_only', verified: false, results: testProviderAuth(readSecret),
    }, { headers: PRIVATE_RESPONSE_HEADERS });
  } catch (error: unknown) { return organizationErrorResponse(error); }
}
