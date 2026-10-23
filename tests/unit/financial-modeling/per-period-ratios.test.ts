import { describe, it, expect } from "vitest";
import {
  computePeriodRatios,
  type PeriodRatioInputs,
} from "@/lib/financial-modeling/period-ratio-calculator";

describe("Task 2: Per-period historical ratios", () => {
  it("computes P/E, EV/EBITDA, and ROE from each period's own inputs and does not copy current value", () => {
    const fy23Inputs: PeriodRatioInputs = {
      period: "FY23",
      pat: 74088,
      equity: 750000,
      ebitda: 140000,
      marketCap: 1600000,
      netDebt: 200000,
    };

    const fy24Inputs: PeriodRatioInputs = {
      period: "FY24",
      pat: 79020,
      equity: 820000,
      ebitda: 160000,
      marketCap: 1800000,
      netDebt: 220000,
    };

    const fy23Ratios = computePeriodRatios(fy23Inputs);
    const fy24Ratios = computePeriodRatios(fy24Inputs);

    // Verify ROE = PAT / Equity
    expect(fy23Ratios.roe.value).toBeCloseTo((74088 / 750000) * 100, 2);
    expect(fy24Ratios.roe.value).toBeCloseTo((79020 / 820000) * 100, 2);

    // Verify P/E = MarketCap / PAT
    expect(fy23Ratios.pe.value).toBeCloseTo(1600000 / 74088, 2);
    expect(fy24Ratios.pe.value).toBeCloseTo(1800000 / 79020, 2);

    // Verify EV/EBITDA = (MarketCap + NetDebt) / EBITDA
    expect(fy23Ratios.evEbitda.value).toBeCloseTo((1600000 + 200000) / 140000, 2);
    expect(fy24Ratios.evEbitda.value).toBeCloseTo((1800000 + 220000) / 160000, 2);

    // Test: no two periods share an identical ratio value unless inputs are identical
    expect(fy23Ratios.pe.value).not.toEqual(fy24Ratios.pe.value);
    expect(fy23Ratios.evEbitda.value).not.toEqual(fy24Ratios.evEbitda.value);
    expect(fy23Ratios.roe.value).not.toEqual(fy24Ratios.roe.value);
  });

  it("shows a dash with the missing input named when a period lacks the inputs", () => {
    const incompleteInputs: PeriodRatioInputs = {
      period: "FY23",
      pat: 74088,
      ebitda: 140000,
      // marketCap, equity, netDebt missing
    };

    const ratios = computePeriodRatios(incompleteInputs);

    expect(ratios.pe.value).toBeNull();
    expect(ratios.pe.displayText).toContain("—");
    expect(ratios.pe.missingInput).toBe("Market Capitalisation");

    expect(ratios.roe.value).toBeNull();
    expect(ratios.roe.displayText).toContain("—");
    expect(ratios.roe.missingInput).toBe("Shareholders' Equity");

    expect(ratios.evEbitda.value).toBeNull();
    expect(ratios.evEbitda.displayText).toContain("—");
    expect(ratios.evEbitda.missingInput).toBe("Enterprise Value");
  });
});
