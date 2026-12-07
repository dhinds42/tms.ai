import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { secrets } from 'base44:runtime';
import { handleProviderAuthDiagnostic } from '../../../shared/security/providerAuthDiagnostics.ts';
import { organizationErrorResponse } from '../../../shared/security/organizationContext.ts';

export default async function(req: Request): Promise<Response> {
  try {
    const sdk = createClientFromRequest(req);
    return await handleProviderAuthDiagnostic(req, {
      auth: sdk.auth,
      entities: { Membership: sdk.entities.Membership, Organization: sdk.entities.Organization },
    }, name => secrets.get(name));
  } catch (error: unknown) { return organizationErrorResponse(error); }
}
