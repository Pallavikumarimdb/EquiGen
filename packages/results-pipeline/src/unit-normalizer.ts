/**
 * Unit Normalizer & Sanity Auditor for Indian Financial Filings
 * Handles Crores, Lakhs, Thousands, absolute INR, and per-share conversions.
 */

import { FinancialUnit } from "./types";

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

  /**
   * Detects probable Lakhs vs. Crores unit mismatches when compared against
   * a known baseline or prior quarter reference figure.
   */
  public static detectUnitMagnitudeMismatch(
    extractedValue: number,
    baselineValue: number
  ): { hasMismatch: boolean; suggestedCorrection?: FinancialUnit; reason?: string } {
    if (baselineValue <= 0 || extractedValue <= 0) {
      return { hasMismatch: false };
    }

    const ratio = extractedValue / baselineValue;

    // Extracted is ~100x baseline (e.g. 5,000,000 Lakhs read as Crores)
    if (ratio >= 70 && ratio <= 130) {
      return {
        hasMismatch: true,
        suggestedCorrection: "Lakh",
        reason: `Extracted figure (${extractedValue}) is ~${Math.round(ratio)}x baseline (${baselineValue}). Filing table likely reported in ₹ Lakhs, not ₹ Crores.`,
      };
    }

    // Extracted is ~0.01x baseline
    if (ratio >= 0.007 && ratio <= 0.014) {
      return {
        hasMismatch: true,
        suggestedCorrection: "Crore",
        reason: `Extracted figure (${extractedValue}) is ~${ratio.toFixed(4)}x baseline (${baselineValue}). Filing table likely reported in ₹ Crores, not ₹ Lakhs.`,
      };
    }

    return { hasMismatch: false };
  }
}
