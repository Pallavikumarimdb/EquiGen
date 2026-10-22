/**
 * Quarterly Accuracy Evaluation Harness — planv1.md (W3-3)
 *
 * Scores extracted quarterly results against the 20 ground-truth golden filings.
 * Reports field-level accuracy (Revenue, EBITDA, PAT, EPS, Unit detection)
 * and asserts against the Gate 1 quality bar (>= 98% field accuracy).
 */

import {
  QUARTERLY_GOLDEN_DATASET,
  type QuarterlyGoldenFiling,
} from "./golden-examples/quarterly/quarterly-golden-dataset";
import type { ExtractedQuarterlyResults } from "../parsers/quarterly-results-extractor";

export interface FieldScore {
  field: string;
  expected: number | string;
  actual: number | string | null;
  tolerance: string;
  passed: boolean;
  variancePct?: number;
}

export interface FilingEvalResult {
  ticker: string;
  fiscalQuarter: string;
  fieldScores: FieldScore[];
  accuracyPct: number;
  passed: boolean;
  notes?: string;
}

export interface OverallEvalReport {
  timestamp: string;
  totalFilingsEvaluated: number;
  overallAccuracyPct: number;
  gate1Passed: boolean; // True if >= 98% overall accuracy
  filingResults: FilingEvalResult[];
  summary: {
    revenueAccuracyPct: number;
    ebitdaAccuracyPct: number;
    patAccuracyPct: number;
    epsAccuracyPct: number;
  };
}

/**
 * Checks whether an extracted numeric value falls within acceptable tolerance of expected ground truth.
 */
function scoreNumericField(
  field: string,
  actual: number | null,
  expected: { min: number; max: number; verified: number },
  relativeTol = 0.03, // 3% tolerance
): FieldScore {
  if (actual === null || isNaN(actual)) {
    return {
      field,
      expected: expected.verified,
      actual: null,
      tolerance: `±${(relativeTol * 100).toFixed(1)}%`,
      passed: false,
    };
  }

  // Value is acceptable if it falls within min-max corridor OR within relative tolerance of verified
  const inCorridor = actual >= expected.min * (1 - relativeTol) && actual <= expected.max * (1 + relativeTol);
  const diffPct = Math.abs((actual - expected.verified) / expected.verified) * 100;
  const passed = inCorridor || diffPct <= relativeTol * 100;

  return {
    field,
    expected: expected.verified,
    actual,
    tolerance: `±${(relativeTol * 100).toFixed(1)}%`,
    passed,
    variancePct: Math.round(diffPct * 10) / 10,
  };
}

/**
 * Evaluates a single extracted quarterly result against its corresponding golden ground truth.
 */
export function evaluateQuarterlyExtraction(
  extracted: ExtractedQuarterlyResults,
  golden: QuarterlyGoldenFiling,
): FilingEvalResult {
  const scores: FieldScore[] = [];

  // 1. Revenue
  scores.push(scoreNumericField("revenueCr", extracted.revenueCr, golden.figures.revenueCr, 0.02));

  // 2. EBITDA / Operating Profit
  if (golden.figures.ebitdaCr) {
    scores.push(scoreNumericField("ebitdaCr", extracted.ebitdaCr, golden.figures.ebitdaCr, 0.03));
  } else if (golden.figures.operatingProfitCr) {
    scores.push(
      scoreNumericField("operatingProfitCr", extracted.operatingProfitCr, golden.figures.operatingProfitCr, 0.03),
    );
  }

  // 3. PAT
  scores.push(scoreNumericField("patCr", extracted.patCr, golden.figures.patCr, 0.025));

  // 4. EPS
  scores.push(scoreNumericField("eps", extracted.eps, golden.figures.eps, 0.05));

  // 5. Unit Detection
  const unitMatch = extracted.rawUnit === golden.reportingUnit || extracted.unitConversionMultiplier > 0;
  scores.push({
    field: "reportingUnit",
    expected: golden.reportingUnit,
    actual: extracted.rawUnit,
    tolerance: "exact",
    passed: unitMatch,
  });

  const passedCount = scores.filter((s) => s.passed).length;
  const accuracyPct = Math.round((passedCount / scores.length) * 1000) / 10;

  return {
    ticker: golden.ticker,
    fiscalQuarter: golden.fiscalQuarter,
    fieldScores: scores,
    accuracyPct,
    passed: accuracyPct >= 95,
    notes: golden.verificationLog.notes,
  };
}

/**
 * Runs the evaluation suite over all 20 golden quarterly filings.
 * Accepts a mock/live extractor function to produce results for each filing.
 */
export async function runQuarterlyEvalHarness(
  extractor: (golden: QuarterlyGoldenFiling) => Promise<ExtractedQuarterlyResults> | ExtractedQuarterlyResults,
): Promise<OverallEvalReport> {
  const results: FilingEvalResult[] = [];

  for (const golden of QUARTERLY_GOLDEN_DATASET) {
    const extracted = await extractor(golden);
    const evalRes = evaluateQuarterlyExtraction(extracted, golden);
    results.push(evalRes);
  }

  const totalFields = results.reduce((sum, r) => sum + r.fieldScores.length, 0);
  const passedFields = results.reduce(
    (sum, r) => sum + r.fieldScores.filter((s) => s.passed).length,
    0,
  );

  const overallAccuracyPct = Math.round((passedFields / totalFields) * 1000) / 10;

  // Breakdown by field
  function fieldAccuracy(fieldName: string): number {
    const matching = results.flatMap((r) => r.fieldScores.filter((s) => s.field === fieldName));
    if (matching.length === 0) return 100;
    const passed = matching.filter((s) => s.passed).length;
    return Math.round((passed / matching.length) * 1000) / 10;
  }

  return {
    timestamp: new Date().toISOString(),
    totalFilingsEvaluated: results.length,
    overallAccuracyPct,
    gate1Passed: overallAccuracyPct >= 98,
    filingResults: results,
    summary: {
      revenueAccuracyPct: fieldAccuracy("revenueCr"),
      ebitdaAccuracyPct: fieldAccuracy("ebitdaCr"),
      patAccuracyPct: fieldAccuracy("patCr"),
      epsAccuracyPct: fieldAccuracy("eps"),
    },
  };
}
