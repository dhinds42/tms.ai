import { authenticateOrganizationUser, requireOrganization, recordOf, organizationErrorResponse, PRIVATE_RESPONSE_HEADERS, type OrganizationClient } from '../security/organizationContext.ts';
import { normalizeMcNumber, vetCarrier, type CarrierVettingResult } from './fmcsaVetting.ts';
export async function handleFmcsaVetting(req: Request, client: OrganizationClient, vet: (mcNumber: string) => Promise<CarrierVettingResult> = vetCarrier): Promise<Response> {
  if (req.method !== 'POST') return Response.json({ error: 'POST required' }, { status: 405, headers: PRIVATE_RESPONSE_HEADERS });
  try {
    const user = await authenticateOrganizationUser(client);
    const body = recordOf(await req.json().catch(() => null));
    if (!body) return Response.json({ error: 'JSON object required' }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
    await requireOrganization(client, user, body.organization_id);
    if (typeof body.mcNumber !== 'string') return Response.json({ error: 'mcNumber is required' }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
    let number: string;
    try { number = normalizeMcNumber(body.mcNumber); }
    catch { return Response.json({ error: 'Invalid MC number' }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS }); }
    return Response.json(await vet(number), { headers: PRIVATE_RESPONSE_HEADERS });
  } catch (error: unknown) { return organizationErrorResponse(error); }
}
