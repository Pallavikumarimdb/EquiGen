import { describe, it, expect } from "vitest";
import { runWhatIfScenario, isBfsiSector } from "@/lib/financial-modeling/what-if-engine";
import type { ThreeStatementDrivers } from "@/lib/financial-modeling/three-statement-engine";
import type { BankingModelDrivers } from "@/lib/financial-modeling/banking-valuation-engine";

describe("What-If Valuation Engine (Week 6: W6-1)", () => {
  const corporateBaseline: ThreeStatementDrivers = {
    baseRevenue: 10000,
    sharesOutstandingCr: 50,
    revenueGrowthRate: 0.12,
    ebitdaMargin: 0.18,
    capexAsPercentRevenue: 0.05,
    wacc: 0.115,
    terminalGrowth: 0.04,
    taxRate: 0.25,
    dso: 55,
    dio: 45,
    dpo: 40,
    baseDebt: 1000,
    baseCash: 200,
  };

  const bankingBaseline: BankingModelDrivers = {
    baseAdvancesCr: 1500000,
    baseDepositsCr: 1800000,
    baseNetWorthCr: 250000,
    sharesOutstandingCr: 750,
    advancesGrowthRate: 0.14,
    nim: 0.038,
    costToIncomeRatio: 0.42,
    creditCost: 0.006,
    sustainableRoe: 0.165,
    costOfEquity: 0.125,
    terminalGrowth: 0.045,
  };

  describe("Sector detection", () => {
    it("correctly identifies BFSI and commercial bank sectors", () => {
      expect(isBfsiSector("commercial_banks")).toBe(true);
      expect(isBfsiSector("nbfc")).toBe(true);
      expect(isBfsiSector("bfsi")).toBe(true);
      expect(isBfsiSector("financial_services")).toBe(true);
      expect(isBfsiSector("industrial")).toBe(false);
      expect(isBfsiSector("consumer_durables")).toBe(false);
      expect(isBfsiSector(undefined)).toBe(false);
    });
  });

  describe("Corporate 3-Statement DCF What-If", () => {
    it("calculates accurate target price revision when revenue growth and margin improve", () => {
      const output = runWhatIfScenario({
        ticker: "TATASTEEL",
        sector: "industrial",
        baselineCorporateDrivers: corporateBaseline,
        deltas: {
          revenueGrowthRateDelta: 0.02, // +200 bps
          ebitdaMarginDelta: 0.015,     // +150 bps
        },
      });

      expect(output.ticker).toBe("TATASTEEL");
      expect(output.engineUsed).toBe("three_statement_dcf");
      expect(output.baseline.targetPrice).toBeGreaterThan(0);
      expect(output.revised.targetPrice).toBeGreaterThan(output.baseline.targetPrice);
      expect(output.comparison.targetPriceDelta).toBeGreaterThan(0);
      expect(output.comparison.isAccretive).toBe(true);
      expect(output.arithmeticAudit.stepLog.length).toBeGreaterThan(0);
    });

    it("higher WACC strictly lowers target price (discount rate stress test)", () => {
      const output = runWhatIfScenario({
        ticker: "TATASTEEL",
        sector: "industrial",
        baselineCorporateDrivers: corporateBaseline,
        deltas: {
          waccDelta: 0.015, // +150 bps discount rate stress
        },
      });

      expect(output.revised.targetPrice).toBeLessThan(output.baseline.targetPrice);
      expect(output.comparison.targetPriceDelta).toBeLessThan(0);
      expect(output.comparison.isAccretive).toBe(false);
    });

    it("fails closed when baseline drivers are missing for corporate sector", () => {
      expect(() => {
        runWhatIfScenario({
          ticker: "TATASTEEL",
          sector: "industrial",
          deltas: { revenueGrowthRateDelta: 0.01 },
        });
      }).toThrow(/Corporate baseline drivers are required/);
    });
  });

  describe("Banking / BFSI Valuation What-If", () => {
    it("calculates target price diff for NIM expansion and credit cost improvement", () => {
      const output = runWhatIfScenario({
        ticker: "HDFCBANK",
        sector: "commercial_banks",
        baselineBankingDrivers: bankingBaseline,
        deltas: {
          nimDelta: 0.002,       // +20 bps NIM
          creditCostDelta: -0.001, // -10 bps credit cost
          roeDelta: 0.01,        // +100 bps RoE
        },
      });

      expect(output.ticker).toBe("HDFCBANK");
      expect(output.engineUsed).toBe("banking_valuation");
      expect(output.baseline.targetPrice).toBeGreaterThan(0);
      expect(output.revised.targetPrice).toBeGreaterThan(output.baseline.targetPrice);
      expect(output.baseline.multipleName).toBe("P/BV (Target)");
      expect(output.comparison.impliedMultipleDelta).toBeGreaterThanOrEqual(0);
      expect(output.comparison.isAccretive).toBe(true);
    });

    it("higher cost of equity (Ke) strictly lowers P/BV and target price", () => {
      const output = runWhatIfScenario({
        ticker: "HDFCBANK",
        sector: "commercial_banks",
        baselineBankingDrivers: bankingBaseline,
        deltas: {
          costOfEquityDelta: 0.01, // +100 bps Ke stress
        },
      });

      expect(output.revised.targetPrice).toBeLessThan(output.baseline.targetPrice);
      expect(output.comparison.targetPriceDelta).toBeLessThan(0);
      expect(output.comparison.impliedMultipleDelta).toBeLessThan(0);
    });

    it("fails closed when baseline banking drivers are missing for BFSI sector", () => {
      expect(() => {
        runWhatIfScenario({
          ticker: "HDFCBANK",
          sector: "commercial_banks",
          deltas: { nimDelta: 0.001 },
        });
      }).toThrow(/Banking baseline drivers are required/);
    });
  });
});
