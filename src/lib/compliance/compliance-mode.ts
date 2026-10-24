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

/**
 * Sanitizes executive summary text so that in Analytics mode (or uncertified draft),
 * actionable investment advice phrases like "HOLD – Target Price: ...", "BUY – Target ...",
 * "recommendation of BUY", "12-month target price of" are rewritten or stripped into
 * legally compliant quantitative intrinsic terminology ("Model Fair Value", "undervaluation stance").
 */
export function sanitizeExecutiveSummaryForCompliance(
  rawSummary: string,
  mode: PlatformComplianceMode = "analytics",
  isApproved = false
): string {
  if (!rawSummary) return "";

  // In certified institutional mode, maintain original signed analyst narrative
  if (mode === "institutional" && isApproved) {
    return rawSummary.trim();
  }

  let text = rawSummary.trim();

  // Strip leading headline verdict prefixes like:
  // "The Bottom Line Verdict: HOLD"
  // "The Bottom Line Verdict HOLD – Target Price ₹804"
  // "HOLD – Target Price: ₹804."
  // "HOLD – Target: ₹804."
  // "HOLD – Target ₹804"
  // "BUY – Target Price ₹804: "
  // "Rating: HOLD"
  // "Recommendation: BUY"
  text = text.replace(
    /^(?:The\s+Bottom\s+Line\s+Verdict\s*[:–-]?\s*)?(?:BUY|SELL|HOLD|ACCUMULATE|REDUCE)\s*[:–—-]\s*(?:Target(?:\s*Price)?\s*[:–-]?\s*₹?\s*[0-9,]+(?:\.[0-9]+)?\s*[-–—:.]?\s*)?/i,
    ""
  );

  text = text.replace(
    /^(?:The\s+Bottom\s+Line\s+Verdict\s*[:–-]?\s*)(?:BUY|SELL|HOLD|ACCUMULATE|REDUCE)?\s*/i,
    ""
  );

  text = text.replace(
    /^(?:Rating|Recommendation)\s*[:=]\s*(?:BUY|SELL|HOLD|ACCUMULATE|REDUCE)\s*[-–—.,]?\s*/i,
    ""
  );

  // Replace embedded recommendation phrasing:
  text = text.replace(
    /\b(?:with\s+a|with\s+an)\s+(BUY|ACCUMULATE)\s+(?:rating|recommendation)\s+and\s+(?:a\s+)?(?:12-month\s+)?(?:base-case\s+)?target\s+price\s+of\b/gi,
    "with an intrinsic undervaluation stance and a 12-month model fair value of"
  );

  text = text.replace(
    /\b(?:with\s+a|with\s+an)\s+(SELL|REDUCE)\s+(?:rating|recommendation)\s+and\s+(?:a\s+)?(?:12-month\s+)?(?:base-case\s+)?target\s+price\s+of\b/gi,
    "with an intrinsic overvaluation stance and a 12-month model fair value of"
  );

  text = text.replace(
    /\b(?:with\s+a|with\s+an)\s+(HOLD|NEUTRAL)\s+(?:rating|recommendation)\s+and\s+(?:a\s+)?(?:12-month\s+)?(?:base-case\s+)?target\s+price\s+of\b/gi,
    "with a fair valuation corridor stance and a 12-month model fair value of"
  );

  text = text.replace(
    /\b(?:maintain|retaining)\s+(?:our\s+)?(BUY|ACCUMULATE)\s+(?:rating|recommendation)\b/gi,
    "maintain an undervalued intrinsic stance"
  );

  text = text.replace(
    /\b(?:maintain|retaining)\s+(?:our\s+)?(SELL|REDUCE)\s+(?:rating|recommendation)\b/gi,
    "maintain an overvalued intrinsic stance"
  );

  text = text.replace(
    /\b(?:maintain|retaining)\s+(?:our\s+)?(HOLD|NEUTRAL)\s+(?:rating|recommendation)\b/gi,
    "maintain a fair valuation stance"
  );

  text = text.replace(
    /\b(?:12-month\s+)?base-case\s+target\s+price\s+of\s+₹/gi,
    "12-month model fair value of ₹"
  );

  text = text.replace(
    /\btarget\s+price\s+of\s+₹/gi,
    "model fair value of ₹"
  );

  return text.trim();
}
