/**
 * Excel Model Parser & Ingestion Engine
 * Specification Reference: planv3.specs.md (FR-1, AC-1, AC-2, AC-3)
 */

import crypto from "crypto";
import ExcelJS from "exceljs";
import {
  ParsedCell,
  CellRole,
  CellValue,
  ModelIngestionResult,
} from "../types.js";
import { CalculationEngine } from "../engine/calculation-engine.js";

export class ExcelModelParser {
  /**
   * Computes SHA-256 hash of workbook buffer (AC-1)
   */
  public static computeBufferHash(buffer: Buffer | Uint8Array): string {
    return crypto.createHash("sha256").update(buffer).digest("hex");
  }

  /**
   * Ingests and parses an Excel model from a buffer
   */
  public async parseWorkbook(
    buffer: Buffer | Uint8Array,
    fileName = "model.xlsx"
  ): Promise<{
    result: ModelIngestionResult;
    cells: Map<string, ParsedCell>;
    engine: CalculationEngine;
  }> {
    const contentHash = ExcelModelParser.computeBufferHash(buffer);
    const workbook = new ExcelJS.Workbook();
    const nodeBuf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);

    const unsupportedFeatures: string[] = [];

    // Macro detection
    if (fileName.toLowerCase().endsWith(".xlsm")) {
      unsupportedFeatures.push("Macros / VBA project detected (.xlsm)");
    }

    await workbook.xlsx.load(nodeBuf as unknown as Parameters<typeof workbook.xlsx.load>[0]);

    const cells = new Map<string, ParsedCell>();
    const sheetNames: string[] = [];

    let totalCells = 0;
    let formulaCells = 0;
    let driverCells = 0;
    let actualCells = 0;
    let outputCells = 0;

    // Detect external links and volatile functions across the entire workbook
    const VOLATILE_FNS = ["NOW", "TODAY", "RAND", "OFFSET", "INDIRECT"];

    workbook.eachSheet((worksheet) => {
      const sheetName = worksheet.name;
      sheetNames.push(sheetName);

      // Find period header rows (usually rows 1 to 5)
      const periodHeaders = new Map<number, string>(); // colIndex -> "FY24"
      for (let r = 1; r <= Math.min(6, worksheet.rowCount); r++) {
        const row = worksheet.getRow(r);
        row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
          const valStr = String(cell.value || "").trim();
          if (/^(FY\d{2,4}[AEF]?|CY\d{2,4}[AEF]?|Q[1-4]\s*FY\d{2,4}[AEF]?|\d{4}[AEF]?)/i.test(valStr)) {
            periodHeaders.set(colNumber, valStr.toUpperCase());
          }
        });
      }

      // Map row labels (usually column A or B)
      const rowLabels = new Map<number, string>();
      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        const cellA = row.getCell(1).value;
        const cellB = row.getCell(2).value;
        const label = (typeof cellA === "string" && cellA.trim())
          ? cellA.trim()
          : (typeof cellB === "string" && cellB.trim()) ? cellB.trim() : undefined;
        if (label) {
          rowLabels.set(rowNumber, label);
        }
      });

      // Parse individual cells
      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
          totalCells++;
          const colLetter = ExcelModelParser.colNumberToLetters(colNumber);
          const address = `${colLetter}${rowNumber}`;
          const fullAddress = `${sheetName}!${address}`;

          let value: CellValue = null;
          let cachedValue: CellValue | undefined = undefined;
          let formula: string | undefined = undefined;

          const raw = cell.value;
          if (raw != null) {
            if (typeof raw === "object" && "formula" in raw) {
              const formulaObj = raw as { formula: string; result?: unknown };
              formula = formulaObj.formula;
              formulaCells++;

              // Check external links
              if (formula.includes("[") && formula.includes("]")) {
                const extMatch = `External link detected in ${fullAddress}: =${formula}`;
                if (!unsupportedFeatures.includes(extMatch)) {
                  unsupportedFeatures.push(extMatch);
                }
              }

              // Check volatile functions
              for (const fn of VOLATILE_FNS) {
                if (new RegExp(`\\b${fn}\\s*\\(`, "i").test(formula)) {
                  const volMatch = `Volatile formula ${fn}() detected in ${fullAddress}`;
                  if (!unsupportedFeatures.includes(volMatch)) {
                    unsupportedFeatures.push(volMatch);
                  }
                }
              }

              if (formulaObj.result != null) {
                cachedValue = ExcelModelParser.normalizeRawValue(formulaObj.result);
                value = cachedValue;
              }
            } else {
              value = ExcelModelParser.normalizeRawValue(raw);
            }
          }

          const label = rowLabels.get(rowNumber);
          const period = periodHeaders.get(colNumber);

          // Classify cell role
          const role = ExcelModelParser.classifyCellRole(value, formula, period, label);

          if (role === "driver") driverCells++;
          else if (role === "actual") actualCells++;
          else if (role === "output") outputCells++;

          cells.set(fullAddress, {
            sheet: sheetName,
            address,
            fullAddress,
            row: rowNumber,
            col: colLetter,
            value,
            cachedValue,
            formula,
            role,
            label,
            period,
            dependencies: [],
            dependents: [],
          });
        });
      });
    });

    // Initialize calculation engine & run cycle check
    const engine = new CalculationEngine(cells);
    const cycles = engine.getCircularReferences();
    if (cycles.length > 0) {
      unsupportedFeatures.push(
        `Circular references detected: ${cycles.map((c) => c.join(" -> ")).join("; ")}`
      );
    }

    // Integrity check
    const integrityCheck = engine.runIntegrityCheck(0.01);

    const success = unsupportedFeatures.length === 0 && integrityCheck.passed;

    return {
      result: {
        success,
        contentHash,
        fileName,
        sheets: sheetNames,
        totalCells,
        formulaCells,
        driverCells,
        actualCells,
        outputCells,
        unsupportedFeatures,
        integrityCheck,
      },
      cells,
      engine,
    };
  }

  /**
   * Classify cell into Actual, Driver, Formula, Output, or Label
   */
  private static classifyCellRole(
    value: CellValue,
    formula?: string,
    period?: string,
    label?: string
  ): CellRole {
    if (typeof value === "string" && !formula && isNaN(Number(value))) {
      return "label";
    }

    const lowerLabel = (label || "").toLowerCase();
    const isValuationOutput =
      lowerLabel.includes("target price") ||
      lowerLabel.includes("fair value") ||
      lowerLabel.includes("intrinsic value") ||
      lowerLabel.includes("equity value per share") ||
      lowerLabel.includes("implied share price");

    if (isValuationOutput) {
      return "output";
    }

    if (formula) {
      // Key line item outputs
      if (
        lowerLabel.includes("pat") ||
        lowerLabel.includes("net profit") ||
        lowerLabel.includes("ebitda") ||
        lowerLabel.includes("revenue") ||
        lowerLabel.includes("sales") ||
        lowerLabel.includes("eps")
      ) {
        return "output";
      }
      return "formula";
    }

    // Hardcoded numeric cell
    if (typeof value === "number") {
      const isForecastPeriod = period && (period.includes("E") || period.includes("F"));
      const isActualPeriod = period && (period.includes("A") || (!period.includes("E") && !period.includes("F")));

      if (isForecastPeriod) {
        return "driver";
      }
      if (isActualPeriod) {
        return "actual";
      }

      // Default hardcoded numeric assumption in forecast rows
      if (
        lowerLabel.includes("growth") ||
        lowerLabel.includes("margin") ||
        lowerLabel.includes("capex") ||
        lowerLabel.includes("tax rate") ||
        lowerLabel.includes("wacc") ||
        lowerLabel.includes("cost of equity") ||
        lowerLabel.includes("terminal") ||
        lowerLabel.includes("days")
      ) {
        return "driver";
      }

      return "actual";
    }

    return value == null ? "empty" : "actual";
  }

  private static normalizeRawValue(raw: unknown): CellValue {
    if (raw == null) return null;
    if (typeof raw === "number") return raw;
    if (typeof raw === "boolean") return raw;
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (trimmed.endsWith("%")) {
        const p = parseFloat(trimmed.slice(0, -1));
        return isNaN(p) ? trimmed : p / 100;
      }
      const num = parseFloat(trimmed.replace(/,/g, ""));
      return isNaN(num) ? trimmed : num;
    }
    return String(raw);
  }

  private static colNumberToLetters(colNum: number): string {
    let temp = colNum;
    let letter = "";
    while (temp > 0) {
      const mod = (temp - 1) % 26;
      letter = String.fromCharCode(65 + mod) + letter;
      temp = Math.floor((temp - mod) / 26);
    }
    return letter;
  }
}
