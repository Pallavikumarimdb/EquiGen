/**
 * Core Types for Indian Quarterly Results Extraction & Reconciliation
 * Specification Reference: planv3.specs.md (FR-3, FR-4, AC-5, AC-6, AC-7, AC-17)
 */

export type ReportingBasis = "consolidated" | "standalone";

export type FinancialUnit = "Crore" | "Lakh" | "Thousand" | "INR" | "PerShare";

export interface Citation {
  document: string;
  page: number;
  table: string;
  row: string;
  column?: string;
  filingDate?: string;
  sourceUrl?: string;
}

export type CoreFieldKey =
  | "revenue"
  | "operatingProfit"
  | "ebitda"
  | "pbt"
  | "pat"
  | "eps"
  | "otherIncome"
  | "financeCost"
  | "depreciation";

export interface ExtractedFinancialField {
  key: CoreFieldKey;
  label: string;
  rawValue: number;
  rawUnit: FinancialUnit;
  normalizedValueCr: number; // Normalized to ₹ Crores (or absolute ₹ for EPS)
  basis: ReportingBasis;
  period: string; // e.g. "Q2 FY25"
  citation: Citation;
}

export interface SegmentResult {
  segmentName: string;
  revenueCr: number;
  ebitCr?: number;
  citation: Citation;
}

export interface ConcallQuote {
  speaker: string;
  role: string;
  topic: string;
  quote: string;
  page?: number;
  citation: Citation;
}

export type ExtractionStatus = "verified" | "not_assessed" | "unit_mismatch" | "failed";

export interface QuarterlyResultsEvent {
  id: string;
  companyName: string;
  ticker: string;
  exchange: "BSE" | "NSE";
  filingDate: string;
  period: string;
  basis: ReportingBasis;
  fields: Record<string, ExtractedFinancialField>;
  segmentResults?: SegmentResult[];
  concallQuotes?: ConcallQuote[];
  status: ExtractionStatus;
  statusReason?: string;
}

export type VarianceVerdict = "strong_beat" | "beat" | "in_line" | "miss" | "severe_miss";

export interface FieldVariance {
  field: string;
  label: string;
  basis: ReportingBasis;
  actual: number;
  estimate: number;
  delta: number; // actual - estimate
  variancePct: number; // ((actual - estimate) / estimate) * 100
  verdict: VarianceVerdict;
  arithmeticProof: string; // Explicit visible formula: e.g. "(254623.00 - 248000.00) / 248000.00 = +2.67%"
  citation: Citation;
}

export interface ModelEstimateInput {
  field: CoreFieldKey;
  label: string;
  estimateValueCr: number;
  basis: ReportingBasis;
  period: string;
}

export interface ReconciliationReport {
  ticker: string;
  period: string;
  basis: ReportingBasis;
  variances: Record<string, FieldVariance>;
  overallVerdict: VarianceVerdict;
  generatedAt: string;
  sanityFlags: string[];
}
