/** A minimal, user-scoped SDK boundary. No service-role tenant bypass. */
export interface OrganizationClient {
  auth: { me(): Promise<unknown> };
  entities: {
    Membership: { filter(query: Record<string, string>, sort?: string, limit?: number): Promise<unknown> };
    Organization: { get(id: string): Promise<unknown> };
  };
}
export interface OrganizationContext { readonly organizationId: string; readonly userId: string }
export class OrganizationAccessError extends Error {
  constructor(public readonly status: 400 | 401 | 403, message: string) { super(message); }
}
export function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
export function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
}
function statusOf(error: unknown): unknown { return recordOf(error)?.status; }
export async function authenticateOrganizationUser(client: OrganizationClient): Promise<Record<string, unknown>> {
  const user = await client.auth.me().catch((error: unknown) => {
    if (statusOf(error) === 401) return null;
    throw error;
  });
  const record = recordOf(user);
  if (!record || !identifier(record.id)) throw new OrganizationAccessError(401, 'Sign in required');
  return record;
}
export async function requireOrganization(
  client: OrganizationClient, user: Record<string, unknown>, requestedOrganizationId: unknown,
): Promise<OrganizationContext> {
  if (!identifier(requestedOrganizationId)) throw new OrganizationAccessError(400, 'Valid organization_id required');
  if (!identifier(user.id)) throw new OrganizationAccessError(401, 'Sign in required');
  const aliases = [user.organization_id, user.org_id].filter(value => value !== undefined && value !== null);
  if (aliases.length === 0 || aliases.some(value => value !== requestedOrganizationId)) {
    throw new OrganizationAccessError(403, 'Organization does not match authenticated user');
  }
  const response = await client.entities.Membership.filter({ user_id: user.id, org_id: requestedOrganizationId, status: 'active' }, undefined, 2);
  if (!Array.isArray(response) || response.length !== 1) throw new OrganizationAccessError(403, 'Exactly one active membership required');
  const membership = recordOf(response[0]);
  if (!membership || membership.user_id !== user.id || membership.org_id !== requestedOrganizationId || membership.status !== 'active' || membership.is_active === false) {
    throw new OrganizationAccessError(403, 'Active organization membership required');
  }
  const org = await client.entities.Organization.get(requestedOrganizationId).catch((error: unknown) => {
    if (statusOf(error) === 404) return null;
    throw error;
  });
  const organization = recordOf(org);
  if (!organization || organization.id !== requestedOrganizationId || organization.is_active !== true) {
    throw new OrganizationAccessError(403, 'Organization must be explicitly active');
  }
  return Object.freeze({ organizationId: requestedOrganizationId, userId: user.id });
}
export const PRIVATE_RESPONSE_HEADERS: Record<string, string> = { 'Cache-Control': 'no-store' };
export function organizationErrorResponse(error: unknown): Response {
  const status = error instanceof OrganizationAccessError ? error.status : 503;
  const message = error instanceof OrganizationAccessError ? error.message : 'Service unavailable; request was not approved';
  return Response.json({ error: message }, { status, headers: PRIVATE_RESPONSE_HEADERS });
}
