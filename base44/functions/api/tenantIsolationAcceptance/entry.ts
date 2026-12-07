import { createClient, createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { secrets } from 'base44:runtime';
import {
  handleTenantIsolationAcceptance, parseAcceptanceBinding, type AcceptanceClient,
} from '../../../shared/security/tenantIsolationAcceptance.ts';
import { organizationErrorResponse } from '../../../shared/security/organizationContext.ts';

export default async function(req: Request): Promise<Response> {
  try {
    const actor = createClientFromRequest(req);
    const appId = secrets.get('BASE44_APP_ID');
    if (!appId) throw new Error('Platform app binding unavailable');
    const binding = parseAcceptanceBinding(secrets.get('TENANT_ACCEPTANCE_BINDING'), appId);
    const anonymous = createClient({ appId });
    const factory = (token: string): AcceptanceClient => {
      const sdk = createClient({ appId, token });
      return { auth: sdk.auth, entities: {
        Membership: sdk.entities.Membership, Organization: sdk.entities.Organization,
        Load: sdk.entities.Load, Document: sdk.entities.Document,
      } };
    };
    return await handleTenantIsolationAcceptance(req, {
      auth: actor.auth,
      entities: { Membership: actor.entities.Membership, Organization: actor.entities.Organization },
    }, factory, {
      getLoad: id => anonymous.entities.Load.get(id),
      async lookup(token) {
        const response = await anonymous.functions.fetch('getPublicTracking', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trackingToken: token }),
        });
        return { status: response.status, body: await response.json() as unknown };
      },
    }, binding);
  } catch (error: unknown) { return organizationErrorResponse(error); }
}
