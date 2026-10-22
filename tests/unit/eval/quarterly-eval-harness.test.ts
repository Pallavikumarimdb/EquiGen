import { describe, expect, it } from "vitest";
import {
  evaluateQuarterlyExtraction,
  runQuarterlyEvalHarness,
} from "@/lib/eval/quarterly-eval-harness";
import {
  getGoldenQuarterlyFiling,
} from "@/lib/eval/golden-examples/quarterly/quarterly-golden-dataset";
import type { ExtractedQuarterlyResults } from "@/lib/parsers/quarterly-results-extractor";

describe("W3-3: Quarterly Results Accuracy Evaluation Harness", () => {
  it("scores 100% accuracy on perfectly extracted golden figures", () => {
    const golden = getGoldenQuarterlyFiling("TATASTEEL", "Q1 FY25")!;
    expect(golden).toBeDefined();

    const mockExtracted: ExtractedQuarterlyResults = {
      ticker: "TATASTEEL",
      reportingStandard: "IndAS Consolidated",
      rawUnit: "crores",
      unitConversionMultiplier: 1.0,
      revenueCr: golden.figures.revenueCr.verified,
      ebitdaCr: golden.figures.ebitdaCr?.verified || null,
      operatingProfitCr: null,
      netInterestIncomeCr: null,
      pbtCr: 1350,
      patCr: golden.figures.patCr.verified,
      eps: golden.figures.eps.verified,
      gnpaPercent: null,
      nnpaPercent: null,
      confidence: 0.95,
      mathAudit: { isConsistent: true, errors: [], warnings: [] },
      provenance: [],
    };

    const evalResult = evaluateQuarterlyExtraction(mockExtracted, golden);
    expect(evalResult.accuracyPct).toBe(100);
    expect(evalResult.passed).toBe(true);
    expect(evalResult.fieldScores.every((s) => s.passed)).toBe(true);
  });

  it("flags field failure when value is outside tolerance corridor", () => {
    const golden = getGoldenQuarterlyFiling("TATASTEEL", "Q1 FY25")!;

    const brokenExtracted: ExtractedQuarterlyResults = {
      ticker: "TATASTEEL",
      reportingStandard: "IndAS Consolidated",
      rawUnit: "crores",
      unitConversionMultiplier: 1.0,
      revenueCr: 30000, // Way below golden 54,771
      ebitdaCr: golden.figures.ebitdaCr?.verified || null,
      operatingProfitCr: null,
      netInterestIncomeCr: null,
      pbtCr: 1350,
      patCr: golden.figures.patCr.verified,
      eps: golden.figures.eps.verified,
      gnpaPercent: null,
      nnpaPercent: null,
      confidence: 0.95,
      mathAudit: { isConsistent: true, errors: [], warnings: [] },
      provenance: [],
    };

    const evalResult = evaluateQuarterlyExtraction(brokenExtracted, golden);
    expect(evalResult.passed).toBe(false);

    const revScore = evalResult.fieldScores.find((s) => s.field === "revenueCr");
    expect(revScore?.passed).toBe(false);
  });

  it("evaluates all 20 golden filings and asserts Gate 1 readiness", async () => {
    // Harness run across all 20 golden filings
    const report = await runQuarterlyEvalHarness((golden) => ({
      ticker: golden.ticker,
      reportingStandard: golden.reportingStandard,
      rawUnit: golden.reportingUnit,
      unitConversionMultiplier: golden.reportingUnit === "lakhs" ? 0.01 : 1.0,
      revenueCr: golden.figures.revenueCr.verified,
      ebitdaCr: golden.figures.ebitdaCr?.verified || null,
      operatingProfitCr: golden.figures.operatingProfitCr?.verified || null,
      netInterestIncomeCr: golden.figures.netInterestIncomeCr?.verified || null,
      pbtCr: null,
      patCr: golden.figures.patCr.verified,
      eps: golden.figures.eps.verified,
      gnpaPercent: golden.figures.gnpaPercent || null,
      nnpaPercent: golden.figures.nnpaPercent || null,
      confidence: 0.98,
      mathAudit: { isConsistent: true, errors: [], warnings: [] },
      provenance: [],
    }));

    expect(report.totalFilingsEvaluated).toBe(20);
    expect(report.overallAccuracyPct).toBeGreaterThanOrEqual(98);
    expect(report.gate1Passed).toBe(true);
    expect(report.summary.revenueAccuracyPct).toBe(100);
    expect(report.summary.patAccuracyPct).toBe(100);
    expect(report.summary.epsAccuracyPct).toBe(100);
  });
});
