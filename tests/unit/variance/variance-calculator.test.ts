import { describe, expect, it } from "vitest";
import { calculateVariance } from "@/lib/variance/variance-calculator";
import type { VarianceCalculationInput } from "@/lib/variance/types";

describe("W4-2: Deterministic Variance Calculator & Arithmetic Auditor", () => {
  it("calculates strong beat when Revenue and PAT exceed estimates by > 5%", () => {
    const input: VarianceCalculationInput = {
      ticker: "TATASTEEL",
      fiscalQuarter: "Q1 FY25",
      actuals: {
        revenueCr: 58000,
        patCr: 1200,
        ebitdaCr: 7200,
        eps: 0.95,
        sourcePdfUrl: "https://bseindia.com/filing.pdf",
      },
      forecast: {
        revenueEstimateCr: 54000, // +7.4% beat
        patEstimateCr: 1000,      // +20.0% beat
        ebitdaEstimateCr: 6600,
        epsEstimate: 0.80,
      },
    };

    const res = calculateVariance(input);

    expect(res.revenue.delta).toBe(4000);
    expect(res.revenue.variancePct).toBe(7.4);
    expect(res.revenue.verdict).toBe("beat");

    expect(res.pat.delta).toBe(200);
    expect(res.pat.variancePct).toBe(20.0);
    expect(res.pat.verdict).toBe("beat");

    expect(res.overallVerdict).toBe("strong_beat");
    expect(res.arithmeticAudit.steps.length).toBeGreaterThanOrEqual(4);
  });

  it("calculates severe miss when PAT drops > 10% below estimates", () => {
    const input: VarianceCalculationInput = {
      ticker: "TATAMOTORS",
      fiscalQuarter: "Q2 FY25",
      actuals: {
        revenueCr: 101450,
        patCr: 3450,
      },
      forecast: {
        revenueEstimateCr: 102000, // -0.5% (in-line)
        patEstimateCr: 4200,       // -17.9% miss
      },
    };

    const res = calculateVariance(input);

    expect(res.revenue.verdict).toBe("in_line");
    expect(res.pat.delta).toBe(-750);
    expect(res.pat.variancePct).toBe(-17.9);
    expect(res.pat.verdict).toBe("miss");
    expect(res.overallVerdict).toBe("severe_miss");
  });

  it("handles in-line results within ±2% tolerance", () => {
    const input: VarianceCalculationInput = {
      ticker: "HINDUNILVR",
      fiscalQuarter: "Q1 FY25",
      actuals: {
        revenueCr: 15339,
        patCr: 2538,
      },
      forecast: {
        revenueEstimateCr: 15200, // +0.9%
        patEstimateCr: 2520,      // +0.7%
      },
    };

    const res = calculateVariance(input);

    expect(res.revenue.verdict).toBe("in_line");
    expect(res.pat.verdict).toBe("in_line");
    expect(res.overallVerdict).toBe("in_line");
  });

  it("handles banking-specific metrics (Operating Profit & NII)", () => {
    const input: VarianceCalculationInput = {
      ticker: "HDFCBANK",
      fiscalQuarter: "Q1 FY25",
      actuals: {
        revenueCr: 82705,
        netInterestIncomeCr: 29837,
        operatingProfitCr: 23838,
        patCr: 16175,
      },
      forecast: {
        revenueEstimateCr: 80000,
        netInterestIncomeEstimateCr: 29000,
        operatingProfitEstimateCr: 23000,
        patEstimateCr: 15500,
      },
    };

    const res = calculateVariance(input);

    expect(res.netInterestIncome?.delta).toBe(837);
    expect(res.operatingProfit?.delta).toBe(838);
    expect(res.overallVerdict).toBe("beat");
  });

  it("fails closed when actual figure is null or unassessed", () => {
    const input: VarianceCalculationInput = {
      ticker: "TITAN",
      fiscalQuarter: "Q1 FY25",
      actuals: {
        revenueCr: null,
        patCr: null,
      },
      forecast: {
        revenueEstimateCr: 13000,
        patEstimateCr: 750,
      },
    };

    const res = calculateVariance(input);

    expect(res.revenue.delta).toBeNull();
    expect(res.revenue.variancePct).toBeNull();
    expect(res.revenue.verdict).toBe("in_line");
  });
});
