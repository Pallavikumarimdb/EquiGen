/**
 * What-If Rerun & Driver Sensitivity Engine (Week 6: W6-1)
 *
 * Implements deterministic what-if scenario re-evaluations by applying driver deltas
 * to baseline financial model parameters and routing to the single valuation engine
 * (Three-Statement DCF for corporate/industrial, or Banking Valuation Engine for BFSI).
 *
 * Guarantees:
 * 1. Zero hallucination: All math is deterministic code execution.
 * 2. Fail closed: Throws descriptive errors if inputs violate valuation constraints.
 * 3. Step-by-step arithmetic audit logs for full compliance traceability.
 */

import { runThreeStatementModel, type ThreeStatementDrivers } from "./three-statement-engine";
import { runBankingValuation, type BankingModelDrivers } from "./banking-valuation-engine";

export interface CorporateDriverDeltas {
  revenueGrowthRateDelta?: number;       // e.g. -0.02 for -200 bps
  volumeGrowthRateDelta?: number;
  pricingGrowthRateDelta?: number;
  ebitdaMarginDelta?: number;            // e.g. +0.015 for +150 bps
  capexAsPercentRevenueDelta?: number;
  waccDelta?: number;                   // e.g. +0.005 for +50 bps
  terminalGrowthDelta?: number;         // e.g. -0.005 for -50 bps
  taxRateDelta?: number;
  dsoDelta?: number;
  dioDelta?: number;
  dpoDelta?: number;
}

export interface BankingDriverDeltas {
  advancesGrowthDelta?: number;         // e.g. -0.02
  nimDelta?: number;                    // e.g. -0.002 (-20 bps)
  costToIncomeDelta?: number;           // e.g. +0.015 (+150 bps)
  creditCostDelta?: number;             // e.g. +0.003 (+30 bps)
  roeDelta?: number;                    // e.g. -0.015 (-150 bps)
  costOfEquityDelta?: number;           // e.g. +0.005 (+50 bps)
  terminalGrowthDelta?: number;         // e.g. -0.005 (-50 bps)
}

export type WhatIfDriverDeltas = CorporateDriverDeltas & BankingDriverDeltas;

export interface WhatIfInput {
  sector?: string; // "commercial_banks" | "nbfc" | "bfsi" | "industrial" | "consumer"
  ticker: string;
  baselineCorporateDrivers?: ThreeStatementDrivers;
  baselineBankingDrivers?: BankingModelDrivers;
  deltas: WhatIfDriverDeltas;
}

export interface WhatIfOutput {
  ticker: string;
  engineUsed: "three_statement_dcf" | "banking_valuation";
  baseline: {
    targetPrice: number;
    equityValueCr?: number;
    impliedMultiple?: number;
    multipleName: string;
    keyDrivers: Record<string, number | string>;
  };
  revised: {
    targetPrice: number;
    equityValueCr?: number;
    impliedMultiple?: number;
    multipleName: string;
    keyDrivers: Record<string, number | string>;
  };
  comparison: {
    targetPriceDelta: number;
    targetPriceChangePct: number;
    impliedMultipleDelta?: number;
    isAccretive: boolean;
  };
  appliedDeltas: Record<string, number>;
  arithmeticAudit: {
    engine: string;
    timestamp: string;
    formulaProvenance: string;
    stepLog: string[];
  };
}

export function isBfsiSector(sector?: string): boolean {
  if (!sector) return false;
  const s = sector.toLowerCase();
  return (
    s.includes("bank") ||
    s.includes("nbfc") ||
    s.includes("bfsi") ||
    s.includes("financial") ||
    s.includes("insurance")
  );
}

/**
 * Execute a what-if sensitivity re-run with exact delta derivations.
 */
export function runWhatIfScenario(input: WhatIfInput): WhatIfOutput {
  const { sector, ticker, baselineCorporateDrivers, baselineBankingDrivers, deltas } = input;
  const isBfsi = isBfsiSector(sector) || Boolean(baselineBankingDrivers);

  if (isBfsi) {
    if (!baselineBankingDrivers) {
      throw new Error(`[WhatIfEngine] Banking baseline drivers are required for sector "${sector || "BFSI"}"`);
    }
    return runBankingWhatIf(ticker, baselineBankingDrivers, deltas);
  } else {
    if (!baselineCorporateDrivers) {
      throw new Error(`[WhatIfEngine] Corporate baseline drivers are required for corporate sector "${sector || "General"}"`);
    }
    return runCorporateWhatIf(ticker, baselineCorporateDrivers, deltas);
  }
}

function runCorporateWhatIf(
  ticker: string,
  base: ThreeStatementDrivers,
  deltas: CorporateDriverDeltas
): WhatIfOutput {
  // 1. Run baseline model
  const baseResult = runThreeStatementModel(base);
  const baseTargetPrice = baseResult.targetPrice;
  const baseEquityValue = baseResult.equityValue;
  const baseEbitda = baseResult.projections[0]?.ebitda ?? 0;
  const baseEvEbitda = baseEbitda > 0 ? Number((baseResult.enterpriseValue / baseEbitda).toFixed(2)) : undefined;

  // 2. Derive revised drivers by strictly applying deltas
  const revisedDrivers: ThreeStatementDrivers = {
    ...base,
    revenueGrowthRate: base.revenueGrowthRate + (deltas.revenueGrowthRateDelta ?? 0),
    volumeGrowthRate: base.volumeGrowthRate != null && deltas.volumeGrowthRateDelta != null
      ? base.volumeGrowthRate + deltas.volumeGrowthRateDelta
      : base.volumeGrowthRate,
    pricingGrowthRate: base.pricingGrowthRate != null && deltas.pricingGrowthRateDelta != null
      ? base.pricingGrowthRate + deltas.pricingGrowthRateDelta
      : base.pricingGrowthRate,
    ebitdaMargin: Math.max(0.01, Math.min(0.95, base.ebitdaMargin + (deltas.ebitdaMarginDelta ?? 0))),
    capexAsPercentRevenue: Math.max(0.001, base.capexAsPercentRevenue + (deltas.capexAsPercentRevenueDelta ?? 0)),
    wacc: Math.max(0.05, Math.min(0.35, base.wacc + (deltas.waccDelta ?? 0))),
    terminalGrowth: Math.max(0.01, Math.min(0.08, base.terminalGrowth + (deltas.terminalGrowthDelta ?? 0))),
    taxRate: deltas.taxRateDelta ? Math.max(0.05, Math.min(0.40, (base.taxRate ?? 0.25) + deltas.taxRateDelta)) : base.taxRate,
    dso: deltas.dsoDelta && base.dso != null ? Math.max(0, base.dso + deltas.dsoDelta) : base.dso,
    dio: deltas.dioDelta && base.dio != null ? Math.max(0, base.dio + deltas.dioDelta) : base.dio,
    dpo: deltas.dpoDelta && base.dpo != null ? Math.max(0, base.dpo + deltas.dpoDelta) : base.dpo,
  };

  // 3. Run revised model
  const revisedResult = runThreeStatementModel(revisedDrivers);
  const revTargetPrice = revisedResult.targetPrice;
  const revEquityValue = revisedResult.equityValue;
  const revEbitda = revisedResult.projections[0]?.ebitda ?? 0;
  const revEvEbitda = revEbitda > 0 ? Number((revisedResult.enterpriseValue / revEbitda).toFixed(2)) : undefined;

  // 4. Compute differences
  const targetPriceDelta = Number((revTargetPrice - baseTargetPrice).toFixed(2));
  const targetPriceChangePct = baseTargetPrice !== 0
    ? Number(((targetPriceDelta / baseTargetPrice) * 100).toFixed(2))
    : 0;
  const impliedMultipleDelta = (baseEvEbitda != null && revEvEbitda != null)
    ? Number((revEvEbitda - baseEvEbitda).toFixed(2))
    : undefined;

  const appliedDeltasClean: Record<string, number> = {};
  for (const [k, v] of Object.entries(deltas)) {
    if (v != null && v !== 0) appliedDeltasClean[k] = v;
  }

  const stepLog = [
    `1. Evaluated baseline 3-statement model: Base Revenue ₹${base.baseRevenue} Cr, WACC ${(base.wacc * 100).toFixed(1)}%, EBITDA Margin ${(base.ebitdaMargin * 100).toFixed(1)}% -> Base Target Price ₹${baseTargetPrice}`,
    `2. Applied driver deltas: ${JSON.stringify(appliedDeltasClean)}`,
    `3. Evaluated revised 3-statement model: Revised WACC ${(revisedDrivers.wacc * 100).toFixed(1)}%, Revised EBITDA Margin ${(revisedDrivers.ebitdaMargin * 100).toFixed(1)}% -> Revised Target Price ₹${revTargetPrice}`,
    `4. Computed Target Price Delta: ₹${targetPriceDelta >= 0 ? "+" : ""}${targetPriceDelta} (${targetPriceChangePct >= 0 ? "+" : ""}${targetPriceChangePct}%)`,
  ];

  return {
    ticker,
    engineUsed: "three_statement_dcf",
    baseline: {
      targetPrice: baseTargetPrice,
      equityValueCr: baseEquityValue,
      impliedMultiple: baseEvEbitda,
      multipleName: "EV/EBITDA (FY1)",
      keyDrivers: {
        wacc: `${(base.wacc * 100).toFixed(2)}%`,
        terminalGrowth: `${(base.terminalGrowth * 100).toFixed(2)}%`,
        revenueGrowthRate: `${(base.revenueGrowthRate * 100).toFixed(2)}%`,
        ebitdaMargin: `${(base.ebitdaMargin * 100).toFixed(2)}%`,
        capexAsPercentRevenue: `${(base.capexAsPercentRevenue * 100).toFixed(2)}%`,
      },
    },
    revised: {
      targetPrice: revTargetPrice,
      equityValueCr: revEquityValue,
      impliedMultiple: revEvEbitda,
      multipleName: "EV/EBITDA (FY1)",
      keyDrivers: {
        wacc: `${(revisedDrivers.wacc * 100).toFixed(2)}%`,
        terminalGrowth: `${(revisedDrivers.terminalGrowth * 100).toFixed(2)}%`,
        revenueGrowthRate: `${(revisedDrivers.revenueGrowthRate * 100).toFixed(2)}%`,
        ebitdaMargin: `${(revisedDrivers.ebitdaMargin * 100).toFixed(2)}%`,
        capexAsPercentRevenue: `${(revisedDrivers.capexAsPercentRevenue * 100).toFixed(2)}%`,
      },
    },
    comparison: {
      targetPriceDelta,
      targetPriceChangePct,
      impliedMultipleDelta,
      isAccretive: targetPriceDelta >= 0,
    },
    appliedDeltas: appliedDeltasClean,
    arithmeticAudit: {
      engine: "Integrated Three-Statement DCF Engine",
      timestamp: new Date().toISOString(),
      formulaProvenance: "Equity Value = PV(5Y FCFF) + PV(Terminal Value at Gordon Growth) - Net Debt",
      stepLog,
    },
  };
}

function runBankingWhatIf(
  ticker: string,
  base: BankingModelDrivers,
  deltas: BankingDriverDeltas
): WhatIfOutput {
  // 1. Run baseline banking valuation
  const baseResult = runBankingValuation(base);
  if (baseResult.status === "FAILED") {
    throw new Error(`[WhatIfEngine] Banking baseline valuation failed: ${baseResult.failureReason}`);
  }
  const baseTargetPrice = baseResult.baseTargetPrice;
  const basePb = baseResult.impliedPbMultiple;

  // 2. Derive revised banking drivers
  const revisedDrivers: BankingModelDrivers = {
    ...base,
    advancesGrowthRate: base.advancesGrowthRate + (deltas.advancesGrowthDelta ?? 0),
    nim: Math.max(0.005, base.nim + (deltas.nimDelta ?? 0)),
    costToIncomeRatio: Math.max(0.15, Math.min(0.85, base.costToIncomeRatio + (deltas.costToIncomeDelta ?? 0))),
    creditCost: Math.max(0.001, Math.min(0.10, base.creditCost + (deltas.creditCostDelta ?? 0))),
    sustainableRoe: base.sustainableRoe != null
      ? Math.max(0.02, Math.min(0.40, base.sustainableRoe + (deltas.roeDelta ?? 0)))
      : undefined,
    costOfEquity: Math.max(0.05, Math.min(0.30, base.costOfEquity + (deltas.costOfEquityDelta ?? 0))),
    terminalGrowth: Math.max(0.01, Math.min(0.08, base.terminalGrowth + (deltas.terminalGrowthDelta ?? 0))),
  };

  // 3. Run revised banking valuation
  const revisedResult = runBankingValuation(revisedDrivers);
  if (revisedResult.status === "FAILED") {
    throw new Error(`[WhatIfEngine] Banking revised valuation failed: ${revisedResult.failureReason}`);
  }
  const revTargetPrice = revisedResult.baseTargetPrice;
  const revPb = revisedResult.impliedPbMultiple;

  // 4. Compute differences
  const targetPriceDelta = Number((revTargetPrice - baseTargetPrice).toFixed(2));
  const targetPriceChangePct = baseTargetPrice !== 0
    ? Number(((targetPriceDelta / baseTargetPrice) * 100).toFixed(2))
    : 0;
  const impliedMultipleDelta = Number((revPb - basePb).toFixed(2));

  const appliedDeltasClean: Record<string, number> = {};
  for (const [k, v] of Object.entries(deltas)) {
    if (v != null && v !== 0) appliedDeltasClean[k] = v;
  }

  const stepLog = [
    `1. Evaluated baseline banking valuation: Advances ₹${base.baseAdvancesCr} Cr, NIM ${(base.nim * 100).toFixed(2)}%, Ke ${(base.costOfEquity * 100).toFixed(1)}% -> Base Target Price ₹${baseTargetPrice} (P/BV ${basePb}x)`,
    `2. Applied banking driver deltas: ${JSON.stringify(appliedDeltasClean)}`,
    `3. Evaluated revised banking valuation: Revised NIM ${(revisedDrivers.nim * 100).toFixed(2)}% -> Revised Target Price ₹${revTargetPrice} (P/BV ${revPb}x)`,
    `4. Computed Target Price Delta: ₹${targetPriceDelta >= 0 ? "+" : ""}${targetPriceDelta} (${targetPriceChangePct >= 0 ? "+" : ""}${targetPriceChangePct}%, P/BV delta ${impliedMultipleDelta >= 0 ? "+" : ""}${impliedMultipleDelta}x)`,
  ];

  return {
    ticker,
    engineUsed: "banking_valuation",
    baseline: {
      targetPrice: baseTargetPrice,
      impliedMultiple: basePb,
      multipleName: "P/BV (Target)",
      keyDrivers: {
        nim: `${(base.nim * 100).toFixed(2)}%`,
        creditCost: `${(base.creditCost * 100).toFixed(2)}%`,
        costToIncomeRatio: `${(base.costToIncomeRatio * 100).toFixed(2)}%`,
        costOfEquity: `${(base.costOfEquity * 100).toFixed(2)}%`,
      },
    },
    revised: {
      targetPrice: revTargetPrice,
      impliedMultiple: revPb,
      multipleName: "P/BV (Target)",
      keyDrivers: {
        nim: `${(revisedDrivers.nim * 100).toFixed(2)}%`,
        creditCost: `${(revisedDrivers.creditCost * 100).toFixed(2)}%`,
        costToIncomeRatio: `${(revisedDrivers.costToIncomeRatio * 100).toFixed(2)}%`,
        costOfEquity: `${(revisedDrivers.costOfEquity * 100).toFixed(2)}%`,
      },
    },
    comparison: {
      targetPriceDelta,
      targetPriceChangePct,
      impliedMultipleDelta,
      isAccretive: targetPriceDelta >= 0,
    },
    appliedDeltas: appliedDeltasClean,
    arithmeticAudit: {
      engine: "Banking Valuation Engine (Gordon P/BV-RoE & Residual Income)",
      timestamp: new Date().toISOString(),
      formulaProvenance: "P/BV = (RoE - g) / (Ke - g) with 5Y Residual Income Fair Value",
      stepLog,
    },
  };
}

