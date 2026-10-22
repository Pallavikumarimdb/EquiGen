/**
 * Excel Round-Trip Importer & Model Driver Diff Validator — planv1.md (Week 10: Task W10-1)
 *
 * Enables institutional equity research analysts to export an Excel financial model,
 * edit drivers in Excel, and re-import with strict sanity validation, formula preservation,
 * field-level diff calculation, and automated Target Price what-if simulation.
 */

import ExcelJS from "exceljs";
import {
  runThreeStatementModel,
  ThreeStatementDrivers,
} from "../financial-modeling/three-statement-engine";
import { calculateBankingValuation, BankingValuationDrivers } from "../financial-modeling/banking-valuation-engine";

export interface DriverDiff {
  field: string;
  label: string;
  oldValue: number | string;
  newValue: number | string;
  delta: number | null;
  percentChange: number | null;
  unit: string;
}

export interface ExcelImportValidationError {
  field: string;
  value: unknown;
  message: string;
}

export interface ExcelImportResult {
  success: boolean;
  validationErrors: ExcelImportValidationError[];
  diffs: DriverDiff[];
  updatedDrivers: Partial<ThreeStatementDrivers> & {
    rf?: number;
    beta?: number;
    erp?: number;
    weightEquity?: number;
    // Banking drivers
    nim?: number;
    creditCost?: number;
    targetRoe?: number;
    costOfEquity?: number;
  };
  valuationImpact?: {
    engine: "three_statement_dcf" | "banking_residual_income";
    oldTargetPrice: number;
    newTargetPrice: number;
    targetPriceDelta: number;
    targetPriceChangePct: number;
    oldEnterpriseValue?: number;
    newEnterpriseValue?: number;
  };
}

/**
 * Extracts a numeric or string value from an ExcelJS cell.
 */
function extractCellValue(cell: ExcelJS.Cell): number | string | null {
  const raw = cell.value;
  if (raw == null) return null;

  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    // Handle percentages like "12.5%" or "8%"
    if (trimmed.endsWith("%")) {
      const parsed = parseFloat(trimmed.slice(0, -1));
      return isNaN(parsed) ? trimmed : parsed / 100;
    }
    const num = parseFloat(trimmed.replace(/,/g, ""));
    return isNaN(num) ? trimmed : num;
  }
  if (typeof raw === "object") {
    // ExcelJS formula result: { formula: '...', result: 0.12 }
    if ("result" in raw && raw.result != null) {
      if (typeof raw.result === "number") return raw.result;
      if (typeof raw.result === "string") {
        const num = parseFloat(raw.result.replace(/,/g, ""));
        return isNaN(num) ? raw.result : num;
      }
    }
  }

  return null;
}

/**
 * Parse an Excel workbook buffer and validate driver updates against the original baseline.
 */
export async function parseAndValidateExcelDrivers(
  buffer: Buffer | ArrayBuffer,
  originalDrivers?: ThreeStatementDrivers,
  sector: "industrial" | "banking" | "nbfc" = "industrial"
): Promise<ExcelImportResult> {
  const workbook = new ExcelJS.Workbook();
  const nodeBuf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  await workbook.xlsx.load(nodeBuf as unknown as Parameters<typeof workbook.xlsx.load>[0]);

  // 1. Locate Assumptions sheet
  let assumpSheet = workbook.getWorksheet("Assumptions") || workbook.getWorksheet("ASSUMPTIONS");
  if (!assumpSheet) {
    // Search case-insensitively
    assumpSheet = workbook.worksheets.find(
      (ws) => ws.name.toLowerCase().includes("assump") || ws.name.toLowerCase().includes("driver")
    ) || workbook.worksheets[0];
  }

  if (!assumpSheet) {
    return {
      success: false,
      validationErrors: [{ field: "sheet", value: null, message: "No Assumptions or Drivers worksheet found in workbook." }],
      diffs: [],
      updatedDrivers: {},
    };
  }

  const rawExtracted: Record<string, number | string> = {};

  // 2. Scan rows for Identifier (Column B) and Value (Column C)
  assumpSheet.eachRow({ includeEmpty: false }, (row) => {
    const idCell = row.getCell(2); // Col B
    const valCell = row.getCell(3); // Col C

    const identifier = typeof idCell.value === "string" ? idCell.value.trim().toLowerCase() : null;
    if (identifier) {
      const val = extractCellValue(valCell);
      if (val !== null) {
        rawExtracted[identifier] = val;
      }
    }
  });

  const validationErrors: ExcelImportValidationError[] = [];
  const updatedDrivers: ExcelImportResult["updatedDrivers"] = {};

  // Helper validator
  const requireBoundedNumber = (
    key: string,
    min: number,
    max: number,
    fieldLabel: string
  ): number | undefined => {
    if (rawExtracted[key] === undefined) return undefined;
    const v = rawExtracted[key];
    if (typeof v !== "number" || !isFinite(v)) {
      validationErrors.push({
        field: key,
        value: v,
        message: `${fieldLabel} must be a valid number.`,
      });
      return undefined;
    }
    if (v < min || v > max) {
      validationErrors.push({
        field: key,
        value: v,
        message: `${fieldLabel} (${v}) is outside allowable range [${min}, ${max}].`,
      });
      return undefined;
    }
    return v;
  };

  // 3. Validate and map standard drivers
  const volGrowth = requireBoundedNumber("vol_growth", -0.5, 1.0, "Volume Growth Rate");
  const pricingGrowth = requireBoundedNumber("pricing_growth", -0.5, 1.0, "Pricing Growth Rate");
  const baseMargin = requireBoundedNumber("base_ebitda_margin", -0.9, 0.9, "Baseline EBITDA Margin");
  const regImpactBps = requireBoundedNumber("reg_impact_bps", -3000, 3000, "Regulatory Impact (bps)");
  const taxRate = requireBoundedNumber("tax_rate", 0.0, 0.6, "Corporate Tax Rate");
  const dso = requireBoundedNumber("dso", 0, 365, "Days Sales Outstanding");
  const dio = requireBoundedNumber("dio", 0, 365, "Days Inventory Outstanding");
  const dpo = requireBoundedNumber("dpo", 0, 365, "Days Payables Outstanding");
  const capexPct = requireBoundedNumber("capex_pct", 0.0, 0.5, "Capex as % of Revenue");
  const deprRate = requireBoundedNumber("depr_rate", 0.01, 0.5, "Depreciation Rate");
  const interestRate = requireBoundedNumber("interest_rate", 0.0, 0.4, "Interest Rate on Debt");
  const debtRepayRate = requireBoundedNumber("debt_repay_rate", 0.0, 1.0, "Debt Repayment Rate");
  const divPayout = requireBoundedNumber("div_payout", 0.0, 1.0, "Dividend Payout Ratio");
  const rf = requireBoundedNumber("rf", 0.01, 0.2, "Risk-Free Rate");
  const beta = requireBoundedNumber("beta", 0.05, 5.0, "Equity Beta");
  const erp = requireBoundedNumber("erp", 0.01, 0.2, "Equity Risk Premium");
  const weightEquity = requireBoundedNumber("weight_equity", 0.1, 1.0, "Weight of Equity");
  const terminalGrowth = requireBoundedNumber("terminal_growth", 0.0, 0.08, "Terminal Growth Rate");
  const sharesCr = requireBoundedNumber("shares_cr", 0.01, 100000, "Diluted Shares Outstanding (Cr)");

  // Banking specific identifiers if present
  const nim = requireBoundedNumber("nim", 0.005, 0.15, "Net Interest Margin");
  const creditCost = requireBoundedNumber("credit_cost", 0.0, 0.10, "Credit Cost");
  const targetRoe = requireBoundedNumber("target_roe", 0.01, 0.50, "Target ROE");
  const costOfEquity = requireBoundedNumber("cost_of_equity", 0.05, 0.30, "Cost of Equity");

  // Populate updatedDrivers
  if (volGrowth !== undefined) updatedDrivers.volumeGrowthRate = volGrowth;
  if (pricingGrowth !== undefined) updatedDrivers.pricingGrowthRate = pricingGrowth;
  if (baseMargin !== undefined) updatedDrivers.ebitdaMargin = baseMargin;
  if (regImpactBps !== undefined) updatedDrivers.regulatoryImpactBps = regImpactBps;
  if (taxRate !== undefined) updatedDrivers.taxRate = taxRate;
  if (dso !== undefined) updatedDrivers.dso = dso;
  if (dio !== undefined) updatedDrivers.dio = dio;
  if (dpo !== undefined) updatedDrivers.dpo = dpo;
  if (capexPct !== undefined) updatedDrivers.capexAsPercentRevenue = capexPct;
  if (deprRate !== undefined) updatedDrivers.depreciationRate = deprRate;
  if (interestRate !== undefined) updatedDrivers.interestRateOnDebt = interestRate;
  if (debtRepayRate !== undefined) updatedDrivers.debtRepaymentRate = debtRepayRate;
  if (divPayout !== undefined) updatedDrivers.dividendPayoutRatio = divPayout;
  if (terminalGrowth !== undefined) updatedDrivers.terminalGrowth = terminalGrowth;
  if (sharesCr !== undefined) updatedDrivers.sharesOutstandingCr = sharesCr;
  if (rf !== undefined) updatedDrivers.rf = rf;
  if (beta !== undefined) updatedDrivers.beta = beta;
  if (erp !== undefined) updatedDrivers.erp = erp;
  if (weightEquity !== undefined) updatedDrivers.weightEquity = weightEquity;

  if (nim !== undefined) updatedDrivers.nim = nim;
  if (creditCost !== undefined) updatedDrivers.creditCost = creditCost;
  if (targetRoe !== undefined) updatedDrivers.targetRoe = targetRoe;
  if (costOfEquity !== undefined) updatedDrivers.costOfEquity = costOfEquity;

  // Macro drivers
  const realGdp = requireBoundedNumber("real_gdp", -0.1, 0.2, "Real GDP Growth");
  const cpiInflation = requireBoundedNumber("cpi_inflation", 0.0, 0.3, "CPI Inflation");
  const linkageMode = rawExtracted["linkage_mode"];
  const gdpMultiple = requireBoundedNumber("gdp_multiple", 0.1, 5.0, "GDP Elasticity Multiple");
  const gdpSpreadBps = requireBoundedNumber("gdp_spread_bps", -2000, 2000, "GDP Alpha Spread Bps");

  if (realGdp !== undefined || cpiInflation !== undefined || linkageMode !== undefined) {
    updatedDrivers.macroDriver = {
      realGdpGrowth: realGdp,
      inflationRate: cpiInflation,
      linkageMode: typeof linkageMode === "string" && ["multiple", "spread", "independent"].includes(linkageMode)
        ? (linkageMode as "multiple" | "spread" | "independent")
        : undefined,
      gdpMultiple,
      gdpSpreadBps,
    };
  }

  // 4. Calculate Diffs
  const diffs: DriverDiff[] = [];
  const baseDrivers = originalDrivers || {
    baseRevenue: 10000,
    sharesOutstandingCr: 100,
    revenueGrowthRate: 0.12,
    volumeGrowthRate: 0.08,
    pricingGrowthRate: 0.04,
    ebitdaMargin: 0.18,
    regulatoryImpactBps: 0,
    taxRate: 0.25,
    dso: 60,
    dio: 45,
    dpo: 40,
    capexAsPercentRevenue: 0.05,
    depreciationRate: 0.09,
    interestRateOnDebt: 0.085,
    dividendPayoutRatio: 0.15,
    debtRepaymentRate: 0.1,
    wacc: 0.115,
    terminalGrowth: 0.04,
  };

  const checkDiff = (
    field: string,
    label: string,
    oldVal: number | string | undefined,
    newVal: number | string | undefined,
    unit: string
  ) => {
    if (newVal === undefined || oldVal === undefined) return;
    if (typeof oldVal === "number" && typeof newVal === "number") {
      const delta = newVal - oldVal;
      if (Math.abs(delta) > 0.0001) {
        const percentChange = oldVal !== 0 ? (delta / Math.abs(oldVal)) * 100 : null;
        diffs.push({
          field,
          label,
          oldValue: oldVal,
          newValue: newVal,
          delta,
          percentChange,
          unit,
        });
      }
    } else if (oldVal !== newVal) {
      diffs.push({
        field,
        label,
        oldValue: oldVal,
        newValue: newVal,
        delta: null,
        percentChange: null,
        unit,
      });
    }
  };

  checkDiff("volumeGrowthRate", "Volume Growth", baseDrivers.volumeGrowthRate, updatedDrivers.volumeGrowthRate, "%");
  checkDiff("pricingGrowthRate", "Pricing Growth", baseDrivers.pricingGrowthRate, updatedDrivers.pricingGrowthRate, "%");
  checkDiff("ebitdaMargin", "Baseline EBITDA Margin", baseDrivers.ebitdaMargin, updatedDrivers.ebitdaMargin, "%");
  checkDiff("regulatoryImpactBps", "Regulatory Shock", baseDrivers.regulatoryImpactBps, updatedDrivers.regulatoryImpactBps, "bps");
  checkDiff("taxRate", "Corporate Tax Rate", baseDrivers.taxRate, updatedDrivers.taxRate, "%");
  checkDiff("dso", "Days Sales Outstanding", baseDrivers.dso, updatedDrivers.dso, "d");
  checkDiff("dio", "Days Inventory Outstanding", baseDrivers.dio, updatedDrivers.dio, "d");
  checkDiff("dpo", "Days Payables Outstanding", baseDrivers.dpo, updatedDrivers.dpo, "d");
  checkDiff("capexAsPercentRevenue", "Capex as % Rev", baseDrivers.capexAsPercentRevenue, updatedDrivers.capexAsPercentRevenue, "%");
  checkDiff("terminalGrowth", "Terminal Growth Rate", baseDrivers.terminalGrowth, updatedDrivers.terminalGrowth, "%");
  checkDiff("sharesOutstandingCr", "Diluted Shares", baseDrivers.sharesOutstandingCr, updatedDrivers.sharesOutstandingCr, "Cr");

  // 5. Valuation What-If Simulation
  let valuationImpact: ExcelImportResult["valuationImpact"];
  if (validationErrors.length === 0) {
    if (sector === "banking" || sector === "nbfc") {
      const bankingDrivers: BankingValuationDrivers = {
        bookValuePerShare: 250,
        currentRoe: baseDrivers.ebitdaMargin || 0.15,
        targetRoe: updatedDrivers.targetRoe || 0.16,
        costOfEquity: updatedDrivers.costOfEquity || updatedDrivers.rf ? (updatedDrivers.rf || 0.07) + (updatedDrivers.beta || 1.0) * (updatedDrivers.erp || 0.055) : 0.12,
        terminalGrowth: updatedDrivers.terminalGrowth ?? baseDrivers.terminalGrowth ?? 0.05,
        nim: updatedDrivers.nim || 0.038,
        creditCost: updatedDrivers.creditCost || 0.008,
      };

      const baseVal = calculateBankingValuation(bankingDrivers);
      const newDrivers = {
        ...bankingDrivers,
        targetRoe: updatedDrivers.targetRoe ?? bankingDrivers.targetRoe,
        costOfEquity: updatedDrivers.costOfEquity ?? bankingDrivers.costOfEquity,
        terminalGrowth: updatedDrivers.terminalGrowth ?? bankingDrivers.terminalGrowth,
        nim: updatedDrivers.nim ?? bankingDrivers.nim,
        creditCost: updatedDrivers.creditCost ?? bankingDrivers.creditCost,
      };
      const revisedVal = calculateBankingValuation(newDrivers);

      const oldTp = baseVal.synthesis.targetPrice;
      const newTp = revisedVal.synthesis.targetPrice;
      const tpDelta = newTp - oldTp;

      valuationImpact = {
        engine: "banking_residual_income",
        oldTargetPrice: oldTp,
        newTargetPrice: newTp,
        targetPriceDelta: tpDelta,
        targetPriceChangePct: oldTp > 0 ? (tpDelta / oldTp) * 100 : 0,
      };
    } else {
      // Industrial / Consumer 3-Statement DCF
      // Derive active WACC if Ke components changed
      let revisedWacc = baseDrivers.wacc;
      if (updatedDrivers.rf !== undefined || updatedDrivers.beta !== undefined || updatedDrivers.erp !== undefined) {
        const activeRf = updatedDrivers.rf ?? 0.07;
        const activeBeta = updatedDrivers.beta ?? 1.15;
        const activeErp = updatedDrivers.erp ?? 0.055;
        const ke = activeRf + activeBeta * activeErp;
        const we = updatedDrivers.weightEquity ?? 0.85;
        const wd = 1 - we;
        const kd = (updatedDrivers.interestRateOnDebt ?? baseDrivers.interestRateOnDebt ?? 0.085) * (1 - (updatedDrivers.taxRate ?? baseDrivers.taxRate ?? 0.25));
        revisedWacc = ke * we + kd * wd;
      }

      // Compute active revenue growth rate
      const vol = updatedDrivers.volumeGrowthRate ?? baseDrivers.volumeGrowthRate ?? 0.08;
      const prc = updatedDrivers.pricingGrowthRate ?? baseDrivers.pricingGrowthRate ?? 0.04;
      const effectiveRevGrowth = (1 + vol) * (1 + prc) - 1;

      const mergedDrivers: ThreeStatementDrivers = {
        ...baseDrivers,
        ...updatedDrivers,
        revenueGrowthRate: effectiveRevGrowth,
        wacc: revisedWacc,
        ebitdaMargin: updatedDrivers.ebitdaMargin ?? baseDrivers.ebitdaMargin,
        terminalGrowth: updatedDrivers.terminalGrowth ?? baseDrivers.terminalGrowth,
        sharesOutstandingCr: updatedDrivers.sharesOutstandingCr ?? baseDrivers.sharesOutstandingCr,
      };

      const baseResult = runThreeStatementModel(baseDrivers);
      const newResult = runThreeStatementModel(mergedDrivers);

      const oldTp = baseResult.targetPrice;
      const newTp = newResult.targetPrice;
      const tpDelta = newTp - oldTp;

      valuationImpact = {
        engine: "three_statement_dcf",
        oldTargetPrice: oldTp,
        newTargetPrice: newTp,
        targetPriceDelta: tpDelta,
        targetPriceChangePct: oldTp > 0 ? (tpDelta / oldTp) * 100 : 0,
        oldEnterpriseValue: baseResult.enterpriseValue,
        newEnterpriseValue: newResult.enterpriseValue,
      };
    }
  }

  return {
    success: validationErrors.length === 0,
    validationErrors,
    diffs,
    updatedDrivers,
    valuationImpact,
  };
}
