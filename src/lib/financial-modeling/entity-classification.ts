/**
 * Entity & Sector Gating Framework (Task 9)
 *
 * Classifies securities into institutional categories:
 *  1. Non-Financial Operating Company (standard industrial/consumer operating models)
 *  2. Financial Company (Commercial Banks, NBFCs, Insurance, AMCs)
 *  3. Conglomerate (Diversified multi-division holding companies, e.g. Reliance, L&T, ITC)
 *  4. Unknown
 *
 * Enforces fail-closed valuation gates:
 *  - Financials: Disallow generic industrial DCF, EV/EBITDA, cash cycle days, and DSO.
 *  - Conglomerates: Disallow single corporate DCF headline targets; mandate Sum-of-the-Parts (SOTP).
 *  - Unknown: Valuation is not assessed.
 */

import { isFinancialOrBank } from "@/lib/utils/report-normalizer";

export type EntityClassification =
  | "non_financial_operating"
  | "financial"
  | "conglomerate"
  | "unknown";

export interface ClassificationResult {
  classification: EntityClassification;
  isFinancial: boolean;
  isConglomerate: boolean;
  isUnknown: boolean;
  isNonFinancialOperating: boolean;
  valuationAssessed: boolean;
  valuationGatingReason?: string;
  allowedValuationMethodologies: string[];
}

export interface ValuationGatingResult extends ClassificationResult {
  allowsGenericDcf: boolean;
  allowsSingleDcfHeadline: boolean;
  allowsEvEbitda: boolean;
  allowsWorkingCapitalCycle: boolean;
}

const CONGLOMERATE_TICKERS = new Set([
  "RELIANCE",
  "LT",
  "ITC",
  "ADANIENT",
  "GRASIM",
  "TATAMOTORS",
]);

/**
 * Classifies an Indian listed company into its institutional operating structure.
 */
export function classifyEntity(
  ticker?: string,
  name?: string,
  sector?: string
): ClassificationResult {
  const t = (ticker || "").toUpperCase().trim();
  const n = (name || "").toLowerCase().trim();
  const s = (sector || "").toLowerCase().trim();

  // 1. Unknown classification gate
  if ((!t && !n && !s) || s === "unknown" || s === "not_assessed" || s === "not assessed") {
    return {
      classification: "unknown",
      isFinancial: false,
      isConglomerate: false,
      isUnknown: true,
      isNonFinancialOperating: false,
      valuationAssessed: false,
      valuationGatingReason:
        "Valuation not assessed: Entity classification unknown. Operating model cannot be validated.",
      allowedValuationMethodologies: [],
    };
  }

  // 2. Conglomerate classification (Diversified multi-industry groups)
  if (
    CONGLOMERATE_TICKERS.has(t) ||
    n.includes("reliance industries") ||
    n.includes("larsen & toubro") ||
    n.includes("adani enterprises") ||
    n.includes("grasim industries") ||
    s.includes("conglomerate") ||
    s.includes("diversified")
  ) {
    return {
      classification: "conglomerate",
      isFinancial: false,
      isConglomerate: true,
      isUnknown: false,
      isNonFinancialOperating: false,
      valuationAssessed: false, // Single corporate DCF is not assessed
      valuationGatingReason:
        "Valuation not assessed via single DCF: Conglomerate operating structure requires Sum-of-the-Parts (SOTP) approach across discrete business divisions (e.g. Retail, Digital/Telecom, Oil-to-Chemicals, New Energy). A single corporate DCF produces distorted cost-of-capital and cash flow projections.",
      allowedValuationMethodologies: ["sum_of_the_parts_sotp"],
    };
  }

  // 3. Financial institution classification (Banks, NBFCs, Insurers, AMCs)
  if (isFinancialOrBank(t, n, s)) {
    return {
      classification: "financial",
      isFinancial: true,
      isConglomerate: false,
      isUnknown: false,
      isNonFinancialOperating: false,
      valuationAssessed: true,
      allowedValuationMethodologies: [
        "p_bv_banking",
        "excess_returns_model",
        "dividend_discount_model",
      ],
    };
  }

  // 4. Non-financial operating company (Standard commercial, industrial, tech, pharma, consumer)
  return {
    classification: "non_financial_operating",
    isFinancial: false,
    isConglomerate: false,
    isUnknown: false,
    isNonFinancialOperating: true,
    valuationAssessed: true,
    allowedValuationMethodologies: ["dcf", "ev_ebitda", "pe_relative"],
  };
}

/**
 * Returns comprehensive valuation and metric gating rules for a given entity.
 */
export function gateValuationForEntity(
  ticker?: string,
  name?: string,
  sector?: string
): ValuationGatingResult {
  const c = classifyEntity(ticker, name, sector);

  return {
    ...c,
    allowsGenericDcf: c.classification === "non_financial_operating",
    allowsSingleDcfHeadline: c.classification === "non_financial_operating",
    allowsEvEbitda: c.classification === "non_financial_operating",
    allowsWorkingCapitalCycle: c.classification === "non_financial_operating" || c.classification === "conglomerate",
  };
}

export interface ValuationSanityCheckResult {
  isSanityTriggered: boolean;
  divergencePct: number | null;
  ratingAllowed: boolean;
  modelImpliedLabel: string;
  sanityWarning?: string;
}

/**
 * Institutional Valuation Sanity Gate (planv2.md V2-V3)
 *
 * If the model-implied target price diverges from current market price by more than 50%,
 * an automated buy/sell rating is prohibited. The output is labeled strictly as
 * 'model-implied value', and a prominent sanity warning is surfaced until confirmed by an analyst.
 */
export function evaluateValuationSanity(
  currentPrice: number | null | undefined,
  targetPrice: number | null | undefined,
  thresholdPct = 50
): ValuationSanityCheckResult {
  if (currentPrice == null || targetPrice == null || currentPrice <= 0 || targetPrice <= 0) {
    return {
      isSanityTriggered: false,
      divergencePct: null,
      ratingAllowed: false,
      modelImpliedLabel: "Valuation Not Available",
      sanityWarning: "Target price or current market price is unavailable.",
    };
  }

  const divergencePct = Number((((targetPrice - currentPrice) / currentPrice) * 100).toFixed(2));
  const absDivergence = Math.abs(divergencePct);

  if (absDivergence > thresholdPct) {
    return {
      isSanityTriggered: true,
      divergencePct,
      ratingAllowed: false,
      modelImpliedLabel: `Model-Implied Target (₹${targetPrice})`,
      sanityWarning: `Model sanity warning: Implied target price (₹${targetPrice}) diverges by ${absDivergence.toFixed(1)}% from current market price (₹${currentPrice}). Automated rating suspended pending analyst manual assumption review.`,
    };
  }

  return {
    isSanityTriggered: false,
    divergencePct,
    ratingAllowed: true,
    modelImpliedLabel: `Target Price: ₹${targetPrice}`,
  };
}
