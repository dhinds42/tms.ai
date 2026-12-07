import { authenticateOrganizationUser, requireOrganization, type OrganizationClient, type OrganizationContext, recordOf } from '../security/organizationContext.ts';
export interface TokenPricing { readonly input: number; readonly output: number }
/** Illustrative USD / 1,000 tokens, per the brief. Not a current provider quote. */
export const COST_PER_1K_TOKENS: Readonly<Record<string, TokenPricing>> = Object.freeze({
  'gpt-4o': Object.freeze({ input: 0.005, output: 0.015 }),
});
export interface AILogInput {
  organization_id: string; feature: string; model: string;
  input_tokens: number; output_tokens: number; cost_cents: number; timestamp: string;
}
export interface AILogRecord extends AILogInput { id: string }
export interface AIUsageClient extends OrganizationClient {
  asServiceRole: { entities: { AILog: { create(data: AILogInput): Promise<unknown> } } };
}
export type LogAIUsage = (orgId: string, feature: string, model: string, inTokens: number, outTokens: number) => Promise<AILogRecord>;
function tokenCount(value: number): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new TypeError('Token counts must be nonnegative safe integers');
}
function label(value: string, field: string): void {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 ._:/-]{0,119}$/.test(value)) throw new TypeError(`${field} must be a nonblank label of at most 120 characters`);
}
export function calculateAICostCents(model: string, inTokens: number, outTokens: number): number {
  tokenCount(inTokens); tokenCount(outTokens);
  if (typeof model !== 'string' || !Object.prototype.hasOwnProperty.call(COST_PER_1K_TOKENS, model)) throw new TypeError('Model pricing is not configured');
  const pricing = COST_PER_1K_TOKENS[model];
  const microDollars = BigInt(inTokens) * BigInt(Math.round(pricing.input * 1_000_000)) + BigInt(outTokens) * BigInt(Math.round(pricing.output * 1_000_000));
  // USD per 1K -> cents: divide microdollar numerator by 10,000,000. Half-up once.
  const cents = (microDollars + 5_000_000n) / 10_000_000n;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('AI cost exceeds safe integer precision');
  return Number(cents);
}
/** Create only inside a trusted backend request, after the actual model reports its usage.
 * No browser logging endpoint: browser-supplied tokens are not trustworthy accounting.
 */
export async function createAIUsageLogger(client: AIUsageClient, organizationId: string, clock: () => Date = () => new Date()): Promise<LogAIUsage> {
  const user = await authenticateOrganizationUser(client);
  const context: OrganizationContext = await requireOrganization(client, user, organizationId);
  return async function logAIUsage(orgId: string, feature: string, model: string, inTokens: number, outTokens: number): Promise<AILogRecord> {
    if (orgId !== context.organizationId) throw new TypeError('AI usage organization does not match authenticated context');
    label(feature, 'feature'); label(model, 'model');
    const cost = calculateAICostCents(model, inTokens, outTokens);
    const time = clock();
    if (!(time instanceof Date) || !Number.isFinite(time.getTime())) throw new TypeError('Valid usage timestamp required');
    // Revalidate membership at the write boundary, including after a long-running model call.
    const current = await authenticateOrganizationUser(client);
    if (current.id !== context.userId) throw new TypeError('Authenticated user changed');
    await requireOrganization(client, current, orgId);
    const input: AILogInput = { organization_id: orgId, feature, model, input_tokens: inTokens, output_tokens: outTokens, cost_cents: cost, timestamp: time.toISOString() };
    // Narrow server-only append after auth and membership checks; no tenant records are modified.
    const created = recordOf(await client.asServiceRole.entities.AILog.create(input));
    if (!created || typeof created.id !== 'string' || !created.id) throw new Error('AI usage write was not acknowledged; inspect logs before retrying');
    return { ...input, id: created.id };
  };
}
