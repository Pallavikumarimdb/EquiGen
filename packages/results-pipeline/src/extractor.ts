/**
 * Indian Quarterly Results Filing Extractor & Citation Linker
 * Specification Reference: planv3.specs.md (FR-3, AC-5, AC-6, AC-17)
 */

import {
  QuarterlyResultsEvent,
  ExtractedFinancialField,
  CoreFieldKey,
  ReportingBasis,
  FinancialUnit,
  Citation,
} from "./types.js";
import { BasisGuard } from "./basis-guard.js";
import { UnitNormalizer } from "./unit-normalizer.js";

export interface RawFilingInput {
  ticker: string;
  companyName: string;
  exchange: "BSE" | "NSE";
  filingDate: string;
  period: string; // e.g. "Q2 FY26"
  documentName: string;
  basis: ReportingBasis | "auto";
  unit: FinancialUnit | "auto";
  pageNo?: number;
  tableName?: string;
  rows: Array<{
    lineItem: string;
    value: number;
    rawText?: string;
  }>;
  sourceUrl?: string;
}

export class ResultsFilingExtractor {
  /**
   * Line Item matching patterns for Indian corporate filings
   */
  private static LINE_PATTERNS: Record<CoreFieldKey, RegExp[]> = {
    revenue: [
      /revenue\s+from\s+operations/i,
      /total\s+income\s+from\s+operations/i,
      /income\s+from\s+operations/i,
      /total\s+revenue/i,
      /sales\s+turnover/i,
    ],
    operatingProfit: [
      /operating\s+profit/i,
      /profit\s+before\s+finance\s+costs.*depreciation/i,
      /ebitda/i,
      /operating\s+ebitda/i,
    ],
    ebitda: [
      /ebitda/i,
      /operating\s+profit\s+before\s+working\s+capital/i,
    ],
    financeCost: [
      /finance\s+costs/i,
      /interest\s+expense/i,
      /finance\s+charges/i,
    ],
    depreciation: [
      /depreciation\s+and\s+amortisation/i,
      /depreciation/i,
    ],
    pbt: [
      /profit\s+before\s+tax/i,
      /profit\s+before\s+exceptional\s+items\s+and\s+tax/i,
    ],
    pat: [
      /net\s+profit\s+for\s+the\s+period/i,
      /profit\s+for\s+the\s+period/i,
      /profit\s+after\s+tax/i,
      /net\s+profit/i,
      /pat/i,
    ],
    eps: [
      /diluted\s+eps/i,
      /diluted\s+earnings\s+per\s+share/i,
      /earnings\s+per\s+share.*diluted/i,
      /basic\s+and\s+diluted\s+eps/i,
      /diluted\s+\(in\s*₹\)/i,
    ],
    otherIncome: [
      /other\s+income/i,
      /non-operating\s+income/i,
    ],
  };

  /**
   * Extracts structured quarterly results event with mandatory basis and citation tagging
   */
  public static extractFromFiling(input: RawFilingInput): QuarterlyResultsEvent {
    const id = `results_${input.ticker}_${input.period.replace(/\s+/g, "_")}_${Date.now()}`;
    const defaultPage = input.pageNo || 1;
    const defaultTable = input.tableName || "Statement of Unaudited Financial Results";

    // 1. Resolve and validate Reporting Basis (AC-5, AC-17)
    let resolvedBasis: ReportingBasis;
    if (input.basis === "auto") {
      const detected = BasisGuard.detectBasisFromText(defaultTable);
      if (detected.ambiguous || !detected.detected) {
        return {
          id,
          companyName: input.companyName,
          ticker: input.ticker,
          exchange: input.exchange,
          filingDate: input.filingDate,
          period: input.period,
          basis: "consolidated", // dummy fallback for container
          fields: {},
          status: "not_assessed",
          statusReason: detected.reason || "Ambiguous reporting basis in filing",
        };
      }
      resolvedBasis = detected.detected;
    } else {
      resolvedBasis = input.basis;
    }

    // 2. Resolve Unit
    let resolvedUnit: FinancialUnit = input.unit === "auto" ? "Crore" : input.unit;

    const fields: Record<string, ExtractedFinancialField> = {};

    // 3. Match rows against standard financial lines
    for (const row of input.rows) {
      const matchedKey = ResultsFilingExtractor.matchLineItem(row.lineItem);
      if (matchedKey && !fields[matchedKey]) {
        const isEps = matchedKey === "eps";
        const unitToUse: FinancialUnit = isEps ? "PerShare" : resolvedUnit;
        const normalizedCr = UnitNormalizer.toCrores(row.value, unitToUse);

        const citation: Citation = {
          document: input.documentName,
          page: defaultPage,
          table: defaultTable,
          row: row.lineItem,
          column: input.period,
          filingDate: input.filingDate,
          sourceUrl: input.sourceUrl,
        };

        fields[matchedKey] = {
          key: matchedKey,
          label: row.lineItem,
          rawValue: row.value,
          rawUnit: unitToUse,
          normalizedValueCr: normalizedCr,
          basis: resolvedBasis,
          period: input.period,
          citation,
        };
      }
    }

    // 4. Sanity check extracted figures (AC-17)
    const sanity = UnitNormalizer.auditSanity({
      revenue: fields.revenue?.normalizedValueCr,
      operatingProfit: fields.operatingProfit?.normalizedValueCr,
      pbt: fields.pbt?.normalizedValueCr,
      pat: fields.pat?.normalizedValueCr,
    });

    if (!sanity.valid) {
      return {
        id,
        companyName: input.companyName,
        ticker: input.ticker,
        exchange: input.exchange,
        filingDate: input.filingDate,
        period: input.period,
        basis: resolvedBasis,
        fields,
        status: "unit_mismatch",
        statusReason: sanity.errors.join("; "),
      };
    }

    return {
      id,
      companyName: input.companyName,
      ticker: input.ticker,
      exchange: input.exchange,
      filingDate: input.filingDate,
      period: input.period,
      basis: resolvedBasis,
      fields,
      status: "verified",
    };
  }

  private static matchLineItem(text: string): CoreFieldKey | null {
    for (const [key, patterns] of Object.entries(ResultsFilingExtractor.LINE_PATTERNS) as [CoreFieldKey, RegExp[]][]) {
      for (const pattern of patterns) {
        if (pattern.test(text)) {
          return key;
        }
      }
    }
    return null;
  }
}
