/**
 * Institutional Metric Definitions & Unified Valuation Calculus
 *
 * Enforces unified, canonical financial metric derivations across EquiGen:
 *
 * 1. Enterprise Value (EV):
 *    EV = Market Capitalisation + Total Debt (Borrowings) - Cash & Cash Equivalents
 *    Net Debt = Total Debt - Cash & Cash Equivalents
 *    EV = Market Capitalisation + Net Debt
 *
 * 2. EV / EBITDA:
 *    EV / Operating EBITDA (strictly using the unified Net Debt defined above, never gross debt).
 *
 * 3. Return on Equity (ROE):
 *    Attributable PAT / Shareholders' Equity (Ending Equity = Equity Share Capital + Other Equity/Reserves)
 *    evaluated strictly on the same reporting basis.
 *
 * 4. Cash Conversion (CFO / PAT):
 *    Operating Cash Flow / Profit After Tax. Never defaults or falls back to EBITDA margin.
 */

import { ForensicMetricStatus } from "@/types";

export interface EnterpriseValueInputs {
  marketCap: number;
  totalDebt: number; // Gross Borrowings
  cashAndEquivalents: number;
}

export interface EnterpriseValueResult {
  enterpriseValue: number;
  netDebt: number;
  components: {
    marketCap: number;
    totalDebt: number;
    cashAndEquivalents: number;
  };
}

export function calculateEnterpriseValue(inputs: EnterpriseValueInputs): EnterpriseValueResult {
  const { marketCap, totalDebt, cashAndEquivalents } = inputs;
  const netDebt = Math.round(totalDebt - cashAndEquivalents);
  const enterpriseValue = Math.round(marketCap + netDebt);

  return {
    enterpriseValue,
    netDebt,
    components: {
      marketCap,
      totalDebt,
      cashAndEquivalents,
    },
  };
}

export interface EvEbitdaInputs {
  enterpriseValue?: number | null;
  marketCap?: number | null;
  netDebt?: number | null;
  ebitda: number | null;
}

export interface EvEbitdaResult {
  value: number | null;
  displayText: string;
  netDebtUsed?: number | null;
}

export function calculateEvEbitda(inputs: EvEbitdaInputs): EvEbitdaResult {
  const { ebitda } = inputs;
  let ev = inputs.enterpriseValue;
  const netDebt = inputs.netDebt;

  if (ev == null && inputs.marketCap != null && netDebt != null) {
    ev = inputs.marketCap + netDebt;
  }

  if (ev == null || ebitda == null || ebitda <= 0) {
    return {
      value: null,
      displayText: "—",
      netDebtUsed: netDebt ?? null,
    };
  }

  const val = ev / ebitda;
  return {
    value: parseFloat(val.toFixed(2)),
    displayText: `${val.toFixed(1)}x`,
    netDebtUsed: netDebt ?? (inputs.marketCap != null ? Math.round(ev - inputs.marketCap) : undefined),
  };
}

export interface RoeInputs {
  pat: number | null;
  equity: number | null;
  basisMethod?: "ending_equity" | "average_equity";
}

export interface RoeResult {
  value: number | null;
  displayText: string;
  basisMethod: "ending_equity" | "average_equity";
  formula: string;
}

export function calculateInstitutionalRoe(inputs: RoeInputs): RoeResult {
  const { pat, equity, basisMethod = "ending_equity" } = inputs;
  const formula =
    basisMethod === "ending_equity"
      ? "PAT / Ending Equity (Equity Share Capital + Reserves & Surplus) on identical reporting basis"
      : "PAT / Average Equity ((Beginning Equity + Ending Equity) / 2) on identical reporting basis";

  if (pat == null || equity == null || equity <= 0) {
    return {
      value: null,
      displayText: "—",
      basisMethod,
      formula,
    };
  }

  const roeVal = (pat / equity) * 100;
  return {
    value: parseFloat(roeVal.toFixed(2)),
    displayText: `${roeVal.toFixed(1)}%`,
    basisMethod,
    formula,
  };
}

export interface CfoToPatInputs {
  cfo: number | null;
  pat: number | null;
}

export interface CfoToPatResult {
  ratio: number | null;
  status: ForensicMetricStatus;
  displayText: string;
  interpretation: string;
  reason?: string;
}

export function calculateCfoToPat(inputs: CfoToPatInputs): CfoToPatResult {
  const { cfo, pat } = inputs;

  if (cfo == null || pat == null || pat === 0 || isNaN(cfo) || isNaN(pat)) {
    return {
      ratio: null,
      status: "not_assessed",
      displayText: "—",
      interpretation: "Cash conversion not assessed: Operating Cash Flow or PAT is unavailable in filings.",
      reason: "Missing CFO or PAT",
    };
  }

  const ratio = cfo / pat;
  const formattedRatio = parseFloat(ratio.toFixed(2));
  let status: ForensicMetricStatus = "safe";
  let interpretation = `Healthy cash conversion — ${Math.round(ratio * 100)}% of reported PAT translated into operating cash flow.`;

  if (ratio < 0) {
    status = "alert";
    interpretation = "Severe earnings quality alert: Operating cash flow is negative despite positive reported PAT.";
  } else if (ratio < 0.7) {
    status = "caution";
    interpretation = `Accrual divergence (<0.7x): Only ${Math.round(ratio * 100)}% of reported PAT converted into cash from operations.`;
  }

  return {
    ratio: formattedRatio,
    status,
    displayText: `${formattedRatio.toFixed(2)}x`,
    interpretation,
  };
}
