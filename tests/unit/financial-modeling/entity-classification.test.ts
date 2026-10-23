import { describe, it, expect } from "vitest";
import {
  classifyEntity,
  gateValuationForEntity,
  type EntityClassification,
} from "@/lib/financial-modeling/entity-classification";
import { normalizeEquityResearchData } from "@/lib/utils/report-normalizer";

describe("Task 9: Entity and sector gating", () => {
  it("classifies financial companies, conglomerates, non-financial operating companies and unknown", () => {
    // 1. Lender / Financial
    expect(classifyEntity("HDFCBANK", "HDFC Bank Limited", "Banking").classification).toBe("financial");
    expect(classifyEntity("BAJFINANCE", "Bajaj Finance Limited", "NBFC").classification).toBe("financial");

    // 2. Conglomerate (Reliance is one)
    expect(classifyEntity("RELIANCE", "Reliance Industries Limited", "Conglomerate").classification).toBe("conglomerate");
    expect(classifyEntity("LT", "Larsen & Toubro Limited", "Diversified").classification).toBe("conglomerate");

    // 3. Non-financial operating company
    expect(classifyEntity("TCS", "Tata Consultancy Services", "Information Technology").classification).toBe("non_financial_operating");
    expect(classifyEntity("TATASTEEL", "Tata Steel Limited", "Steel & Metals").classification).toBe("non_financial_operating");

    // 4. Unknown classification
    expect(classifyEntity("UNKNOWN_CORP", "Mystery Entities", "unknown").classification).toBe("unknown");
  });

  it("gating: financial companies produce no generic DCF, EV/EBITDA, cash cycle or DSO", () => {
    const gating = gateValuationForEntity("HDFCBANK", "HDFC Bank Limited", "Banking");
    expect(gating.isFinancial).toBe(true);
    expect(gating.allowsGenericDcf).toBe(false);
    expect(gating.allowsEvEbitda).toBe(false);
    expect(gating.allowsWorkingCapitalCycle).toBe(false);
  });

  it("gating: conglomerate fixtures (Reliance) produce no single-DCF headline target", () => {
    const gating = gateValuationForEntity("RELIANCE", "Reliance Industries Limited", "Conglomerates");
    expect(gating.isConglomerate).toBe(true);
    expect(gating.allowsSingleDcfHeadline).toBe(false);
    expect(gating.valuationGatingReason).toContain("Sum-of-the-Parts");
  });

  it("gating: unknown classification produces no assessed valuation target", () => {
    const gating = gateValuationForEntity("UNKNOWN", "Unknown Co", "unknown");
    expect(gating.isUnknown).toBe(true);
    expect(gating.valuationAssessed).toBe(false);
  });

  it("report normalizer suppresses single-DCF target for lender and conglomerate fixtures", () => {
    // Reliance fixture with an attempt to attach a single DCF target of 1185.7
    const relianceReport = normalizeEquityResearchData({
      ticker: "RELIANCE",
      companyName: "Reliance Industries Limited",
      company: { ticker: "RELIANCE", name: "Reliance Industries Limited", sector: "Conglomerate" },
      modelingData: {
        modelType: "dcf",
        baseTargetPrice: 1185.7,
      },
      recommendation: {
        targetPrice: 1185.7,
        currentPrice: 1167,
      },
    });

    // Single-DCF headline target MUST be suppressed for conglomerate
    expect(relianceReport.recommendation.targetPrice).toBeNull();
    expect(relianceReport.company.classification).toBe("conglomerate");
    expect(relianceReport.valuationAnalysis).toContain("Sum-of-the-Parts");

    // Lender fixture with an attempt to attach an industrial DCF target
    const lenderReport = normalizeEquityResearchData({
      ticker: "HDFCBANK",
      companyName: "HDFC Bank Limited",
      company: { ticker: "HDFCBANK", name: "HDFC Bank Limited", sector: "Banking" },
      modelingData: {
        modelType: "dcf", // industrial DCF is invalid for bank
        baseTargetPrice: 1950,
      },
      recommendation: {
        targetPrice: 1950,
        currentPrice: 1680,
      },
    });

    // Generic DCF target MUST be suppressed for lender
    expect(lenderReport.recommendation.targetPrice).toBeNull();
    expect(lenderReport.company.classification).toBe("financial");
  });
});
