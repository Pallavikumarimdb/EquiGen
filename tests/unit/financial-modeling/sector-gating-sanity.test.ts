import { describe, it, expect } from "vitest";
import {
  classifyEntity,
  gateValuationForEntity,
  evaluateValuationSanity,
} from "@/lib/financial-modeling/entity-classification";
import { reportService } from "@/lib/report/index";
import { EquityResearchData } from "@/types";

describe("Priority 5: Sector-Specific Valuation Gating & Valuation Sanity", () => {
  it("AC-1: Classifies Piramal Finance / PEL / HDFCBANK as lenders and forbids industrial DCF", () => {
    const piramalGating = gateValuationForEntity("PIRAMALFIN", "Piramal Finance Limited", "NBFC / Lending");
    expect(piramalGating.isFinancial).toBe(true);
    expect(piramalGating.allowsGenericDcf).toBe(false);
    expect(piramalGating.allowsEvEbitda).toBe(false);
    expect(piramalGating.allowsWorkingCapitalCycle).toBe(false);
    expect(piramalGating.allowedValuationMethodologies).toContain("p_bv_banking");

    const pelGating = gateValuationForEntity("PEL", "Piramal Enterprises Limited", "NBFC");
    expect(pelGating.isFinancial).toBe(true);
    expect(pelGating.allowsGenericDcf).toBe(false);

    const hdfcGating = gateValuationForEntity("HDFCBANK", "HDFC Bank Limited", "Commercial Banking");
    expect(hdfcGating.isFinancial).toBe(true);
    expect(hdfcGating.allowsGenericDcf).toBe(false);
    expect(hdfcGating.allowsWorkingCapitalCycle).toBe(false);
  });

  it("AC-2: Permits standard DCF and working capital cycles strictly for non-financial operators", () => {
    const tataGating = gateValuationForEntity("TATASTEEL", "Tata Steel Limited", "Steel Manufacturing");
    expect(tataGating.isNonFinancialOperating).toBe(true);
    expect(tataGating.allowsGenericDcf).toBe(true);
    expect(tataGating.allowsEvEbitda).toBe(true);
    expect(tataGating.allowsWorkingCapitalCycle).toBe(true);
  });

  it("AC-3: Triggers valuation sanity brake when model target price diverges > 50% from market price", () => {
    // The Piramal case: Model target ₹608 vs Current Market Price ₹2,019 (-69.89% divergence)
    const sanityBroken = evaluateValuationSanity(2019, 608);
    expect(sanityBroken.isSanityTriggered).toBe(true);
    expect(sanityBroken.ratingAllowed).toBe(false);
    expect(sanityBroken.divergencePct).toBeCloseTo(-69.89, 1);
    expect(sanityBroken.modelImpliedLabel).toContain("608");
    expect(sanityBroken.sanityWarning).toContain("Automated rating suspended");

    // The Normal case: Target ₹1,140 vs Market Price ₹1,000 (+14% upside)
    const sanityNormal = evaluateValuationSanity(1000, 1140);
    expect(sanityNormal.isSanityTriggered).toBe(false);
    expect(sanityNormal.ratingAllowed).toBe(true);
    expect(sanityNormal.divergencePct).toBe(14);
    expect(sanityNormal.sanityWarning).toBeUndefined();
  });

  it("AC-4: ReportService automatically suspends buy/sell rating when sanity brake fires", () => {
    const rawData = {
      company: { name: "Piramal Finance", ticker: "PIRAMALFIN", sector: "NBFC" },
      recommendation: {
        currentPrice: 2019,
        targetPrice: 608,
        rating: "Sell", // Default raw model output
        rationale: "Discounted cash flow model indicates 70% downside.",
      },
    } as unknown as EquityResearchData;

    const processed = reportService.generateReportData(rawData);
    expect(processed.recommendation.rating).toBe("Under Review (Sanity Check Required)");
    expect(processed.recommendation.rationale.some((r: string) => r.includes("Model sanity warning"))).toBe(true);
  });
});
