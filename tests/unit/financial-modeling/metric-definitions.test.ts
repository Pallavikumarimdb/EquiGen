import { describe, it, expect } from "vitest";
import {
  calculateEnterpriseValue,
  calculateEvEbitda,
  calculateInstitutionalRoe,
  calculateCfoToPat,
} from "@/lib/financial-modeling/metric-definitions";
import { ConsistencyCheckerTool } from "@/lib/ai/tools/consistency-checker-tool";

describe("Task 3: Metric definitions and consistency", () => {
  it("defines EV strictly as Market Cap + Net Debt (Borrowings - Cash) and ensures net debt is consistent", () => {
    const marketCap = 1650000;
    const borrowings = 402962;
    const cash = 159328;
    const ebitda = 183561;

    const evResult = calculateEnterpriseValue({
      marketCap,
      totalDebt: borrowings,
      cashAndEquivalents: cash,
    });

    expect(evResult.netDebt).toBe(243634); // 402,962 - 159,328
    expect(evResult.enterpriseValue).toBe(1893634); // 1,650,000 + 243,634

    const evEbitda = calculateEvEbitda({
      enterpriseValue: evResult.enterpriseValue,
      netDebt: evResult.netDebt,
      ebitda,
    });

    expect(evEbitda.value).toBeCloseTo(10.316, 2); // ~10.3x, NOT 11.2x gross borrowings!
    expect(evEbitda.netDebtUsed).toBe(243634);
  });

  it("checks consistency: fails if the net debt cited in text disagrees with net debt in EV/EBITDA", () => {
    const sectionText = "Net debt stands at ₹243,634 Cr with EV/EBITDA trading at 11.2x.";
    const modelOutput = {
      modelType: "dcf",
      baseTargetPrice: 1100,
      bullCasePrice: 1300,
      bearCasePrice: 900,
      assumptions: {
        netDebtCr: 243634,
        evEbitda: 10.3,
      },
    };

    const result = ConsistencyCheckerTool.checkSectionConsistency(
      "executive_summary",
      sectionText,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      modelOutput as any,
      { netDebtCr: 243634 }
    );

    const evContradiction = result.contradictions.find((c) => c.field === "ev_ebitda");
    expect(evContradiction).toBeDefined();
    expect(evContradiction?.foundValue).toContain("11.2");
  });

  it("calculates ROE with attributable PAT over ending equity on same basis", () => {
    const pat = 95754; // Consolidated FY26 PAT
    const equityEnding = 904030; // 13,532 + 890,498

    const roe = calculateInstitutionalRoe({
      pat,
      equity: equityEnding,
      basisMethod: "ending_equity",
    });

    expect(roe.value).toBeCloseTo(10.59, 2);
    expect(roe.formula).toContain("PAT / Ending Equity");
  });

  it("calculates CFO/PAT ratio and refuses to fall back to EBITDA margin", () => {
    const cfo = 192113;
    const pat = 95754;

    const result = calculateCfoToPat({ cfo, pat });
    expect(result.ratio).toBeCloseTo(2.006, 2);
    expect(result.status).toBe("safe");

    // When CFO is missing, must be not_assessed, never a percentage margin
    const missingResult = calculateCfoToPat({ cfo: null, pat });
    expect(missingResult.ratio).toBeNull();
    expect(missingResult.status).toBe("not_assessed");
    expect(missingResult.displayText).toBe("—");
  });
});
