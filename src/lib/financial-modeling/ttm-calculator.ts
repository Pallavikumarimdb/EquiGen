/**
 * Trailing Twelve Months (TTM) & EBITDA Calculator
 *
 * Implements strict institutional accounting rules for TTM derivations:
 * 1. TTM for any line item equals the sum of the last four quarters of the SAME line item on the SAME basis.
 * 2. Revenue from Operations / Net Sales strictly excludes Other Income.
 * 3. Operating EBITDA equals Operating Profit before depreciation and finance costs, excluding other income.
 * 4. Refuses to combine quarters with mixed bases (Consolidated vs Standalone).
 */

import { StatementBasis } from "@/types";

export interface QuarterData {
  period: string;
  sales: number | null;
  operatingProfit: number | null;
  otherIncome?: number | null;
  pat?: number | null;
  basis: StatementBasis;
}

export interface TtmResult {
  value: number | null;
  quartersCount: number;
  basis?: StatementBasis;
  isComplete: boolean;
  error?: string;
  quartersUsed?: string[];
}

export interface TtmEbitdaResult {
  ebitda: number | null;
  basis?: StatementBasis;
  isComplete: boolean;
  error?: string;
}

/**
 * Calculates TTM for a specific line item across the last 4 quarters.
 */
export function calculateTtmFromQuarters(
  quarters: QuarterData[],
  metricKey: "sales" | "operatingProfit" | "pat" = "sales"
): TtmResult {
  if (!quarters || quarters.length < 4) {
    return {
      value: null,
      quartersCount: quarters ? quarters.length : 0,
      isComplete: false,
      error: `Requires exactly 4 quarters of historical data to compute TTM (received ${quarters ? quarters.length : 0}).`,
    };
  }

  // Take the most recent 4 quarters
  const trailing4 = quarters.slice(-4);

  // Check basis consistency
  const bases = new Set(trailing4.map((q) => q.basis));
  if (bases.size > 1) {
    return {
      value: null,
      quartersCount: 4,
      isComplete: false,
      error: "Mixed reporting bases detected across trailing 4 quarters. Cannot combine standalone and consolidated quarters.",
    };
  }

  const basis = trailing4[0].basis;
  let sum = 0;
  const quartersUsed: string[] = [];

  for (const q of trailing4) {
    const val = q[metricKey];
    if (val === null || typeof val !== "number" || isNaN(val)) {
      return {
        value: null,
        quartersCount: 4,
        basis,
        isComplete: false,
        error: `Quarter ${q.period} has missing ${metricKey} figure.`,
      };
    }
    sum += val;
    quartersUsed.push(q.period);
  }

  return {
    value: Math.round(sum),
    quartersCount: 4,
    basis,
    isComplete: true,
    quartersUsed,
  };
}

/**
 * Calculates TTM EBITDA explicitly as Operating Profit before depreciation, excluding other income.
 */
export function calculateTtmEbitdaFromQuarters(quarters: QuarterData[]): TtmEbitdaResult {
  const result = calculateTtmFromQuarters(quarters, "operatingProfit");
  if (!result.isComplete || result.value === null) {
    return {
      ebitda: null,
      isComplete: false,
      error: result.error,
    };
  }

  return {
    ebitda: result.value,
    basis: result.basis,
    isComplete: true,
  };
}
