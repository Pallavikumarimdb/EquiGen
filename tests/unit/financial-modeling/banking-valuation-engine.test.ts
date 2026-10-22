import { describe, expect, it } from "vitest";
import {
  runBankingValuation,
  type BankingModelDrivers,
} from "@/lib/financial-modeling/banking-valuation-engine";

describe("W5-2, W5-3, W5-5: Banking & NBFC Valuation Engine v1", () => {
  const baseHdfcDrivers: BankingModelDrivers = {
    ticker: "HDFCBANK",
    companyName: "HDFC Bank Limited",
    baseAdvancesCr: 2500000,
    baseDepositsCr: 2400000,
    baseNetWorthCr: 450000,
    sharesOutstandingCr: 760,
    advancesGrowthRate: 0.13,
    nim: 0.036,
    nonInterestIncomeRatio: 0.28,
    costToIncomeRatio: 0.40,
    creditCost: 0.005, // 50 bps
    costOfEquity: 0.125, // 12.5%
    terminalGrowth: 0.06, // 6.0%
    sustainableRoe: 0.165, // 16.5%
    currentMarketPrice: 1720,
  };

  it("calculates dynamic P/BV and 1Y forward target price for a bank", () => {
    const res = runBankingValuation(baseHdfcDrivers);

    expect(res.status).toBe("COMPUTED");
    expect(res.isBank).toBe(true);
    expect(res.modelType).toBe("p_bv_banking");

    // (16.5% - 6%) / (12.5% - 6%) = 10.5% / 6.5% = ~1.61x
    expect(res.impliedPbMultiple).toBeCloseTo(1.61, 1);
    expect(res.baseTargetPrice).toBeGreaterThan(baseHdfcDrivers.currentMarketPrice! * 0.5);
    expect(res.projections).toHaveLength(5);

    // Verify 5-year balance sheet and P&L progression
    const y1 = res.projections[0];
    expect(y1.advances).toBeGreaterThan(baseHdfcDrivers.baseAdvancesCr);
    expect(y1.netInterestIncome).toBeGreaterThan(0);
    expect(y1.pat).toBeGreaterThan(0);
    expect(y1.roePercent).toBeGreaterThan(10);
  });

  it("demonstrates valuation sensitivity: higher RoE yields higher target multiple and price", () => {
    const lowRoeBank = runBankingValuation({
      ...baseHdfcDrivers,
      sustainableRoe: 0.12, // 12% RoE
    });

    const highRoeBank = runBankingValuation({
      ...baseHdfcDrivers,
      sustainableRoe: 0.18, // 18% RoE
    });

    expect(highRoeBank.impliedPbMultiple).toBeGreaterThan(lowRoeBank.impliedPbMultiple);
    expect(highRoeBank.baseTargetPrice).toBeGreaterThan(lowRoeBank.baseTargetPrice);
  });

  it("demonstrates credit cost sensitivity: lower provisions expand PAT and target price", () => {
    const stressedCreditBank = runBankingValuation({
      ...baseHdfcDrivers,
      creditCost: 0.015, // 150 bps credit cost
    });

    const cleanCreditBank = runBankingValuation({
      ...baseHdfcDrivers,
      creditCost: 0.004, // 40 bps credit cost
    });

    expect(cleanCreditBank.projections[0].pat).toBeGreaterThan(stressedCreditBank.projections[0].pat);
    expect(cleanCreditBank.baseTargetPrice).toBeGreaterThan(stressedCreditBank.baseTargetPrice);
  });

  it("strictly suppresses working-capital outputs (DSO, DIO, CCC) for financial institutions (W5-5)", () => {
    const res = runBankingValuation(baseHdfcDrivers);

    expect(res.workingCapitalSuppressed).toBe(true);
    expect(res.workingCapitalNotice).toContain("omitted for financial institutions");
  });

  it("fails closed without guessing when net worth or shares are invalid", () => {
    const invalidNetWorth = runBankingValuation({
      ...baseHdfcDrivers,
      baseNetWorthCr: 0,
    });
    expect(invalidNetWorth.status).toBe("FAILED");
    expect(invalidNetWorth.baseTargetPrice).toBe(0);

    const invalidShares = runBankingValuation({
      ...baseHdfcDrivers,
      sharesOutstandingCr: -5,
    });
    expect(invalidShares.status).toBe("FAILED");
    expect(invalidShares.baseTargetPrice).toBe(0);
  });

  it("fails closed when cost of equity does not exceed terminal growth", () => {
    const invalidConvergence = runBankingValuation({
      ...baseHdfcDrivers,
      costOfEquity: 0.05,
      terminalGrowth: 0.06, // g > Ke
    });
    expect(invalidConvergence.status).toBe("FAILED");
    expect(invalidConvergence.failureReason).toContain("strictly exceed");
  });
});
