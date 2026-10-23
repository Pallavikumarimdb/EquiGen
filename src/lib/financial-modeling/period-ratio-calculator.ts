/**
 * Period Ratio Calculator
 *
 * Enforces calculation of P/E, EV/EBITDA, and ROE for each individual period
 * strictly from that specific period's own inputs (PAT, Equity, EBITDA, EV, Market Cap).
 *
 * Rules:
 * 1. Never copy current period's valuation multiples across historical columns.
 * 2. If a period lacks required inputs, output null / dash with the missing input named.
 * 3. Fail closed against unverified defaults or copy-pasting.
 */

export interface PeriodRatioInputs {
  period: string;
  pat?: number | null;
  equity?: number | null;
  ebitda?: number | null;
  marketCap?: number | null;
  enterpriseValue?: number | null;
  netDebt?: number | null;
  price?: number | null;
  sharesCr?: number | null;
}

export interface MetricOutput {
  value: number | null;
  displayText: string;
  missingInput?: string;
}

export interface PeriodRatiosResult {
  period: string;
  pe: MetricOutput;
  evEbitda: MetricOutput;
  roe: MetricOutput;
}

export function computePeriodRatios(inputs: PeriodRatioInputs): PeriodRatiosResult {
  const { period, pat, equity, ebitda, marketCap, enterpriseValue, netDebt, price, sharesCr } = inputs;

  // 1. P/E Calculation
  let peVal: number | null = null;
  let peMissing: string | undefined = undefined;

  const derivedMktCap = marketCap ?? (price != null && sharesCr != null && price > 0 && sharesCr > 0 ? price * sharesCr : null);

  if (pat != null && pat > 0 && derivedMktCap != null && derivedMktCap > 0) {
    peVal = derivedMktCap / pat;
  } else {
    if (derivedMktCap == null) peMissing = "Market Capitalisation";
    else if (pat == null || pat <= 0) peMissing = "Net Profit";
  }

  const pe: MetricOutput = {
    value: peVal,
    displayText: peVal != null ? `${peVal.toFixed(1)}x` : `— (${peMissing ?? "Inputs unavailable"})`,
    missingInput: peMissing,
  };

  // 2. ROE Calculation (Attributable PAT / Equity on same period)
  let roeVal: number | null = null;
  let roeMissing: string | undefined = undefined;

  if (pat != null && equity != null && equity > 0) {
    roeVal = (pat / equity) * 100;
  } else {
    if (equity == null || equity <= 0) roeMissing = "Shareholders' Equity";
    else if (pat == null) roeMissing = "Net Profit";
  }

  const roe: MetricOutput = {
    value: roeVal,
    displayText: roeVal != null ? `${roeVal.toFixed(1)}%` : `— (${roeMissing ?? "Inputs unavailable"})`,
    missingInput: roeMissing,
  };

  // 3. EV/EBITDA Calculation
  let evEbitdaVal: number | null = null;
  let evMissing: string | undefined = undefined;

  const derivedEv = enterpriseValue ?? (derivedMktCap != null && netDebt != null ? derivedMktCap + netDebt : null);

  if (ebitda != null && ebitda > 0 && derivedEv != null && derivedEv > 0) {
    evEbitdaVal = derivedEv / ebitda;
  } else {
    if (derivedEv == null) evMissing = "Enterprise Value";
    else if (ebitda == null || ebitda <= 0) evMissing = "EBITDA";
  }

  const evEbitda: MetricOutput = {
    value: evEbitdaVal,
    displayText: evEbitdaVal != null ? `${evEbitdaVal.toFixed(1)}x` : `— (${evMissing ?? "Inputs unavailable"})`,
    missingInput: evMissing,
  };

  return {
    period,
    pe,
    evEbitda,
    roe,
  };
}
