/** Clean-room implementation. The default provider is an explicit simulation. */
export type AuthorityStatus = 'ACTIVE' | 'INACTIVE' | 'REVOKED' | 'PENDING' | 'UNKNOWN';
export type SafetyRating = 'SATISFACTORY' | 'CONDITIONAL' | 'UNSATISFACTORY' | 'NOT_RATED' | 'UNKNOWN';
export interface FmcsaData {
  authorityStatus: AuthorityStatus;
  insuranceExpiryDate: string | null; // UTC calendar date YYYY-MM-DD
  safetyRating: SafetyRating;
  outOfServiceRate: number | null; // percentage points: 16 means 16%, not 0.16
}
export interface FmcsaProviderResult { data: unknown; source: 'simulation' | 'verified_provider' }
export type FmcsaProvider = (mcNumber: string) => Promise<FmcsaProviderResult>;
export interface CarrierVettingResult {
  riskScore: number;
  redFlags: string[];
  isApproved: boolean;
  rawFmcsaData: FmcsaData | null;
  verificationStatus: 'simulation' | 'verified' | 'unavailable';
}
function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
export function normalizeMcNumber(value: string): string {
  if (typeof value !== 'string') throw new TypeError('MC number must be a string');
  const number = value.trim().toUpperCase().replace(/^MC[-\s]?/, '');
  if (!/^\d{1,8}$/.test(number)) throw new TypeError('MC number must contain 1–8 digits, optionally prefixed MC');
  return number;
}
function dateDay(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}
export function scoreFmcsaData(data: unknown, source: FmcsaProviderResult['source'], now: Date = new Date()): CarrierVettingResult {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new TypeError('A valid assessment date is required');
  const raw = object(data);
  if (!raw) return { riskScore: 100, redFlags: ['FMCSA_DATA_UNAVAILABLE'], isApproved: false, rawFmcsaData: null, verificationStatus: 'unavailable' };
  const flags: string[] = [];
  let score = 0;
  const authorityValues: readonly unknown[] = ['ACTIVE', 'INACTIVE', 'REVOKED', 'PENDING', 'UNKNOWN'];
  const ratingValues: readonly unknown[] = ['SATISFACTORY', 'CONDITIONAL', 'UNSATISFACTORY', 'NOT_RATED', 'UNKNOWN'];
  const authority: AuthorityStatus = authorityValues.includes(raw.authorityStatus) ? raw.authorityStatus as AuthorityStatus : 'UNKNOWN';
  const rating: SafetyRating = ratingValues.includes(raw.safetyRating) ? raw.safetyRating as SafetyRating : 'UNKNOWN';
  if (authority !== 'ACTIVE') { score += 50; flags.push('AUTHORITY_NOT_ACTIVE'); }
  const expiryDay = dateDay(raw.insuranceExpiryDate);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let hardBlock = false;
  if (expiryDay === null) { hardBlock = true; flags.push('INSURANCE_DATE_UNVERIFIED'); }
  else if (expiryDay < today) { score += 30; hardBlock = true; flags.push('INSURANCE_EXPIRED'); }
  else if (expiryDay - today <= 30 * 86400000) { score += 30; flags.push('INSURANCE_EXPIRES_WITHIN_30_DAYS'); }
  if (rating === 'CONDITIONAL' || rating === 'UNSATISFACTORY') { score += 40; flags.push(`SAFETY_${rating}`); }
  if (rating === 'UNKNOWN') { hardBlock = true; flags.push('SAFETY_RATING_UNVERIFIED'); }
  if (rating === 'NOT_RATED') flags.push('SAFETY_NOT_RATED');
  const rate = typeof raw.outOfServiceRate === 'number' && Number.isFinite(raw.outOfServiceRate) && raw.outOfServiceRate >= 0 && raw.outOfServiceRate <= 100 ? raw.outOfServiceRate : null;
  if (rate === null) { hardBlock = true; flags.push('OUT_OF_SERVICE_RATE_UNVERIFIED'); }
  else if (rate > 15) { score += 20; flags.push('OUT_OF_SERVICE_RATE_ABOVE_15_PERCENT'); }
  if (source !== 'verified_provider') { hardBlock = true; flags.push('SIMULATED_DATA_NOT_VERIFIED'); }
  score = Math.min(100, Math.max(score, hardBlock ? 50 : 0));
  return {
    riskScore: score, redFlags: flags, isApproved: score < 50,
    rawFmcsaData: { authorityStatus: authority, insuranceExpiryDate: expiryDay === null ? null : raw.insuranceExpiryDate as string, safetyRating: rating, outOfServiceRate: rate },
    verificationStatus: source === 'verified_provider' ? 'verified' : 'simulation',
  };
}
export const simulatedFmcsaProvider: FmcsaProvider = async () => ({
  source: 'simulation',
  data: { authorityStatus: 'UNKNOWN', insuranceExpiryDate: null, safetyRating: 'UNKNOWN', outOfServiceRate: null },
});
export function createCarrierVetter(provider: FmcsaProvider, clock: () => Date = () => new Date()): (mcNumber: string) => Promise<CarrierVettingResult> {
  return async (mcNumber: string): Promise<CarrierVettingResult> => {
    const normalized = normalizeMcNumber(mcNumber);
    const response = await provider(normalized);
    return scoreFmcsaData(response.data, response.source, clock());
  };
}
export const vetCarrier: (mcNumber: string) => Promise<CarrierVettingResult> = createCarrierVetter(simulatedFmcsaProvider);
