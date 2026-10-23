import { describe, it, expect } from "vitest";
import relianceFixture from "@/../tests/fixtures/reliance_fixture.json";
import hdfcBankFixture from "@/../tests/fixtures/hdfc_bank_lender_fixture.json";
import tataSteelFixture from "@/../tests/fixtures/tata_steel_manufacturer_fixture.json";
import {
  calculateTtmFromQuarters,
  calculateTtmEbitdaFromQuarters,
} from "@/lib/financial-modeling/ttm-calculator";
import {
  calculateInstitutionalRoe,
  calculateCfoToPat,
} from "@/lib/financial-modeling/metric-definitions";
import { gateValuationForEntity } from "@/lib/financial-modeling/entity-classification";

function withinTolerance(actual: number, expected: number, tolerancePct = 0.5): boolean {
  if (expected === 0) return Math.abs(actual) <= 0.001;
  const pctDiff = Math.abs((actual - expected) / expected) * 100;
  return pctDiff <= tolerancePct;
}

describe("Task 11: Golden Reconciliation Test Suite (0.5% tolerance gate)", () => {
  describe("1. Reliance Industries Fixture Reconciliation", () => {
    it("flags that fixture data needs verification against BSE filings", () => {
      expect(relianceFixture.needsVerification).toBe(true);
      expect(relianceFixture.data.annualSales.FY26.needsVerification).toBe(true);
      expect(relianceFixture.crossCheckSource).toBe("Screener");
    });

    it("recomputes TTM revenue from 4 quarters within 0.5% tolerance (equals 1,123,055)", () => {
      const quarters = relianceFixture.data.quarterlySales.map((q) => ({
        period: q.quarter,
        sales: q.value,
        operatingProfit: null,
        basis: "consolidated" as const,
      }));
      const ttmResult = calculateTtmFromQuarters(quarters);

      expect(ttmResult.value).not.toBeNull();
      expect(withinTolerance(ttmResult.value!, 1123055, 0.5)).toBe(true);
      // Ensure Jun 2026 other income (6,550) was NOT added into revenue
      expect(ttmResult.value).not.toBe(1129605);
    });

    it("recomputes TTM EBITDA from 4 quarters within 0.5% tolerance (equals 183,561)", () => {
      const quarters = relianceFixture.data.quarterlyOperatingProfit.map((q) => ({
        period: q.quarter,
        sales: null,
        operatingProfit: q.value,
        basis: "consolidated" as const,
      }));
      const ttmEbitdaResult = calculateTtmEbitdaFromQuarters(quarters);

      expect(ttmEbitdaResult.ebitda).not.toBeNull();
      expect(withinTolerance(ttmEbitdaResult.ebitda!, 183561, 0.5)).toBe(true);
    });

    it("recomputes FY26 Ending Equity and ROE without mixing bases", () => {
      const equityCap = relianceFixture.data.fy26EquityCapital.value; // 13,532
      const reserves = relianceFixture.data.fy26Reserves.value; // 890,498
      const endingEquity = equityCap + reserves; // 904,030

      expect(endingEquity).toBe(904030);

      const consolidatedPat = relianceFixture.data.annualNetProfit.FY26.value; // 95,754
      const roeResult = calculateInstitutionalRoe({
        pat: consolidatedPat,
        equity: endingEquity,
        basisMethod: "ending_equity",
      });

      expect(roeResult.value).not.toBeNull();
      // 95,754 / 904,030 = 10.59%
      expect(withinTolerance(roeResult.value!, 10.59, 0.5)).toBe(true);
      // Ensure it is NEVER 4.85% (which mixed standalone 43,851 with consolidated 904,030)
      expect(roeResult.value).not.toBeCloseTo(4.85, 1);
    });

    it("recomputes CFO / PAT ratio accurately (~2.0x, never 16% EBITDA margin)", () => {
      const cfo = relianceFixture.data.fy26OperatingCashFlow.value; // 192,113
      const pat = relianceFixture.data.annualNetProfit.FY26.value; // 95,754
      const cfoPatResult = calculateCfoToPat({ cfo, pat });

      expect(cfoPatResult.ratio).not.toBeNull();
      // 192,113 / 95,754 = 2.006x
      expect(withinTolerance(cfoPatResult.ratio!, 2.006, 0.5)).toBe(true);
      expect(cfoPatResult.ratio).not.toBeCloseTo(0.16, 2);
    });

    it("gates Reliance as conglomerate requiring SOTP without headline single-DCF", () => {
      const gating = gateValuationForEntity(
        relianceFixture.ticker,
        relianceFixture.companyName,
        relianceFixture.classification
      );
      expect(gating.isConglomerate).toBe(true);
      expect(gating.allowsSingleDcfHeadline).toBe(false);
      expect(gating.valuationGatingReason).toContain("Sum-of-the-Parts");
    });
  });

  describe("2. Tata Steel Manufacturer Fixture Reconciliation", () => {
    it("flags needsVerification on manufacturer fixture", () => {
      expect(tataSteelFixture.needsVerification).toBe(true);
    });

    it("recomputes Net Debt = Borrowings - Cash within 0.5% tolerance (equals 77,552)", () => {
      const borrowings = tataSteelFixture.data.borrowingsCr.value; // 87,082
      const cash = tataSteelFixture.data.cashAndEquivalentsCr.value; // 9,530
      const netDebt = borrowings - cash;

      expect(withinTolerance(netDebt, tataSteelFixture.data.netDebtCr.value, 0.5)).toBe(true);
    });

    it("allows standard industrial operating DCF and EV/EBITDA for manufacturer", () => {
      const gating = gateValuationForEntity(
        tataSteelFixture.ticker,
        tataSteelFixture.companyName,
        tataSteelFixture.classification
      );
      expect(gating.isNonFinancialOperating).toBe(true);
      expect(gating.allowsGenericDcf).toBe(true);
      expect(gating.allowsEvEbitda).toBe(true);
    });
  });

  describe("3. HDFC Bank Lender Fixture Reconciliation", () => {
    it("flags needsVerification on lender fixture", () => {
      expect(hdfcBankFixture.needsVerification).toBe(true);
    });

    it("gates HDFC Bank as financial institution suppressing generic DCF, EV/EBITDA, and cash cycle", () => {
      const gating = gateValuationForEntity(
        hdfcBankFixture.ticker,
        hdfcBankFixture.companyName,
        hdfcBankFixture.classification
      );
      expect(gating.isFinancial).toBe(true);
      expect(gating.allowsGenericDcf).toBe(false);
      expect(gating.allowsEvEbitda).toBe(false);
      expect(gating.allowsWorkingCapitalCycle).toBe(false);
    });
  });
});
