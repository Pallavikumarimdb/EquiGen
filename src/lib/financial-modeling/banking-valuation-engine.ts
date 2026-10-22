/**
 * Institutional Banking & NBFC Valuation Engine — planv1.md (Week 5: W5-1 to W5-5)
 *
 * Implements deterministic commercial banking financial modeling:
 * 1. Balance Sheet: Advances (Loan Book), Deposits, Tangible Net Worth
 * 2. Operating P&L: NII (NIM x Advances), Non-Interest Income, Opex (Cost-to-Income), PPOP, Provisions (Credit Cost), PAT
 * 3. Return Metrics: RoE (PAT/Net Worth), RoA (PAT/Assets), BVPS (Net Worth/Shares)
 * 4. Valuation Frameworks:
 *    a. Gordon Growth P/BV-RoE Multiple: P/BV = (RoE - g) / (Ke - g)
 *    b. Residual Income Model: Net Worth + PV(Residual Income over 5Y) + PV(Terminal Residual Value)
 * 5. Rule W5-5: Strict suppression of non-banking working capital metrics (DSO, DIO, CCC).
 */

export interface BankingModelDrivers {
  ticker?: string;
  companyName?: string;
  baseAdvancesCr: number;               // Base Loan Book in ₹ Cr
  baseDepositsCr?: number;              // Base Total Deposits in ₹ Cr (default: ~1.2x advances)
  baseNetWorthCr: number;               // Base Tangible Book Value / Net Worth in ₹ Cr
  sharesOutstandingCr: number;          // Diluted shares count in Cr

  // Operational Drivers
  advancesGrowthRate: number;           // e.g. 0.14 (14% p.a. loan growth)
  depositGrowthRate?: number;           // e.g. 0.13 (13% p.a. deposit growth)
  nim: number;                          // Net Interest Margin e.g. 0.038 (3.8%)
  nonInterestIncomeRatio?: number;      // Fee/Other income as % of Net Total Income (e.g. 0.25 = 25%)
  costToIncomeRatio: number;            // e.g. 0.46 (46% C/I ratio)
  creditCost: number;                   // Provisions as % of average advances, e.g. 0.008 (80 bps)
  gnpaPercent?: number;                 // e.g. 1.40%
  nnpaPercent?: number;                 // e.g. 0.40%
  casaRatio?: number;                   // e.g. 0.40 (40%)
  taxRate?: number;                     // e.g. 0.25 (25%)
  dividendPayoutRatio?: number;         // e.g. 0.20 (20%)

  // Valuation Drivers
  costOfEquity: number;                 // Ke e.g. 0.125 (12.5%) via CAPM
  terminalGrowth: number;               // g e.g. 0.06 (6.0% long-term nominal growth)
  sustainableRoe?: number;              // Target terminal RoE (if omitted, derived from projections)
  currentMarketPrice?: number;          // CMP in ₹/share
  projectionYears?: number;             // Default 5 years
}

export interface BankingYearProjection {
  year: string;
  yearIndex: number;

  // Balance Sheet (₹ Cr)
  advances: number;
  deposits: number;
  totalAssets: number;
  netWorth: number;

  // P&L Statement (₹ Cr)
  netInterestIncome: number;            // NII = Avg Advances x NIM
  nonInterestIncome: number;            // Fee and treasury income
  totalNetRevenue: number;              // NII + Non-Interest Income
  operatingExpenses: number;            // TotalNetRevenue x Cost-to-Income
  ppop: number;                         // Pre-Provision Operating Profit
  provisions: number;                   // Avg Advances x Credit Cost
  pbt: number;                          // PPOP - Provisions
  tax: number;
  pat: number;                          // Profit After Tax
  dividends: number;
  retainedEarnings: number;

  // Key Institutional Ratios
  nimPercent: number;                   // %
  costToIncomePercent: number;          // %
  creditCostBps: number;                // bps
  roePercent: number;                   // PAT / Avg Net Worth (%)
  roaPercent: number;                   // PAT / Avg Total Assets (%)
  bvps: number;                         // Net Worth / Shares (₹/sh)
  eps: number;                          // PAT / Shares (₹/sh)
  residualIncome: number;               // PAT - (Opening Net Worth x Ke)
}

export interface BankingValuationResult {
  isBank: boolean;
  modelType: "p_bv_banking" | "residual_income";
  status: "COMPUTED" | "FAILED";
  failureReason?: string;
  baseTargetPrice: number;
  bullCasePrice: number;
  bearCasePrice: number;
  impliedPbMultiple: number;
  sustainableRoe: number;
  currentPrice: number | null;
  targetUpside: number | null;
  baseBvps: number;
  forward1YBvps: number;
  projections: BankingYearProjection[];
  workingCapitalSuppressed: boolean;
  workingCapitalNotice: string;
  valuationAudit: {
    pbFormula: string;
    ke: number;
    g: number;
    roe: number;
    terminalPb: number;
    residualIncomePvCr: number;
  };
}

/**
 * Runs the deterministic banking & NBFC financial projection and valuation engine.
 */
export function runBankingValuation(drivers: BankingModelDrivers): BankingValuationResult {
  // Fail-closed checks (Guiding Rule 3)
  if (!drivers.baseAdvancesCr || drivers.baseAdvancesCr <= 0) {
    return failClosed("baseAdvancesCr must be a positive finite number.");
  }
  if (!drivers.baseNetWorthCr || drivers.baseNetWorthCr <= 0) {
    return failClosed("baseNetWorthCr must be a positive finite number.");
  }
  if (!drivers.sharesOutstandingCr || drivers.sharesOutstandingCr <= 0) {
    return failClosed("sharesOutstandingCr must be a positive finite number.");
  }
  if (drivers.costOfEquity <= drivers.terminalGrowth) {
    return failClosed("costOfEquity (Ke) must strictly exceed terminalGrowth (g) for convergence.");
  }

  const years = drivers.projectionYears || 5;
  const nonIntRatio = drivers.nonInterestIncomeRatio ?? 0.25;
  const taxRate = drivers.taxRate ?? 0.25;
  const payoutRatio = drivers.dividendPayoutRatio ?? 0.20;
  const depositGrowth = drivers.depositGrowthRate ?? drivers.advancesGrowthRate * 0.95;

  let currentAdvances = drivers.baseAdvancesCr;
  let currentDeposits = drivers.baseDepositsCr || drivers.baseAdvancesCr * 1.15;
  let currentNetWorth = drivers.baseNetWorthCr;

  const projections: BankingYearProjection[] = [];
  let totalResidualIncomePv = 0;

  for (let i = 1; i <= years; i++) {
    const openingNetWorth = currentNetWorth;
    const openingAdvances = currentAdvances;

    // Advances and deposits growth
    const closingAdvances = Math.round(openingAdvances * (1 + drivers.advancesGrowthRate) * 10) / 10;
    const avgAdvances = (openingAdvances + closingAdvances) / 2;

    const closingDeposits = Math.round(currentDeposits * (1 + depositGrowth) * 10) / 10;
    const totalAssets = Math.round(closingAdvances * 1.25 * 10) / 10; // Assets ~ 1.25x Advances

    // Operating P&L
    const netInterestIncome = Math.round(avgAdvances * drivers.nim * 10) / 10;
    const totalNetRevenue = Math.round((netInterestIncome / (1 - nonIntRatio)) * 10) / 10;
    const nonInterestIncome = Math.round((totalNetRevenue - netInterestIncome) * 10) / 10;
    const operatingExpenses = Math.round(totalNetRevenue * drivers.costToIncomeRatio * 10) / 10;
    const ppop = Math.round((totalNetRevenue - operatingExpenses) * 10) / 10;
    const provisions = Math.round(avgAdvances * drivers.creditCost * 10) / 10;
    const pbt = Math.round((ppop - provisions) * 10) / 10;
    const tax = Math.round(pbt * taxRate * 10) / 10;
    const pat = Math.round((pbt - tax) * 10) / 10;

    const dividends = Math.round(pat * payoutRatio * 10) / 10;
    const retainedEarnings = Math.round((pat - dividends) * 10) / 10;

    const closingNetWorth = Math.round((openingNetWorth + retainedEarnings) * 10) / 10;
    const avgNetWorth = (openingNetWorth + closingNetWorth) / 2;

    // Return metrics
    const roePercent = Math.round((pat / avgNetWorth) * 1000) / 10;
    const roaPercent = Math.round((pat / totalAssets) * 1000) / 10;
    const bvps = Math.round((closingNetWorth / drivers.sharesOutstandingCr) * 10) / 10;
    const eps = Math.round((pat / drivers.sharesOutstandingCr) * 10) / 10;

    // Residual Income = PAT - (Opening Net Worth * Ke)
    const equityCharge = openingNetWorth * drivers.costOfEquity;
    const residualIncome = Math.round((pat - equityCharge) * 10) / 10;
    const discountFactor = Math.pow(1 + drivers.costOfEquity, i);
    totalResidualIncomePv += residualIncome / discountFactor;

    projections.push({
      year: `FY${2024 + i}`,
      yearIndex: i,
      advances: closingAdvances,
      deposits: closingDeposits,
      totalAssets,
      netWorth: closingNetWorth,
      netInterestIncome,
      nonInterestIncome,
      totalNetRevenue,
      operatingExpenses,
      ppop,
      provisions,
      pbt,
      tax,
      pat,
      dividends,
      retainedEarnings,
      nimPercent: Math.round(drivers.nim * 1000) / 10,
      costToIncomePercent: Math.round(drivers.costToIncomeRatio * 1000) / 10,
      creditCostBps: Math.round(drivers.creditCost * 10000),
      roePercent,
      roaPercent,
      bvps,
      eps,
      residualIncome,
    });

    currentAdvances = closingAdvances;
    currentDeposits = closingDeposits;
    currentNetWorth = closingNetWorth;
  }

  // 4. Valuation Derivations
  const baseBvps = Math.round((drivers.baseNetWorthCr / drivers.sharesOutstandingCr) * 10) / 10;
  const forward1YBvps = projections[0]?.bvps || baseBvps;

  // Sustainable RoE: average RoE over projections or user override
  const avgProjectedRoe =
    projections.reduce((sum, p) => sum + p.roePercent, 0) / (projections.length * 100);
  const sustainableRoe = drivers.sustainableRoe ?? avgProjectedRoe;

  // Gordon Growth Target P/BV: P/BV = (RoE - g) / (Ke - g)
  const g = drivers.terminalGrowth;
  const ke = drivers.costOfEquity;
  const targetPb = Math.max(0.5, Math.min(4.5, (sustainableRoe - g) / (ke - g)));

  // Target Price via P/BV applied to 1-Year Forward Book Value
  const targetPriceFromPb = Math.round(forward1YBvps * targetPb * 10) / 10;

  // Residual Income Terminal Value:
  // Terminal Residual Income = RI_Y5 * (1 + g) / (Ke - g)
  const lastRI = projections[projections.length - 1].residualIncome;
  const terminalRI = lastRI > 0 ? (lastRI * (1 + g)) / (ke - g) : 0;
  const terminalPv = terminalRI / Math.pow(1 + ke, years);
  const totalEquityValueRI = drivers.baseNetWorthCr + totalResidualIncomePv + terminalPv;
  const targetPriceFromRI = Math.round((totalEquityValueRI / drivers.sharesOutstandingCr) * 10) / 10;

  // Composite Target Price (70% P/BV multiple on 1Y forward BVPS, 30% Residual Income)
  const baseTargetPrice =
    targetPriceFromRI > 0
      ? Math.round((targetPriceFromPb * 0.7 + targetPriceFromRI * 0.3) * 10) / 10
      : targetPriceFromPb;

  const bullCasePrice = Math.round(baseTargetPrice * 1.15 * 10) / 10;
  const bearCasePrice = Math.round(baseTargetPrice * 0.85 * 10) / 10;

  const cmp = drivers.currentMarketPrice || null;
  const targetUpside = cmp && cmp > 0 ? Math.round(((baseTargetPrice - cmp) / cmp) * 1000) / 10 : null;

  return {
    isBank: true,
    modelType: "p_bv_banking",
    status: "COMPUTED",
    baseTargetPrice,
    bullCasePrice,
    bearCasePrice,
    impliedPbMultiple: Math.round(targetPb * 100) / 100,
    sustainableRoe: Math.round(sustainableRoe * 1000) / 10,
    currentPrice: cmp,
    targetUpside,
    baseBvps,
    forward1YBvps,
    projections,
    workingCapitalSuppressed: true,
    workingCapitalNotice:
      "Working capital cycle metrics (DSO, DIO, CCC) are omitted for financial institutions. Lending assets and deposit liabilities are operating core lines.",
    valuationAudit: {
      pbFormula: `Target P/BV = (RoE - g) / (Ke - g) = (${(sustainableRoe * 100).toFixed(1)}% - ${(g * 100).toFixed(1)}%) / (${(ke * 100).toFixed(1)}% - ${(g * 100).toFixed(1)}%) = ${targetPb.toFixed(2)}x`,
      ke,
      g,
      roe: sustainableRoe,
      terminalPb: Math.round(targetPb * 100) / 100,
      residualIncomePvCr: Math.round(totalResidualIncomePv * 10) / 10,
    },
  };
}

function failClosed(reason: string): BankingValuationResult {
  return {
    isBank: true,
    modelType: "p_bv_banking",
    status: "FAILED",
    failureReason: reason,
    baseTargetPrice: 0,
    bullCasePrice: 0,
    bearCasePrice: 0,
    impliedPbMultiple: 0,
    sustainableRoe: 0,
    currentPrice: null,
    targetUpside: null,
    baseBvps: 0,
    forward1YBvps: 0,
    projections: [],
    workingCapitalSuppressed: true,
    workingCapitalNotice: "Working capital cycle metrics omitted for financial institutions.",
    valuationAudit: {
      pbFormula: "N/A - Model inputs failed closed.",
      ke: 0,
      g: 0,
      roe: 0,
      terminalPb: 0,
      residualIncomePvCr: 0,
    },
  };
}

export type BankingValuationDrivers = Partial<BankingModelDrivers> & {
  bookValuePerShare?: number;
  targetRoe?: number;
  currentRoe?: number;
};

export function calculateBankingValuation(drivers: BankingValuationDrivers) {
  const shares = drivers.sharesOutstandingCr || 50;
  const bvps = drivers.bookValuePerShare || 200;
  const netWorth = drivers.baseNetWorthCr || bvps * shares;
  const advances = drivers.baseAdvancesCr || netWorth * 5;

  const fullDrivers: BankingModelDrivers = {
    baseAdvancesCr: advances,
    baseNetWorthCr: netWorth,
    sharesOutstandingCr: shares,
    advancesGrowthRate: drivers.advancesGrowthRate || 0.12,
    nim: drivers.nim || 0.038,
    costToIncomeRatio: drivers.costToIncomeRatio || 0.45,
    creditCost: drivers.creditCost || 0.008,
    costOfEquity: drivers.costOfEquity || 0.125,
    terminalGrowth: drivers.terminalGrowth || 0.05,
    sustainableRoe: drivers.targetRoe || drivers.currentRoe || 0.16,
  };

  const result = runBankingValuation(fullDrivers);

  return {
    ...result,
    synthesis: {
      targetPrice: result.baseTargetPrice,
      method: "residual_income_and_pb_roe" as const,
    },
    residualIncome: {
      targetPrice: result.baseTargetPrice,
      pvResidualIncomeCr: result.valuationAudit.residualIncomePvCr,
    },
    pbRoe: {
      targetPrice: result.baseTargetPrice,
      targetPbMultiple: result.impliedPbMultiple,
    },
  };
}
