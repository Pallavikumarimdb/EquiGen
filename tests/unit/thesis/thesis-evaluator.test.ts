import { describe, it, expect } from "vitest";
import { evaluateThesisClaim, evaluateAllCompanyClaims, type ThesisClaimDefinition } from "@/lib/thesis/thesis-evaluator";

describe("Living Thesis Evaluator (Week 8: W8-1, W8-2)", () => {
  const growthClaim: ThesisClaimDefinition = {
    ticker: "TATASTEEL",
    claim: "Revenue growth will sustain above 10% driven by domestic infrastructure demand",
    driver: "revenue_growth",
    modelValue: 0.10,
    breakThreshold: 0.06,
    direction: "greater_than",
  };

  const assetQualityClaim: ThesisClaimDefinition = {
    ticker: "HDFCBANK",
    claim: "Gross NPA will remain strictly below 1.5% through conservative retail underwriting",
    driver: "gnpa",
    modelValue: 0.013,
    breakThreshold: 0.018,
    direction: "less_than",
  };

  describe("Direction: greater_than", () => {
    it("marks claim as intact when observed meets or exceeds model baseline", () => {
      const result = evaluateThesisClaim({
        claim: growthClaim,
        fiscalQuarter: "Q2 FY25",
        observedMetrics: { revenue_growth: 0.12 },
      });

      expect(result.status).toBe("intact");
      expect(result.observedValue).toBe(0.12);
      expect(result.verdictNote).toContain("Intact");
      expect(result.evidence).toContain("12.0%");
    });

    it("marks claim as drifting when observed is between model baseline and break threshold", () => {
      const result = evaluateThesisClaim({
        claim: growthClaim,
        fiscalQuarter: "Q2 FY25",
        observedMetrics: { revenue_growth: 0.08 }, // 8% is between 10% and 6%
      });

      expect(result.status).toBe("drifting");
      expect(result.verdictNote).toContain("Drifting");
    });

    it("marks claim as broken when observed breaches break threshold", () => {
      const result = evaluateThesisClaim({
        claim: growthClaim,
        fiscalQuarter: "Q2 FY25",
        observedMetrics: { revenue_growth: 0.04 }, // 4% is below 6%
      });

      expect(result.status).toBe("broken");
      expect(result.verdictNote).toContain("Broken");
    });
  });

  describe("Direction: less_than", () => {
    it("marks claim as intact when credit metric stays below model baseline", () => {
      const result = evaluateThesisClaim({
        claim: assetQualityClaim,
        fiscalQuarter: "Q2 FY25",
        observedMetrics: { gnpa: 0.012 }, // 1.2% <= 1.3%
      });

      expect(result.status).toBe("intact");
      expect(result.verdictNote).toContain("Intact");
    });

    it("marks claim as drifting when metric creeps above model baseline but below break threshold", () => {
      const result = evaluateThesisClaim({
        claim: assetQualityClaim,
        fiscalQuarter: "Q2 FY25",
        observedMetrics: { gnpa: 0.015 }, // 1.5% is between 1.3% and 1.8%
      });

      expect(result.status).toBe("drifting");
      expect(result.verdictNote).toContain("Drifting");
    });

    it("marks claim as broken when metric breaches maximum tolerance", () => {
      const result = evaluateThesisClaim({
        claim: assetQualityClaim,
        fiscalQuarter: "Q2 FY25",
        observedMetrics: { gnpa: 0.022 }, // 2.2% > 1.8%
      });

      expect(result.status).toBe("broken");
      expect(result.verdictNote).toContain("Broken");
    });
  });

  describe("Rule W8-2: Unknown stays not assessed", () => {
    it("returns not_assessed without fabricating data when metric is absent", () => {
      const result = evaluateThesisClaim({
        claim: growthClaim,
        fiscalQuarter: "Q2 FY25",
        observedMetrics: { other_unrelated_metric: 500 },
      });

      expect(result.status).toBe("not_assessed");
      expect(result.observedValue).toBeNull();
      expect(result.evidence).toContain("not reported or unavailable");
    });

    it("returns not_assessed when observed value is null or undefined", () => {
      const result = evaluateThesisClaim({
        claim: assetQualityClaim,
        fiscalQuarter: "Q2 FY25",
        observedMetrics: { gnpa: null },
      });

      expect(result.status).toBe("not_assessed");
    });
  });

  describe("Batch evaluation", () => {
    it("evaluates multiple company claims together", () => {
      const results = evaluateAllCompanyClaims(
        [growthClaim, assetQualityClaim],
        "Q2 FY25",
        { revenue_growth: 0.11, gnpa: 0.012 },
        "BSE Filing"
      );

      expect(results).toHaveLength(2);
      expect(results[0].status).toBe("intact");
      expect(results[1].status).toBe("intact");
      expect(results[0].evidence).toContain("Source: BSE Filing");
    });
  });
});
