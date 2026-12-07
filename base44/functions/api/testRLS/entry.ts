import { createClientFromRequest, createClient } from 'npm:@base44/sdk@0.8.64';
import { secrets } from 'base44:runtime';
import { handleTestRls, type RlsProbeClient } from '../../../shared/security/rlsVerification.ts';
import { organizationErrorResponse } from '../../../shared/security/organizationContext.ts';
export default async function(req:Request):Promise<Response>{
  try {
    const actor=createClientFromRequest(req);
    // Platform-provided app binding; never accept an arbitrary app/server URL from the caller.
    const appId=secrets.get('BASE44_APP_ID');if(!appId)throw new Error('App binding unavailable');
    const anonymous=createClient({appId});
    const probeFactory=(token:string):RlsProbeClient=>{const sdk=createClient({appId,token});return{auth:sdk.auth,entities:{Membership:sdk.entities.Membership,Organization:sdk.entities.Organization,Load:sdk.entities.Load,Document:sdk.entities.Document}};};
    return await handleTestRls(req,{auth:actor.auth,entities:{Membership:actor.entities.Membership,Organization:actor.entities.Organization}},probeFactory,{
      getLoad:id=>anonymous.entities.Load.get(id),
      async lookup(token){const result=await anonymous.functions.fetch('getPublicTracking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({trackingToken:token})});return{status:result.status,body:await result.json() as unknown};},
    });
  }catch(error:unknown){return organizationErrorResponse(error);}
}
