/**
 * Fuel Surcharge (FSC) Calculations
 */

import * as Money from '../../../../shared/math/money.ts';
import { nonNegativeNumber, safeCents } from '../../../../shared/math/numeric.ts';

export interface FSCBracket {
  minPrice: number;
  maxPrice: number;
  centsPerMile: number;
}

export interface FSCIndex {
  effectiveDate: Date;
  doePrice: number;
  applicableWeekStart?: Date;
}

/**
 * Calculate FSC from DOE price and bracket table
 */
export function calcFSC(
  miles: number,
  doePrice: number,
  fscSchedule: FSCBracket[],
  outOfRange: 'zero' | 'clamp' = 'zero'
): Money.Cents {
  const distance = nonNegativeNumber(miles, 'Miles');
  const price = nonNegativeNumber(doePrice, 'DOE price');
  if (!Array.isArray(fscSchedule) || !fscSchedule.length) throw new Error('FSC schedule is required');
  if (!['zero', 'clamp'].includes(outOfRange)) throw new Error('Invalid out-of-range policy');
  const schedule = [...fscSchedule].sort((a, b) => a.minPrice - b.minPrice);
  schedule.forEach((b, i) => {
    nonNegativeNumber(b.minPrice, 'Minimum fuel price');
    if (typeof b.minPrice !== 'number' || typeof b.maxPrice !== 'number' || typeof b.centsPerMile !== 'number') throw new Error('FSC brackets require numeric fields');
    if (!(Number.isFinite(b.maxPrice) || b.maxPrice === Infinity) || b.maxPrice <= b.minPrice) throw new Error('Invalid FSC bracket');
    nonNegativeNumber(b.centsPerMile, 'FSC rate');
    if (i && schedule[i - 1].maxPrice > b.minPrice) throw new Error('Overlapping FSC brackets');
  });
  let bracket = schedule.find(b => price >= b.minPrice && price < b.maxPrice);
  if (!bracket && outOfRange === 'clamp') {
    if (price < schedule[0].minPrice) bracket = schedule[0];
    else if (price >= schedule[schedule.length - 1].maxPrice) bracket = schedule[schedule.length - 1];
    else throw new Error('DOE price falls in an FSC schedule gap');
  }
  if (!bracket) return 0;
  // Miles × cents/mile already gives cents. Do not round to whole dollars.
  return safeCents(Math.round(distance * bracket.centsPerMile), 'FSC');
}

/**
 * Calculate FSC from custom index
 */
export function calcFSCFromIndex(
  miles: number,
  baseIndex: number,
  currentIndex: number,
  baseFSC: Money.Cents
): Money.Cents {
  if (baseIndex === 0) return baseFSC;
  
  const indexRatio = currentIndex / baseIndex;
  return Money.multiply(baseFSC, indexRatio);
}

/**
 * Get effective FSC based on effective dates
 * Finds the FSC index applicable for a given date
 */
export function getEffectiveFSC(
  loadDate: Date,
  fscIndices: FSCIndex[]
): FSCIndex | null {
  // Sort by effective date descending
  const sorted = fscIndices
    .filter(idx => idx.effectiveDate <= loadDate)
    .sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime());
  
  return sorted[0] || null;
}

/**
 * Calculate FSC for multi-leg loads
 */
export function calcMultiLegFSC(
  legs: Array<{ miles: number; doePrice: number }>,
  fscSchedule: FSCBracket[]
): Money.Cents {
  return Money.sum(
    legs.map(leg => calcFSC(leg.miles, leg.doePrice, fscSchedule))
  );
}
