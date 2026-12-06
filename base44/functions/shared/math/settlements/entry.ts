/**
 * Settlement Calculations
 * For driver and owner-operator pay
 *
 * Money primitives come from the shared module at base44/shared/math/money.ts —
 * relative imports cannot leave a function's own folder on this runtime.
 */

import * as Money from '../../../../shared/math/money.ts';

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

  if (settlement.grossPay < 0) {
    errors.push('Gross pay cannot be negative');
  }

  if (settlement.netPay < 0) {
    if (!options?.allowNegativeNet) {
      errors.push(
        `Negative net pay: $${Money.formatAmount(settlement.netPay)}. ` +
        `Deductions exceed gross pay.`
      );
    } else if (options.maxNegativeNet && settlement.netPay < options.maxNegativeNet) {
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