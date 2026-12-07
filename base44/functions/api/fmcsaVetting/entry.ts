import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { handleFmcsaVetting } from '../../../shared/logistics/fmcsaVettingHandler.ts';
import { organizationErrorResponse } from '../../../shared/security/organizationContext.ts';
export { vetCarrier } from '../../../shared/logistics/fmcsaVetting.ts';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    return await handleFmcsaVetting(req, {
      auth: base44.auth,
      entities: { Membership: base44.entities.Membership, Organization: base44.entities.Organization },
    });
  }
  catch (error: unknown) { return organizationErrorResponse(error); }
}
