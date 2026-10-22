/**
 * Variance Types & Interfaces — planv1.md (W4-1, W4-2)
 *
 * Defines contracts for calculating, persisting, and visualizing
 * actual earnings vs. the analyst's 3-statement model estimates.
 */

export type VarianceVerdict = "beat" | "miss" | "in_line";
export type OverallVarianceVerdict = "strong_beat" | "beat" | "in_line" | "miss" | "severe_miss";

export interface MetricVariance {
  field: string;
  actual: number | null;
  estimate: number | null;
  delta: number | null;          // actual - estimate
  variancePct: number | null;    // ((actual - estimate) / |estimate|) * 100
  verdict: VarianceVerdict;
  provenance: string;            // Exact citation linking numbers to filing
}

export interface VarianceCalculationInput {
  ticker: string;
  fiscalQuarter: string;
  actuals: {
    revenueCr: number | null;
    ebitdaCr?: number | null;
    operatingProfitCr?: number | null;
    patCr: number | null;
    eps?: number | null;
    netInterestIncomeCr?: number | null;
    sourcePdfUrl?: string;
    filingPageRef?: string;
  };
  forecast: {
    revenueEstimateCr: number;
    ebitdaEstimateCr?: number | null;
    operatingProfitEstimateCr?: number | null;
    patEstimateCr: number;
    epsEstimate?: number | null;
    netInterestIncomeEstimateCr?: number | null;
  };
}

export interface VarianceCalculationOutput {
  ticker: string;
  fiscalQuarter: string;
  revenue: MetricVariance;
  pat: MetricVariance;
  ebitda?: MetricVariance;
  operatingProfit?: MetricVariance;
  eps?: MetricVariance;
  netInterestIncome?: MetricVariance;
  overallVerdict: OverallVarianceVerdict;
  overallSummary: string;
  sourcePdfUrl?: string;
  filingPageRef?: string;
  arithmeticAudit: {
    calculatedAt: string;
    formulaUsed: string;
    steps: Array<{ field: string; calculation: string; result: number | string }>;
  };
}
