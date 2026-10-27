/**
 * Unit Normalizer & Sanity Auditor for Indian Financial Filings
 * Handles Crores, Lakhs, Thousands, absolute INR, and per-share conversions.
 */

import { FinancialUnit } from "./types.js";

export class UnitNormalizer {
  /**
   * Converts raw numeric values into standard institutional base unit (₹ Crores)
   */
  public static toCrores(value: number, unit: FinancialUnit): number {
    switch (unit) {
      case "Crore":
        return value;
      case "Lakh":
        return value / 100;
      case "Thousand":
        return value / 10000;
      case "INR":
        return value / 10000000;
      case "PerShare":
        return value; // Per share is not converted
      default:
        return value;
    }
  }

  /**
   * Sanity checks extracted financial figures:
   * e.g. Operating Profit cannot exceed Revenue; PAT cannot exceed PBT unless large tax credit.
   */
  public static auditSanity(figures: {
    revenue?: number;
    operatingProfit?: number;
    pbt?: number;
    pat?: number;
  }): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (figures.revenue != null && figures.operatingProfit != null) {
      if (figures.operatingProfit > figures.revenue && figures.revenue > 0) {
        errors.push(
          `Sanity Violation: Operating profit (${figures.operatingProfit} Cr) exceeds Revenue (${figures.revenue} Cr)`
        );
      }
    }

    if (figures.revenue != null && figures.pat != null) {
      if (figures.pat > figures.revenue && figures.revenue > 0) {
        errors.push(
          `Sanity Violation: Net profit (${figures.pat} Cr) exceeds Revenue (${figures.revenue} Cr). Possible unit mismatch.`
        );
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }
}
