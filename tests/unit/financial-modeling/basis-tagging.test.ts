import { describe, it, expect } from "vitest";
import {
  calculateRatioWithBasisGuard,
  validateFiveYearTableBasis,
  type StatementBasis,
  type BasisTaggedMetric,
} from "@/lib/financial-modeling/basis-guard";
import { FiveYearSummaryData } from "@/types";

describe("Task 1: Basis tagging (consolidated vs standalone)", () => {
  it("fails closed when computing a ratio with mixed bases (e.g. standalone PAT and consolidated Equity)", () => {
    const standalonePat: BasisTaggedMetric = {
      name: "PAT",
      value: 43851,
      basis: "standalone",
      period: "FY26",
    };
    const consolidatedEquity: BasisTaggedMetric = {
      name: "ShareholdersEquity",
      value: 904030, // 13,532 + 890,498
      basis: "consolidated",
      period: "FY26",
    };

    const result = calculateRatioWithBasisGuard(standalonePat, consolidatedEquity, "ROE");
    expect(result.status).toBe("not_assessed");
    expect(result.value).toBeNull();
    expect(result.reason).toContain("Basis mismatch");
    expect(result.reason).toContain("standalone");
    expect(result.reason).toContain("consolidated");
  });

  it("succeeds when computing a ratio where both numerator and denominator share the same basis", () => {
    const consolidatedPat: BasisTaggedMetric = {
      name: "PAT",
      value: 95754,
      basis: "consolidated",
      period: "FY26",
    };
    const consolidatedEquity: BasisTaggedMetric = {
      name: "ShareholdersEquity",
      value: 904030,
      basis: "consolidated",
      period: "FY26",
    };

    const result = calculateRatioWithBasisGuard(consolidatedPat, consolidatedEquity, "ROE");
    expect(result.status).toBe("assessed");
    expect(result.value).toBeCloseTo(0.1059, 3);
    expect(result.basis).toBe("consolidated");
  });

  it("refuses a 5-year table that mixes consolidated and standalone figures", () => {
    const mixedTable: FiveYearSummaryData[] = [
      { period: "FY22", sales: 278454, basis: "consolidated" },
      { period: "FY23", sales: 520000, basis: "standalone" }, // Standalone mixed in!
      { period: "FY24", sales: 899041, basis: "consolidated" },
      { period: "FY25", sales: 962820, basis: "consolidated" },
      { period: "FY26", sales: 1055780, basis: "consolidated" },
    ];

    const validation = validateFiveYearTableBasis(mixedTable);
    expect(validation.isValid).toBe(false);
    expect(validation.error).toContain("Mixed reporting bases detected");
  });

  it("accepts a 5-year table where every entry has a uniform basis", () => {
    const uniformTable: FiveYearSummaryData[] = [
      { period: "FY22", sales: 278454, basis: "consolidated" },
      { period: "FY23", sales: 876396, basis: "consolidated" },
      { period: "FY24", sales: 899041, basis: "consolidated" },
      { period: "FY25", sales: 962820, basis: "consolidated" },
      { period: "FY26", sales: 1055780, basis: "consolidated" },
    ];

    const validation = validateFiveYearTableBasis(uniformTable);
    expect(validation.isValid).toBe(true);
    expect(validation.basis).toBe("consolidated");
  });
});
