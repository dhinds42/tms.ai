import { identifier } from './organizationContext.ts';
/** Generic HMAC-SHA256 only. Provider header/encoding contracts must be verified separately. */
export async function verifyWebhookBytes(payload: Uint8Array, signature: string, secret: string): Promise<boolean> {
  if (!(payload instanceof Uint8Array) || typeof signature!=='string' || !/^[a-fA-F0-9]{64}$/.test(signature) || typeof secret!=='string' || !secret.trim())return false;
  const bytes=new Uint8Array(signature.match(/.{2}/g)!.map(hex=>parseInt(hex,16)));
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  // Native HMAC verification avoids length-throw and hand-written timing comparisons.
  return crypto.subtle.verify('HMAC',key,bytes,new Uint8Array(payload));
}
export async function verifyWebhookSignature(payload:string,signature:string,secret:string):Promise<boolean>{
  if(typeof payload!=='string')return false;
  return verifyWebhookBytes(new TextEncoder().encode(payload),signature,secret);
}
export interface WebhookBinding { organizationId:string; provider:'macropoint'|'denim'; secret:string; signatureHeader:string }
export type WebhookVerification = {ok:true;organizationId:string;payload:Record<string,unknown>}|{ok:false;status:400|401|413|503;error:string};
export async function verifyBoundWebhook(req:Request,binding:WebhookBinding|null):Promise<WebhookVerification>{
  if(!binding||!identifier(binding.organizationId)||!['macropoint','denim'].includes(binding.provider)||typeof binding.secret!=='string'||!binding.secret.trim()||typeof binding.signatureHeader!=='string'||!/^[A-Za-z0-9-]{1,128}$/.test(binding.signatureHeader))return{ok:false,status:503,error:'Verified server-side provider binding is not configured'};
  if(req.method!=='POST')return{ok:false,status:400,error:'POST required'};
  const signature=req.headers.get(binding.signatureHeader);
  if(!signature||!/^[a-fA-F0-9]{64}$/.test(signature))return{ok:false,status:401,error:'Invalid webhook signature'};
  const reader=req.body?.getReader();if(!reader)return{ok:false,status:400,error:'Payload required'};
  const chunks:Uint8Array[]=[];let length=0;
  while(true){const{done,value}=await reader.read();if(done)break;length+=value.length;if(length>1048576){await reader.cancel();return{ok:false,status:413,error:'Payload too large'};}chunks.push(value);}
  const payload=new Uint8Array(length);let offset=0;for(const chunk of chunks){payload.set(chunk,offset);offset+=chunk.length;}
  if(!await verifyWebhookBytes(payload,signature,binding.secret))return{ok:false,status:401,error:'Invalid webhook signature'};
  let body:unknown;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(payload));}catch{return{ok:false,status:400,error:'Invalid JSON payload'};}
  if(typeof body!=='object'||body===null||Array.isArray(body))return{ok:false,status:400,error:'JSON object required'};
  const record=body as Record<string,unknown>;
  if(record.organization_id!==binding.organizationId)return{ok:false,status:401,error:'Webhook organization does not match the verified server binding'};
  return{ok:true,organizationId:binding.organizationId,payload:record};
}
