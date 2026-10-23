import { describe, it, expect } from "vitest";
import { ConsistencyCheckerTool } from "@/lib/ai/tools/consistency-checker-tool";
import { evaluateDistributionGate } from "@/lib/eval/distribution-gate";

describe("Task 5: One valuation result, no engine-issued ratings", () => {
  it("fails consistency check if target price or WACC differs across sections", () => {
    const sections = [
      {
        name: "executive_summary",
        content: "We model a base-case target price of ₹930 with 11.8% WACC and 16.0% EBITDA margin.",
      },
      {
        name: "valuation",
        content: "Our DCF framework yields a model fair value of ₹1185 using 11.5% WACC and 18.0% EBITDA margin.",
      },
    ];

    const modelOutput = {
      modelType: "dcf",
      baseTargetPrice: 930,
      bullCasePrice: 1100,
      bearCasePrice: 800,
      assumptions: {
        wacc: 0.118,
        ebitdaMargin: 0.16,
      },
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = ConsistencyCheckerTool.checkAllSections(sections, modelOutput as any, {});

    expect(result.isConsistent).toBe(false);
    const contradictions = result.contradictions;

    // Both target price divergence and WACC divergence between the sections/model should be caught
    const tpDiff = contradictions.find((c) => c.field === "target_price");
    expect(tpDiff).toBeDefined();

    const waccDiff = contradictions.find((c) => c.field === "wacc");
    expect(waccDiff).toBeDefined();
  });

  it("blocks publication in distribution gate when model fair value diverges from price by >50% without analyst confirmation", () => {
    const reportData = {
      recommendation: {
        currentPrice: 1000,
        targetPrice: 1600, // +60% divergence (>50%)
      },
      financialAudit: {
        verdict: "CERTIFIED_AUTHENTIC",
        overallScore: 95,
        criticalFailures: [],
      },
      consistencyCheck: {
        isConsistent: true,
        contradictions: [],
      },
      complianceAudit: {
        isCompliant: true,
        violations: [],
      },
    };

    // Without confirmation
    const unconfirmedGate = evaluateDistributionGate(reportData);
    expect(unconfirmedGate.allowed).toBe(false);
    expect(unconfirmedGate.reason).toContain("Valuation sanity gate");
    expect(unconfirmedGate.reason).toContain("50%");

    // With explicit confirmation
    const confirmedGate = evaluateDistributionGate(reportData, {
      confirmAssumptions: true,
    } as any);
    expect(confirmedGate.allowed).toBe(true);
  });
});
