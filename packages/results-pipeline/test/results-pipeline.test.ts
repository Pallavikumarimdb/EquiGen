import { describe, it, expect } from "vitest";
import {
  ResultsFilingExtractor,
  ReconciliationEngine,
  BasisGuard,
  BasisGuardViolationError,
  UnitNormalizer,
  ModelEstimateInput,
} from "../src/index";

describe("EquiGen V3: @equigen/results-pipeline Core Test Suite", () => {
  const sampleRelianceFiling = {
    ticker: "RELIANCE",
    companyName: "Reliance Industries Limited",
    exchange: "NSE" as const,
    filingDate: "2025-10-17",
    period: "Q2 FY26",
    documentName: "NSE_RELIANCE_Financial_Results_Sep2025.pdf",
    basis: "consolidated" as const,
    unit: "Crore" as const,
    pageNo: 3,
    tableName: "Statement of Consolidated Unaudited Financial Results for the Quarter Ended Sep 30, 2025",
    rows: [
      { lineItem: "1. Revenue from Operations", value: 254623 },
      { lineItem: "2. Operating Profit / EBITDA", value: 45885 },
      { lineItem: "3. Finance Costs", value: 6120 },
      { lineItem: "4. Depreciation and amortisation expense", value: 12450 },
      { lineItem: "5. Profit Before Tax", value: 31200 },
      { lineItem: "6. Net Profit for the period (PAT)", value: 19101 },
      { lineItem: "7. Diluted Earnings per Share (in ₹)", value: 14.12 },
    ],
  };

  it("AC-5: Extracts core quarterly fields with 100% basis homogeneity (zero mixed bases)", () => {
    const event = ResultsFilingExtractor.extractFromFiling(sampleRelianceFiling);

    expect(event.status).toBe("verified");
    expect(event.basis).toBe("consolidated");

    // Verify core fields extracted
    expect(event.fields.revenue.normalizedValueCr).toBe(254623);
    expect(event.fields.operatingProfit.normalizedValueCr).toBe(45885);
    expect(event.fields.pbt.normalizedValueCr).toBe(31200);
    expect(event.fields.pat.normalizedValueCr).toBe(19101);
    expect(event.fields.eps.normalizedValueCr).toBe(14.12);

    // Verify AC-5: Every extracted field has basis === "consolidated", zero mixed bases
    for (const field of Object.values(event.fields)) {
      expect(field.basis).toBe("consolidated");
    }

    // Pass homogeneous check
    expect(() =>
      BasisGuard.ensureHomogeneous(Object.values(event.fields), "consolidated")
    ).not.toThrow();
  });

  it("AC-5 & AC-17: Strictly refuses to reconcile when model basis mismatches filing basis", () => {
    const event = ResultsFilingExtractor.extractFromFiling(sampleRelianceFiling);

    // Analyst model is set up as 'standalone', while filing is 'consolidated'
    const standaloneEstimates: ModelEstimateInput[] = [
      {
        field: "revenue",
        label: "Revenue from Operations",
        estimateValueCr: 248000,
        basis: "standalone", // Incompatible with consolidated filing!
        period: "Q2 FY26",
      },
    ];

    expect(() =>
      ReconciliationEngine.reconcile(event, standaloneEstimates)
    ).toThrowError(BasisGuardViolationError);
  });

  it("AC-6: Attaches complete source citations to every single extracted figure", () => {
    const event = ResultsFilingExtractor.extractFromFiling(sampleRelianceFiling);

    for (const field of Object.values(event.fields)) {
      expect(field.citation).toBeDefined();
      expect(field.citation.document).toBe("NSE_RELIANCE_Financial_Results_Sep2025.pdf");
      expect(field.citation.page).toBe(3);
      expect(field.citation.table).toContain("Consolidated");
      expect(field.citation.row).toBeTruthy();
      expect(field.citation.column).toBe("Q2 FY26");
    }
  });

  it("AC-7: Computes beat/miss variances deterministically in code with exact arithmetic proof", () => {
    const event = ResultsFilingExtractor.extractFromFiling(sampleRelianceFiling);

    const estimates: ModelEstimateInput[] = [
      {
        field: "revenue",
        label: "Revenue from Operations",
        estimateValueCr: 248000,
        basis: "consolidated",
        period: "Q2 FY26",
      },
      {
        field: "operatingProfit",
        label: "EBITDA",
        estimateValueCr: 46500,
        basis: "consolidated",
        period: "Q2 FY26",
      },
      {
        field: "pat",
        label: "Net Profit",
        estimateValueCr: 18000,
        basis: "consolidated",
        period: "Q2 FY26",
      },
    ];

    const report = ReconciliationEngine.reconcile(event, estimates);

    // 1. Revenue verification:
    // Actual = 254623, Estimate = 248000
    // Delta = +6623 Cr, Variance% = (6623 / 248000) * 100 = +2.67056% -> "beat"
    const rev = report.variances.revenue;
    expect(rev).toBeDefined();
    expect(rev.delta).toBe(6623);
    expect(rev.variancePct).toBeCloseTo(2.67056, 4);
    expect(rev.verdict).toBe("beat");
    expect(rev.arithmeticProof).toBe("(254623.00 - 248000.00) / 248000.00 = +2.67%");

    // 2. EBITDA verification:
    // Actual = 45885, Estimate = 46500
    // Delta = -615 Cr, Variance% = (-615 / 46500) * 100 = -1.32258% -> "in_line"
    const ebitda = report.variances.operatingProfit;
    expect(ebitda).toBeDefined();
    expect(ebitda.delta).toBe(-615);
    expect(ebitda.variancePct).toBeCloseTo(-1.32258, 4);
    expect(ebitda.verdict).toBe("in_line");

    // 3. PAT verification:
    // Actual = 19101, Estimate = 18000
    // Delta = +1101 Cr, Variance% = (+1101 / 18000) * 100 = +6.11667% -> "strong_beat"
    const pat = report.variances.pat;
    expect(pat).toBeDefined();
    expect(pat.delta).toBe(1101);
    expect(pat.variancePct).toBeCloseTo(6.11667, 4);
    expect(pat.verdict).toBe("strong_beat");

    // Overall verdict
    expect(report.overallVerdict).toBe("strong_beat");
  });

  it("AC-17: Fails closed with not_assessed on ambiguous basis", () => {
    const ambiguousFiling = {
      ...sampleRelianceFiling,
      basis: "auto" as const,
      tableName: "Summary Financial Results", // neither consolidated nor standalone in title
    };

    const event = ResultsFilingExtractor.extractFromFiling(ambiguousFiling);
    expect(event.status).toBe("not_assessed");
    expect(event.statusReason).toContain("Neither 'consolidated' nor 'standalone'");
  });

  it("AC-17: Fails closed on unit mismatch / sanity failure (e.g. PAT exceeds Revenue)", () => {
    const corruptFiling = {
      ...sampleRelianceFiling,
      rows: [
        { lineItem: "Revenue from Operations", value: 100 },
        { lineItem: "Net Profit for the period (PAT)", value: 5000 }, // Impossible PAT > Revenue
      ],
    };

    const event = ResultsFilingExtractor.extractFromFiling(corruptFiling);
    expect(event.status).toBe("unit_mismatch");
    expect(event.statusReason).toContain("Sanity Violation");
  });

  it("Unit Normalizer: Accurately converts Lakhs, Crores, and Thousands", () => {
    expect(UnitNormalizer.toCrores(100, "Lakh")).toBe(1); // 100 Lakhs = 1 Crore
    expect(UnitNormalizer.toCrores(50000, "Thousand")).toBe(5); // 50,000 Thousand = 5 Crore
    expect(UnitNormalizer.toCrores(254623, "Crore")).toBe(254623);
  });

  it("Unit Normalizer: Detects Lakhs vs Crores magnitude mismatches against baseline", () => {
    // Case 1: Extracted figure is 5,000,000 when baseline is 50,000 (100x mismatch)
    const mismatch1 = UnitNormalizer.detectUnitMagnitudeMismatch(5000000, 50000);
    expect(mismatch1.hasMismatch).toBe(true);
    expect(mismatch1.suggestedCorrection).toBe("Lakh");
    expect(mismatch1.reason).toContain("table likely reported in ₹ Lakhs");

    // Case 2: Extracted figure is 500 when baseline is 50,000 (0.01x mismatch)
    const mismatch2 = UnitNormalizer.detectUnitMagnitudeMismatch(500, 50000);
    expect(mismatch2.hasMismatch).toBe(true);
    expect(mismatch2.suggestedCorrection).toBe("Crore");
    expect(mismatch2.reason).toContain("table likely reported in ₹ Crores");

    // Case 3: Legitimate quarterly variation (e.g. 54,000 vs 50,000)
    const normal = UnitNormalizer.detectUnitMagnitudeMismatch(54000, 50000);
    expect(normal.hasMismatch).toBe(false);
  });
});
