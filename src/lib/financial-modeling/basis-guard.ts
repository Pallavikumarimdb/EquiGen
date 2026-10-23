/**
 * Basis Guard & Consistency Enforcement
 *
 * Enforces strict separation between Consolidated and Standalone financial figures.
 * Under institutional equity research standards, mixing standalone and consolidated figures
 * produces distorted ratios (e.g. standalone PAT / consolidated equity = 4.8% ROE instead of 8.9%).
 *
 * Fail-Closed Rule:
 * Any calculation attempting to combine figures with mismatched reporting bases must refuse
 * to evaluate and produce `not_assessed` with a clear audit reason.
 */

import { StatementBasis, FiveYearSummaryData } from "@/types";

export type { StatementBasis };

export interface BasisTaggedMetric {
  name: string;
  value: number | null;
  basis: StatementBasis;
  period?: string;
  unit?: string;
}

export interface RatioResult {
  status: "assessed" | "not_assessed";
  value: number | null;
  basis?: StatementBasis;
  reason?: string;
}

/**
 * Calculates a financial ratio from two basis-tagged metrics.
 * Refuses to compute if bases do not match.
 */
export function calculateRatioWithBasisGuard(
  numerator: BasisTaggedMetric,
  denominator: BasisTaggedMetric,
  ratioName = "Ratio"
): RatioResult {
  if (numerator.value === null || typeof numerator.value !== "number" || isNaN(numerator.value)) {
    return {
      status: "not_assessed",
      value: null,
      reason: `${ratioName} not assessed: Numerator (${numerator.name}) is missing or unavailable.`,
    };
  }

  if (denominator.value === null || typeof denominator.value !== "number" || isNaN(denominator.value) || denominator.value === 0) {
    return {
      status: "not_assessed",
      value: null,
      reason: `${ratioName} not assessed: Denominator (${denominator.name}) is zero or unavailable.`,
    };
  }

  // Strict basis mismatch check
  if (numerator.basis !== denominator.basis) {
    return {
      status: "not_assessed",
      value: null,
      reason: `Basis mismatch: ${numerator.name} basis (${numerator.basis}) does not match ${denominator.name} basis (${denominator.basis}). Ratios cannot combine mixed bases.`,
    };
  }

  return {
    status: "assessed",
    value: numerator.value / denominator.value,
    basis: numerator.basis,
  };
}

/**
 * Validates that a 5-year historical or projection summary table does not mix
 * standalone and consolidated figures.
 */
export function validateFiveYearTableBasis(table: FiveYearSummaryData[]): {
  isValid: boolean;
  basis?: StatementBasis;
  error?: string;
} {
  if (!table || table.length === 0) {
    return { isValid: true, basis: undefined };
  }

  const bases = new Set<StatementBasis>();
  for (const row of table) {
    if (row.basis) {
      bases.add(row.basis);
    }
  }

  if (bases.has("consolidated") && bases.has("standalone")) {
    return {
      isValid: false,
      error: "Mixed reporting bases detected across 5-year table: contains both consolidated and standalone periods.",
    };
  }

  const resolvedBasis = bases.size === 1 ? Array.from(bases)[0] : "consolidated";
  return {
    isValid: true,
    basis: resolvedBasis,
  };
}

/**
 * Helper to render basis badge text next to any statement or metric in the UI.
 */
export function getBasisBadgeText(basis?: StatementBasis | null): string | null {
  if (!basis) return null;
  return basis === "consolidated" ? "Consolidated" : "Standalone";
}
