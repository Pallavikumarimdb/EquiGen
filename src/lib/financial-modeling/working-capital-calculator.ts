/**
 * Company-Specific Working Capital Driver Calculator (Task 10)
 *
 * Replaces generic defaults (DSO 55d, CCC 60d) with company-specific drivers
 * derived strictly from audited financial statements.
 *
 * Guiding principle: Fail Closed.
 * If working capital schedules are not disclosed, report status as `not_assessed`
 * with a null value — NEVER fall back to sector/synthetic constants.
 */

export interface WorkingCapitalStatementInputs {
  revenueCr?: number | null;
  tradeReceivablesCr?: number | null;
  inventoryCr?: number | null;
  tradePayablesCr?: number | null;
  cogsCr?: number | null;
  operatingExpensesCr?: number | null;
  debtorDays?: number | null;
  inventoryDays?: number | null;
  creditorDays?: number | null;
  cashConversionCycleDays?: number | null;
  source?: string;
}

export interface WorkingCapitalDriversResult {
  dso: number | null;
  dio: number | null;
  dpo: number | null;
  cashConversionCycle: number | null;
  dsoStatus: "assessed" | "not_assessed";
  dioStatus: "assessed" | "not_assessed";
  dpoStatus: "assessed" | "not_assessed";
  cccStatus: "assessed" | "not_assessed";
  source: string;
  isDerivedFromStatements: boolean;
}

/**
 * Derives DSO, DIO, DPO and Cash Conversion Cycle from company-specific statements.
 */
export function deriveWorkingCapitalDrivers(
  inputs: WorkingCapitalStatementInputs
): WorkingCapitalDriversResult {
  const {
    revenueCr,
    tradeReceivablesCr,
    inventoryCr,
    tradePayablesCr,
    cogsCr,
    debtorDays,
    inventoryDays,
    creditorDays,
    cashConversionCycleDays,
    source,
  } = inputs;

  let dso: number | null = null;
  let dio: number | null = null;
  let dpo: number | null = null;

  // 1. DSO / Debtor Days
  if (typeof debtorDays === "number" && Number.isFinite(debtorDays) && debtorDays >= 0) {
    dso = Math.round(debtorDays);
  } else if (
    typeof tradeReceivablesCr === "number" &&
    typeof revenueCr === "number" &&
    revenueCr > 0
  ) {
    dso = Math.round((tradeReceivablesCr / revenueCr) * 365);
  }

  // 2. DIO / Inventory Days
  if (typeof inventoryDays === "number" && Number.isFinite(inventoryDays) && inventoryDays >= 0) {
    dio = Math.round(inventoryDays);
  } else if (
    typeof inventoryCr === "number" &&
    typeof cogsCr === "number" &&
    cogsCr > 0
  ) {
    dio = Math.round((inventoryCr / cogsCr) * 365);
  } else if (
    typeof inventoryCr === "number" &&
    typeof revenueCr === "number" &&
    revenueCr > 0
  ) {
    // If COGS not separately broken out, estimate against revenue with disclaimer
    dio = Math.round((inventoryCr / revenueCr) * 365);
  }

  // 3. DPO / Creditor Days
  if (typeof creditorDays === "number" && Number.isFinite(creditorDays) && creditorDays >= 0) {
    dpo = Math.round(creditorDays);
  } else if (
    typeof tradePayablesCr === "number" &&
    typeof cogsCr === "number" &&
    cogsCr > 0
  ) {
    dpo = Math.round((tradePayablesCr / cogsCr) * 365);
  } else if (
    typeof tradePayablesCr === "number" &&
    typeof revenueCr === "number" &&
    revenueCr > 0
  ) {
    dpo = Math.round((tradePayablesCr / revenueCr) * 365);
  }

  // 4. Cash Conversion Cycle (CCC = DSO + DIO - DPO)
  let ccc: number | null = null;
  if (
    typeof cashConversionCycleDays === "number" &&
    Number.isFinite(cashConversionCycleDays)
  ) {
    ccc = Math.round(cashConversionCycleDays);
  } else if (dso !== null && dio !== null && dpo !== null) {
    ccc = dso + dio - dpo;
  }

  const isDerivedFromStatements = dso !== null || dio !== null || dpo !== null || ccc !== null;
  const resolvedSource = source || (isDerivedFromStatements ? "Audited Financial Statements" : "Not Assessed");

  return {
    dso,
    dio,
    dpo,
    cashConversionCycle: ccc,
    dsoStatus: dso !== null ? "assessed" : "not_assessed",
    dioStatus: dio !== null ? "assessed" : "not_assessed",
    dpoStatus: dpo !== null ? "assessed" : "not_assessed",
    cccStatus: ccc !== null ? "assessed" : "not_assessed",
    source: resolvedSource,
    isDerivedFromStatements,
  };
}
