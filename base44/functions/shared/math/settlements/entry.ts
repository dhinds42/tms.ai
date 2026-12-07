/**
 * Settlement Calculations
 * For driver and owner-operator pay
 *
 * Money primitives come from the shared module at base44/shared/math/money.ts —
 * relative imports cannot leave a function's own folder on this runtime.
 */

import * as Money from '../../../../shared/math/money.ts';
import { safeCents } from '../../../../shared/math/numeric.ts';

export interface SettlementInput {
  loadPays: Money.Cents[];
  advances?: Money.Cents[];
  fuelAdvances?: Money.Cents[];
  deductions?: {
    type: string;
    amount: Money.Cents;
  }[];
}

export interface Settlement {
  grossPay: Money.Cents;
  totalAdvances: Money.Cents;
  totalDeductions: Money.Cents;
  netPay: Money.Cents;
  breakdown: {
    loadCount: number;
    deductionCount: number;
    advanceCount: number;
  };
}

export function calculateSettlement(input: SettlementInput): Settlement {
  for (const amounts of [input.loadPays, input.advances, input.fuelAdvances, input.deductions?.map(d => d.amount)]) {
    if (amounts !== undefined && !Array.isArray(amounts)) throw new Error('Settlement amounts must be arrays');
    amounts?.forEach(value => {
      safeCents(value);
      if (value < 0) throw new Error('Settlement inputs must be nonnegative cents');
    });
  }
  const grossPay = Money.sum(input.loadPays || []);

  const advances = input.advances || [];
  const fuelAdvances = input.fuelAdvances || [];
  const totalAdvances = Money.add(
    Money.sum(advances),
    Money.sum(fuelAdvances)
  );

  const deductions = input.deductions || [];
  const totalDeductions = Money.sum(
    deductions.map(d => d.amount)
  );

  const netPay = Money.subtract(
    grossPay,
    Money.add(totalAdvances, totalDeductions)
  );
  [grossPay, totalAdvances, totalDeductions, netPay].forEach(value => safeCents(value));

  return {
    grossPay,
    totalAdvances,
    totalDeductions,
    netPay,
    breakdown: {
      loadCount: input.loadPays?.length || 0,
      deductionCount: deductions.length,
      advanceCount: advances.length + fuelAdvances.length
    }
  };
}

export function validateSettlement(
  settlement: Settlement,
  options?: {
    allowNegativeNet?: boolean;
    maxNegativeNet?: Money.Cents;
  }
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  for (const value of [settlement.grossPay, settlement.totalAdvances, settlement.totalDeductions, settlement.netPay]) {
    if (!Number.isSafeInteger(value)) errors.push('Settlement amounts must be safe integer cents');
  }
  if (options?.maxNegativeNet !== undefined && (!Number.isSafeInteger(options.maxNegativeNet) || options.maxNegativeNet > 0)) errors.push('Maximum negative net must be nonpositive integer cents');

  if (settlement.grossPay < 0) {
    errors.push('Gross pay cannot be negative');
  }

  if (settlement.netPay < 0) {
    if (!options?.allowNegativeNet) {
      errors.push(
        `Negative net pay: $${Money.formatAmount(settlement.netPay)}. ` +
        `Deductions exceed gross pay.`
      );
    } else if (options.maxNegativeNet !== undefined && settlement.netPay < options.maxNegativeNet) {
      errors.push(
        `Net pay $${Money.formatAmount(settlement.netPay)} exceeds maximum ` +
        `negative threshold $${Money.formatAmount(options.maxNegativeNet)}`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

// Note: calculatePercentagePay and calculatePerMilePay have been removed.
// Use calcDriverPayPercent and calcDriverPayCPM from '../driverPay/entry' instead.
