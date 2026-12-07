/** Compatibility entry at the requested path; shared implementation stays server-only. */
export { COST_PER_1K_TOKENS, calculateAICostCents, createAIUsageLogger } from '../../../shared/ai/costTracking.ts';
export type { TokenPricing, AILogInput, AILogRecord, AIUsageClient, LogAIUsage } from '../../../shared/ai/costTracking.ts';
