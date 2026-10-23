/**
 * Quarterly Results Structured Extractor & Math Auditor — planv1.md (W3-1, W3-2)
 *
 * Extracts structured financial metrics from Regulation 33 exchange filings:
 * - Standalone vs. Consolidated detection
 * - Unit detection (Lakhs vs. Crores vs. Millions) with automatic conversion
 * - Revenue, EBITDA / Operating Profit, PBT, PAT, EPS, and BFSI asset metrics
 * - Deterministic Math Auditor checking internal arithmetic and consistency
 */

export interface QuarterlyExtractionInput {
  text: string;
  tables?: string[][][];
  ticker?: string;
  companyName?: string;
}

export interface ExtractedQuarterlyResults {
  ticker?: string;
  companyName?: string;
  reportingStandard: "IndAS Consolidated" | "IndAS Standalone" | "Unknown";
  rawUnit: "crores" | "lakhs" | "millions" | "unknown";
  unitConversionMultiplier: number; // Multiplier applied to get Crores (e.g. 0.01 for lakhs)
  revenueCr: number | null;
  otherIncomeCr?: number | null;
  ebitdaCr: number | null;
  operatingProfitCr: number | null; // For BFSI / Banks
  netInterestIncomeCr: number | null; // For BFSI
  pbtCr: number | null;
  patCr: number | null;
  eps: number | null;
  gnpaPercent: number | null; // BFSI
  nnpaPercent: number | null; // BFSI
  confidence: number; // 0..1
  mathAudit: {
    isConsistent: boolean;
    errors: string[];
    warnings: string[];
  };
  provenance: Array<{
    field: string;
    rawValue: string | number;
    normalizedValueCr: number | null;
    snippet: string;
  }>;
}

/**
 * Extracts structured quarterly financial figures from filing text and tables.
 */
export function extractQuarterlyResults(input: QuarterlyExtractionInput): ExtractedQuarterlyResults {
  const text = input.text || "";
  const lowerText = text.toLowerCase();

  // 1. Detect Reporting Standard (Consolidated vs Standalone)
  let reportingStandard: "IndAS Consolidated" | "IndAS Standalone" | "Unknown" = "Unknown";
  if (
    lowerText.includes("consolidated financial results") ||
    lowerText.includes("statement of consolidated") ||
    lowerText.includes("consolidated segment")
  ) {
    reportingStandard = "IndAS Consolidated";
  } else if (
    lowerText.includes("standalone financial results") ||
    lowerText.includes("statement of standalone")
  ) {
    reportingStandard = "IndAS Standalone";
  }

  // 2. Detect Unit of Measurement
  let rawUnit: "crores" | "lakhs" | "millions" | "unknown" = "unknown";
  let unitConversionMultiplier = 1.0;

  if (/(₹|rs\.?|in)\s*(in\s+)?(crores?|cr\.?)/i.test(text)) {
    rawUnit = "crores";
    unitConversionMultiplier = 1.0;
  } else if (/(₹|rs\.?|in)\s*(in\s+)?(lakhs?|lacs?)/i.test(text)) {
    rawUnit = "lakhs";
    unitConversionMultiplier = 0.01; // 1 Lakh = 0.01 Crore
  } else if (/(₹|rs\.?|in)\s*(in\s+)?(millions?|mn\.?)/i.test(text)) {
    rawUnit = "millions";
    unitConversionMultiplier = 0.1; // 1 Million = 0.10 Crore
  }

  // If still unknown, check first 500 characters
  if (rawUnit === "unknown") {
    const headerSnippet = text.slice(0, 1000).toLowerCase();
    if (headerSnippet.includes("crore") || headerSnippet.includes("cr")) {
      rawUnit = "crores";
      unitConversionMultiplier = 1.0;
    } else if (headerSnippet.includes("lakh") || headerSnippet.includes("lac")) {
      rawUnit = "lakhs";
      unitConversionMultiplier = 0.01;
    }
  }

  // 3. Extract Figures via Regex and Context Sniffers
  const provenance: ExtractedQuarterlyResults["provenance"] = [];

  // Helper to extract numeric value from nearby regex pattern
  function extractMetric(patterns: RegExp[], fieldName: string, isEpsOrPct = false): number | null {
    for (const pat of patterns) {
      const match = text.match(pat);
      if (match && match[1]) {
        const rawNumStr = match[1].replace(/,/g, "").trim();
        const parsed = parseFloat(rawNumStr);
        if (!isNaN(parsed) && isFinite(parsed)) {
          const normalized = isEpsOrPct ? parsed : Math.round(parsed * unitConversionMultiplier * 100) / 100;
          provenance.push({
            field: fieldName,
            rawValue: match[1],
            normalizedValueCr: normalized,
            snippet: match[0].trim(),
          });
          return normalized;
        }
      }
    }
    return null;
  }

  // 3a. Revenue / Sales from Operations (strictly excluding other income)
  let revenueCr = extractMetric([
    /(?:revenue\s+from\s+operations|income\s+from\s+operations|net\s+sales|turnover)[^\d\n\r]*?([\d,]+\.?\d*)/i,
    /(?:net\s+revenue)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "revenueCr");

  // Fallback for banks / financials where top-line is reported as Total Income
  if (revenueCr === null) {
    revenueCr = extractMetric([
      /(?:total\s+income|total\s+revenue)[^\d\n\r]*?([\d,]+\.?\d*)/i,
    ], "revenueCr");
  }

  // 3a-ii. Other Income (tracked separately, never added to core revenue or operating EBITDA)
  const otherIncomeCr = extractMetric([
    /(?:other\s+income|non[- ]operating\s+income)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "otherIncomeCr");

  // 3b. Operating Profit / EBITDA / PPOP
  const ebitdaCr = extractMetric([
    /(?:ebitda|operating\s+profit|profit\s+before\s+interest[,\s]+depreciation\s+and\s+tax)[^\d\n\r]*?([\d,]+\.?\d*)/i,
    /(?:operating\s+ebitda)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "ebitdaCr");

  const operatingProfitCr = extractMetric([
    /(?:operating\s+profit\s+before\s+provisions|operating\s+profit|ppop)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "operatingProfitCr");

  // 3c. Net Interest Income (for Banking / BFSI)
  const netInterestIncomeCr = extractMetric([
    /(?:net\s+interest\s+income|nii)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "netInterestIncomeCr");

  // 3d. Profit Before Tax (PBT)
  const pbtCr = extractMetric([
    /(?:profit\s+before\s+exceptional\s+items\s+and\s+tax|profit\s+before\s+tax|pbt)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "pbtCr");

  // 3e. Profit After Tax (PAT / Net Profit)
  const patCr = extractMetric([
    /(?:net\s+profit\s+for\s+the\s+period|profit\s+after\s+tax|pat|profit\s+attributable\s+to\s+owners)[^\d\n\r]*?([\d,]+\.?\d*)/i,
    /(?:net\s+profit|profit\s+for\s+the\s+period)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "patCr");

  // 3f. Diluted / Basic EPS (Always in ₹/share, not scaled by Lakhs multiplier)
  const eps = extractMetric([
    /(?:diluted\s+earnings\s+per\s+share|diluted\s+eps|eps\s+\(diluted\))[^\d\n\r]*?([\d,]+\.?\d*)/i,
    /(?:basic\s+and\s+diluted\s+eps|basic\s+eps|earnings\s+per\s+share)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "eps", true);

  // 3g. BFSI Asset Quality
  const gnpaPercent = extractMetric([
    /(?:gross\s+npa\s+(?:ratio|percentage|\%)?|gnpa\s*[\(%]?)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "gnpaPercent", true);

  const nnpaPercent = extractMetric([
    /(?:net\s+npa\s+(?:ratio|percentage|\%)?|nnpa\s*[\(%]?)[^\d\n\r]*?([\d,]+\.?\d*)/i,
  ], "nnpaPercent", true);

  // 4. Run Deterministic Math Audit (W3-2)
  const mathErrors: string[] = [];
  const mathWarnings: string[] = [];

  if (rawUnit === "unknown") {
    mathWarnings.push("Reporting unit (Crores/Lakhs) could not be unambiguously detected. Assumed Crores.");
  }

  if (revenueCr !== null && patCr !== null) {
    if (patCr > revenueCr) {
      mathErrors.push(`Unit Mismatch or Extraction Error: PAT (₹${patCr} Cr) exceeds Total Revenue (₹${revenueCr} Cr).`);
    }
  }

  if (ebitdaCr !== null && revenueCr !== null) {
    if (ebitdaCr > revenueCr) {
      mathErrors.push(`Arithmetic Inversion: EBITDA (₹${ebitdaCr} Cr) exceeds Total Revenue (₹${revenueCr} Cr).`);
    }
  }

  if (pbtCr !== null && patCr !== null) {
    if (pbtCr > 0 && patCr > pbtCr * 1.05) {
      mathWarnings.push(`PAT (₹${patCr} Cr) is higher than PBT (₹${pbtCr} Cr) without deferred tax credit indicator.`);
    }
  }

  if (gnpaPercent !== null && nnpaPercent !== null) {
    if (nnpaPercent > gnpaPercent) {
      mathErrors.push(`Banking Asset Quality Error: Net NPA (${nnpaPercent}%) exceeds Gross NPA (${gnpaPercent}%).`);
    }
  }

  // Calculate confidence score
  let score = 0.5;
  if (reportingStandard !== "Unknown") score += 0.15;
  if (rawUnit !== "unknown") score += 0.15;
  if (revenueCr !== null) score += 0.1;
  if (patCr !== null) score += 0.1;
  if (mathErrors.length > 0) score = Math.max(0, score - 0.4);

  return {
    ticker: input.ticker,
    companyName: input.companyName,
    reportingStandard,
    rawUnit,
    unitConversionMultiplier,
    revenueCr,
    otherIncomeCr,
    ebitdaCr,
    operatingProfitCr,
    netInterestIncomeCr,
    pbtCr,
    patCr,
    eps,
    gnpaPercent,
    nnpaPercent,
    confidence: Math.round(score * 100) / 100,
    mathAudit: {
      isConsistent: mathErrors.length === 0,
      errors: mathErrors,
      warnings: mathWarnings,
    },
    provenance,
  };
}
