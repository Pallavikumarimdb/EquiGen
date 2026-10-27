/**
 * Strict Basis Guard for Indian Equities (AC-5, AC-17)
 * Strictly enforces that consolidated and standalone figures are never mixed.
 */

import { ReportingBasis, ExtractedFinancialField } from "./types.js";

export class BasisGuardViolationError extends Error {
  constructor(message: string) {
    super(`[BasisGuardViolation] ${message}`);
    this.name = "BasisGuardViolationError";
  }
}

export class BasisGuard {
  /**
   * Asserts that two datasets share the exact same reporting basis.
   * Throws BasisGuardViolationError if bases do not match.
   */
  public static assertCompatible(
    targetBasis: ReportingBasis,
    sourceBasis: ReportingBasis,
    context = "Financial Operation"
  ): void {
    if (targetBasis !== sourceBasis) {
      throw new BasisGuardViolationError(
        `${context}: Attempted to combine or reconcile incompatible reporting bases: ` +
        `Target is '${targetBasis}' while Source is '${sourceBasis}'. Mixing bases is strictly prohibited.`
      );
    }
  }

  /**
   * Validates that an entire collection of extracted fields has zero mixed bases.
   */
  public static ensureHomogeneous(
    fields: ExtractedFinancialField[],
    expectedBasis: ReportingBasis
  ): void {
    for (const field of fields) {
      if (field.basis !== expectedBasis) {
        throw new BasisGuardViolationError(
          `Field '${field.key}' has basis '${field.basis}', which mismatches expected model basis '${expectedBasis}'.`
        );
      }
    }
  }

  /**
   * Detects reporting basis from filing header or document text
   */
  public static detectBasisFromText(text: string): {
    detected: ReportingBasis | null;
    ambiguous: boolean;
    reason?: string;
  } {
    const lower = text.toLowerCase();
    const hasConsolidated = lower.includes("consolidated");
    const hasStandalone = lower.includes("standalone") || lower.includes("unconsolidated");

    if (hasConsolidated && !hasStandalone) {
      return { detected: "consolidated", ambiguous: false };
    }
    if (hasStandalone && !hasConsolidated) {
      return { detected: "standalone", ambiguous: false };
    }
    if (hasConsolidated && hasStandalone) {
      // Both appear: requires section-specific qualifier
      return {
        detected: null,
        ambiguous: true,
        reason: "Document contains both consolidated and standalone statements; section qualifier required.",
      };
    }
    return {
      detected: null,
      ambiguous: true,
      reason: "Neither 'consolidated' nor 'standalone' was explicitly identified in filing text.",
    };
  }
}
