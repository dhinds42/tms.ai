/** Empty, null and boolean inputs must never silently become zero pay. */
export function nonNegativeNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' && typeof value !== 'string') throw new Error(`${field} must be numeric`);
  if (typeof value === 'string' && !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim())) throw new Error(`${field} must be numeric`);
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0) throw new Error(`${field} must be finite and nonnegative`);
  return result;
}
export function safeCents(value: number, field = 'Amount'): number {
  if (!Number.isSafeInteger(value)) throw new Error(`${field} must be a safe integer in cents`);
  return value;
}
