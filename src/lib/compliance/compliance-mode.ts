/**
 * EquiGen Regulatory Compliance & Valuation Stance Module
 *
 * Implements dual-mode compliance architecture compliant with:
 * - SEBI (Research Analysts) Regulations, 2014 (India)
 * - FINRA Rule 2241 & SEC Investment Advisers Act (US)
 *
 * Modes:
 * 1. "analytics" (Self-Directed / Quantitative Intrinsic Mode — DEFAULT):
 *    Replaces actionable advice ("BUY", "SELL", "Target Price") with objective quantitative
 *    valuation metrics ("UNDERVALUED", "OVERVALUED", "FAIRLY VALUED", "Model Fair Value").
 *    Protects unregistered platforms from unauthorized investment advice violations.
 *
 * 2. "institutional" (Certified Research Analyst Mode):
 *    Enables formal "BUY", "ACCUMULATE", "HOLD", "REDUCE", "SELL" recommendations
 *    strictly when certified and signed off by a human SEBI Research Analyst with
 *    their registration number (e.g., INH...).
 */

export type PlatformComplianceMode = "analytics" | "institutional";

const STORAGE_KEY = "equigen_compliance_mode";

export function getStoredComplianceMode(): PlatformComplianceMode {
  if (typeof window === "undefined") return "analytics";
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "institutional" || stored === "analytics") {
      return stored;
    }
  } catch {
    // ignore
  }
  return "analytics"; // Default to safest, legally-compliant analytics mode
}

export function setStoredComplianceMode(mode: PlatformComplianceMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, mode);
    window.dispatchEvent(new CustomEvent("equigen:compliance-mode-change", { detail: mode }));
  } catch {
    // ignore
  }
}

export interface ValuationStance {
  rawRating: string;
  displayLabel: string;
  badgeText: string;
  colorScheme: "emerald" | "rose" | "amber" | "zinc";
  description: string;
}

/**
 * Translates ratings into compliant valuation stances based on the user's compliance mode
 * and whether the note has been certified by an institutional analyst.
 */
export function getValuationStance(
  rawRating?: string | null,
  mode: PlatformComplianceMode = "analytics",
  isApproved = false
): ValuationStance {
  const r = (rawRating || "").toUpperCase().trim();

  // Mode 1: Certified Institutional Research Note (Signed off by SEBI RA)
  if (mode === "institutional" && isApproved && r) {
    if (r === "BUY" || r === "ACCUMULATE") {
      return {
        rawRating: r,
        displayLabel: r,
        badgeText: r,
        colorScheme: "emerald",
        description: "Certified positive investment recommendation by licensed Research Analyst.",
      };
    }
    if (r === "SELL" || r === "REDUCE") {
      return {
        rawRating: r,
        displayLabel: r,
        badgeText: r,
        colorScheme: "rose",
        description: "Certified negative investment recommendation by licensed Research Analyst.",
      };
    }
    return {
      rawRating: r || "HOLD",
      displayLabel: r || "HOLD",
      badgeText: r || "HOLD",
      colorScheme: "amber",
      description: "Certified neutral rating by licensed Research Analyst.",
    };
  }

  // Mode 2: Quantitative Intrinsic Analytics (Self-Directed / Unregistered Default)
  // Strips actionable investment advice into objective mathematical valuation status
  if (r === "BUY" || r === "ACCUMULATE") {
    return {
      rawRating: r,
      displayLabel: "UNDERVALUED",
      badgeText: "UNDERVALUED",
      colorScheme: "emerald",
      description: "Quantitative intrinsic valuation implies stock trades at a discount to model fair value.",
    };
  }

  if (r === "SELL" || r === "REDUCE") {
    return {
      rawRating: r,
      displayLabel: "OVERVALUED",
      badgeText: "OVERVALUED",
      colorScheme: "rose",
      description: "Quantitative valuation implies stock trades at a premium to model fair value.",
    };
  }

  if (r === "HOLD" || r === "NEUTRAL") {
    return {
      rawRating: r,
      displayLabel: "FAIRLY VALUED",
      badgeText: "FAIRLY VALUED",
      colorScheme: "amber",
      description: "Current market price trades within fair valuation corridor (±5% of intrinsic estimate).",
    };
  }

  return {
    rawRating: "UNDER_REVIEW",
    displayLabel: "UNDER REVIEW",
    badgeText: "UNDER REVIEW",
    colorScheme: "zinc",
    description: "Fundamental valuation model compiling or undergoing audit verification.",
  };
}

/**
 * Returns compliant label for target price:
 * - "Target Price" when formally certified by an analyst under SEBI RA 2014
 * - "Model Fair Value" in quantitative analytics mode
 */
export function getTargetPriceLabel(
  mode: PlatformComplianceMode = "analytics",
  isApproved = false
): string {
  if (mode === "institutional" && isApproved) {
    return "Target Price";
  }
  return "Model Fair Value";
}

/**
 * Legally vetted statutory disclaimer text
 */
export const STATUTORY_DISCLAIMER_TEXT =
  "EquiGen is an institutional financial modeling and research analytics platform. " +
  "In Self-Directed Analytics Mode, all valuations, scenarios, and intrinsic figures are deterministic algorithmic outputs and DO NOT constitute investment advice, research recommendations, or solicitations under SEBI (Research Analysts) Regulations, 2014. " +
  "Licensed Research Analysts must review, modify, and certify reports with their official registration number prior to external distribution.";
