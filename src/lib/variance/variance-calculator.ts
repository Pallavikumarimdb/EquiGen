/**
 * Deterministic Variance Calculator & Arithmetic Auditor — planv1.md (W4-2)
 *
 * Computes beat / miss / in-line verdicts between actual earnings results
 * and the analyst's own 3-statement model estimates.
 *
 * Guiding Rule 2: "Code does all arithmetic. Every number traces to a source filing."
 */

import type {
  MetricVariance,
  OverallVarianceVerdict,
  VarianceCalculationInput,
  VarianceCalculationOutput,
  VarianceVerdict,
} from "./types";

/**
 * Calculates deterministic variance for a single metric line.
 */
function computeMetricVariance(
  field: string,
  actual: number | null | undefined,
  estimate: number | null | undefined,
  provenanceNote: string,
  stepsCollector: Array<{ field: string; calculation: string; result: number | string }>,
): MetricVariance {
  if (actual === null || actual === undefined || isNaN(actual)) {
    return {
      field,
      actual: null,
      estimate: estimate ?? null,
      delta: null,
      variancePct: null,
      verdict: "in_line",
      provenance: "Actual figure not reported or not assessed.",
    };
  }

  if (estimate === null || estimate === undefined || isNaN(estimate) || estimate === 0) {
    return {
      field,
      actual,
      estimate: null,
      delta: null,
      variancePct: null,
      verdict: "in_line",
      provenance: "Model estimate was not set.",
    };
  }

  const delta = Math.round((actual - estimate) * 100) / 100;
  const variancePct = Math.round(((actual - estimate) / Math.abs(estimate)) * 1000) / 10;

  let verdict: VarianceVerdict = "in_line";
  if (variancePct > 2.0) {
    verdict = "beat";
  } else if (variancePct < -2.0) {
    verdict = "miss";
  }

  stepsCollector.push({
    field,
    calculation: `(${actual} - ${estimate}) / |${estimate}| * 100 = ${variancePct}%`,
    result: `${delta >= 0 ? "+" : ""}${delta} (${verdict.toUpperCase()})`,
  });

  return {
    field,
    actual,
    estimate,
    delta,
    variancePct,
    verdict,
    provenance: provenanceNote,
  };
}

/**
 * Computes the overall earnings verdict from component variances.
 */
function deriveOverallVerdict(
  revenue: MetricVariance,
  pat: MetricVariance,
): { verdict: OverallVarianceVerdict; summary: string } {
  const revPct = revenue.variancePct ?? 0;
  const patPct = pat.variancePct ?? 0;

  // Severe miss: PAT drops > 10% below estimate
  if (patPct <= -10.0) {
    return {
      verdict: "severe_miss",
      summary: `Severe PAT Miss: Net profit missed estimates by ${Math.abs(patPct).toFixed(1)}%.`,
    };
  }

  // Strong beat: Both Revenue and PAT beat by at least 5%
  if (revPct >= 5.0 && patPct >= 5.0) {
    return {
      verdict: "strong_beat",
      summary: `Strong Beat: Revenue beat by +${revPct.toFixed(1)}% and PAT surged +${patPct.toFixed(1)}% above estimates.`,
    };
  }

  // General beat
  if (revenue.verdict === "beat" || pat.verdict === "beat") {
    if (revenue.verdict === "miss" || pat.verdict === "miss") {
      return {
        verdict: pat.verdict === "beat" ? "beat" : "miss",
        summary: `Mixed Result: Revenue ${revenue.verdict} (${revPct >= 0 ? "+" : ""}${revPct.toFixed(1)}%), PAT ${pat.verdict} (${patPct >= 0 ? "+" : ""}${patPct.toFixed(1)}%).`,
      };
    }
    return {
      verdict: "beat",
      summary: `Solid Beat: Core financial lines exceeded model expectations (PAT: ${patPct >= 0 ? "+" : ""}${patPct.toFixed(1)}%).`,
    };
  }

  // Miss
  if (revenue.verdict === "miss" || pat.verdict === "miss") {
    return {
      verdict: "miss",
      summary: `Earnings Miss: Results trailed analyst model estimates (PAT: ${patPct.toFixed(1)}%).`,
    };
  }

  // In-line
  return {
    verdict: "in_line",
    summary: "In-Line: Quarterly performance tracked consensus model expectations within ±2%.",
  };
}

/**
 * Executes deterministic variance analysis on actual filing results vs model forecast.
 */
export function calculateVariance(input: VarianceCalculationInput): VarianceCalculationOutput {
  const auditSteps: Array<{ field: string; calculation: string; result: number | string }> = [];

  const revenue = computeMetricVariance(
    "revenueCr",
    input.actuals.revenueCr,
    input.forecast.revenueEstimateCr,
    "Filing P&L Revenue from Operations vs Model Forecast",
    auditSteps,
  );

  const pat = computeMetricVariance(
    "patCr",
    input.actuals.patCr,
    input.forecast.patEstimateCr,
    "Filing P&L Net Profit for the Period vs Model Forecast",
    auditSteps,
  );

  let ebitda: MetricVariance | undefined;
  if (input.actuals.ebitdaCr !== undefined || input.forecast.ebitdaEstimateCr !== undefined) {
    ebitda = computeMetricVariance(
      "ebitdaCr",
      input.actuals.ebitdaCr,
      input.forecast.ebitdaEstimateCr,
      "Filing Operating Profit / EBITDA vs Model Forecast",
      auditSteps,
    );
  }

  let operatingProfit: MetricVariance | undefined;
  if (input.actuals.operatingProfitCr !== undefined || input.forecast.operatingProfitEstimateCr !== undefined) {
    operatingProfit = computeMetricVariance(
      "operatingProfitCr",
      input.actuals.operatingProfitCr,
      input.forecast.operatingProfitEstimateCr,
      "Banking Operating Profit Before Provisions vs Model Forecast",
      auditSteps,
    );
  }

  let netInterestIncome: MetricVariance | undefined;
  if (input.actuals.netInterestIncomeCr !== undefined || input.forecast.netInterestIncomeEstimateCr !== undefined) {
    netInterestIncome = computeMetricVariance(
      "netInterestIncomeCr",
      input.actuals.netInterestIncomeCr,
      input.forecast.netInterestIncomeEstimateCr,
      "Banking Net Interest Income (NII) vs Model Forecast",
      auditSteps,
    );
  }

  let eps: MetricVariance | undefined;
  if (input.actuals.eps !== undefined || input.forecast.epsEstimate !== undefined) {
    eps = computeMetricVariance(
      "eps",
      input.actuals.eps,
      input.forecast.epsEstimate,
      "Diluted Earnings Per Share (₹) vs Model Forecast",
      auditSteps,
    );
  }

  const { verdict: overallVerdict, summary: overallSummary } = deriveOverallVerdict(revenue, pat);

  return {
    ticker: input.ticker,
    fiscalQuarter: input.fiscalQuarter,
    revenue,
    pat,
    ebitda,
    operatingProfit,
    netInterestIncome,
    eps,
    overallVerdict,
    overallSummary,
    sourcePdfUrl: input.actuals.sourcePdfUrl,
    filingPageRef: input.actuals.filingPageRef,
    arithmeticAudit: {
      calculatedAt: new Date().toISOString(),
      formulaUsed: "Variance % = ((Actual - Estimate) / |Estimate|) * 100",
      steps: auditSteps,
    },
  };
}

export const calculateEarningsVariance = calculateVariance;

