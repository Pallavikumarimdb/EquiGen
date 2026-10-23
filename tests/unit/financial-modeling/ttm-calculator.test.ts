import { describe, it, expect } from "vitest";
import {
  calculateTtmFromQuarters,
  calculateTtmEbitdaFromQuarters,
  QuarterData,
} from "@/lib/financial-modeling/ttm-calculator";

describe("Task 4: TTM and EBITDA calculation", () => {
  const relianceQuarters: QuarterData[] = [
    { period: "Sep 2025", sales: 254623, operatingProfit: 45885, otherIncome: 3200, basis: "consolidated" },
    { period: "Dec 2025", sales: 264905, operatingProfit: 46018, otherIncome: 3400, basis: "consolidated" },
    { period: "Mar 2026", sales: 294059, operatingProfit: 44141, otherIncome: 4100, basis: "consolidated" },
    { period: "Jun 2026", sales: 309468, operatingProfit: 47517, otherIncome: 6550, basis: "consolidated" },
  ];

  it("TTM revenue equals the exact sum of the last four quarters of sales (excluding other income)", () => {
    const ttmResult = calculateTtmFromQuarters(relianceQuarters, "sales");

    expect(ttmResult.isComplete).toBe(true);
    expect(ttmResult.quartersCount).toBe(4);
    // Sum = 254,623 + 264,905 + 294,059 + 309,468 = 1,123,055 (NOT 1,129,605 which included Jun 26 other income 6,550!)
    expect(ttmResult.value).toBe(1123055);
    expect(ttmResult.basis).toBe("consolidated");
  });

  it("TTM EBITDA equals the sum of quarterly operating profits excluding other income (reconciles to 183,561)", () => {
    const ebitdaResult = calculateTtmEbitdaFromQuarters(relianceQuarters);

    // Sum = 45,885 + 46,018 + 44,141 + 47,517 = 183,561
    expect(ebitdaResult.ebitda).toBe(183561);
    expect(ebitdaResult.basis).toBe("consolidated");
  });

  it("fails closed when quarters have mixed bases", () => {
    const mixedQuarters: QuarterData[] = [
      { period: "Sep 2025", sales: 254623, operatingProfit: 45885, basis: "consolidated" },
      { period: "Dec 2025", sales: 264905, operatingProfit: 46018, basis: "consolidated" },
      { period: "Mar 2026", sales: 294059, operatingProfit: 44141, basis: "consolidated" },
      { period: "Jun 2026", sales: 150000, operatingProfit: 25000, basis: "standalone" }, // Mixed basis!
    ];

    const ttmResult = calculateTtmFromQuarters(mixedQuarters, "sales");
    expect(ttmResult.isComplete).toBe(false);
    expect(ttmResult.value).toBeNull();
    expect(ttmResult.error).toContain("Mixed reporting bases");
  });

  it("fails closed when fewer than 4 quarters are provided", () => {
    const incompleteQuarters = relianceQuarters.slice(0, 3);
    const ttmResult = calculateTtmFromQuarters(incompleteQuarters, "sales");

    expect(ttmResult.isComplete).toBe(false);
    expect(ttmResult.value).toBeNull();
    expect(ttmResult.error).toContain("Requires exactly 4 quarters");
  });
});
