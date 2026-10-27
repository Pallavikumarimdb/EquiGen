/**
 * Excel Model Exporter with Highlighted Changes & Change Log Sheet
 * Specification Reference: planv3.specs.md (FR-9, AC-13)
 */

import ExcelJS from "exceljs";
import { ModelVersionCommit, ParsedCell } from "../types.js";

export class ExcelModelExporter {
  /**
   * Clones the original Excel workbook, updates modified driver cells and cached formulas,
   * highlights modified cells, and appends the "Change Log & Audit" worksheet.
   */
  public static async exportUpdatedWorkbook(
    originalBuffer: Buffer | Uint8Array,
    currentCells: Map<string, ParsedCell>,
    commit: ModelVersionCommit
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const nodeBuf = Buffer.isBuffer(originalBuffer) ? originalBuffer : Buffer.from(originalBuffer);
    await workbook.xlsx.load(nodeBuf as unknown as Parameters<typeof workbook.xlsx.load>[0]);

    // Build map of changed cells from diffSummary
    const changedCellMap = new Map<string, { oldValue: unknown; newValue: unknown }>();
    for (const diff of commit.diffSummary.cells) {
      changedCellMap.set(diff.address, {
        oldValue: diff.oldValue,
        newValue: diff.newValue,
      });
    }

    // Apply values to existing worksheets and highlight modified cells
    workbook.eachSheet((worksheet) => {
      const sheetName = worksheet.name;

      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
          const colLetter = ExcelModelExporter.colNumberToLetters(colNumber);
          const fullAddress = `${sheetName}!${colLetter}${rowNumber}`;

          const memoryCell = currentCells.get(fullAddress);
          if (memoryCell) {
            // If it's a formula, keep formula string and update cached result
            if (memoryCell.formula) {
              cell.value = {
                formula: memoryCell.formula,
                result: memoryCell.value as number,
              };
            } else {
              cell.value = memoryCell.value as ExcelJS.CellValue;
            }

            // Highlight modified driver cells with subtle yellow/amber fill and note
            if (changedCellMap.has(fullAddress)) {
              cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFFDF0CD" }, // Soft financial amber fill
              };
              cell.border = {
                top: { style: "thin", color: { argb: "FFD97706" } },
                bottom: { style: "thin", color: { argb: "FFD97706" } },
                left: { style: "thin", color: { argb: "FFD97706" } },
                right: { style: "thin", color: { argb: "FFD97706" } },
              };
            }
          }
        });
      });
    });

    // Append "Change Log & Audit" sheet (AC-13)
    const logSheetName = "Change Log & Audit";
    let logSheet = workbook.getWorksheet(logSheetName);
    if (!logSheet) {
      logSheet = workbook.addWorksheet(logSheetName);
    } else {
      workbook.removeWorksheet(logSheet.id);
      logSheet = workbook.addWorksheet(logSheetName);
    }

    // Title & Metadata
    logSheet.addRow(["EquiGen V3 — Audit Trail & Model Change Log"]);
    logSheet.getRow(1).font = { name: "Calibri", size: 16, bold: true, color: { argb: "FF0F172A" } };
    logSheet.addRow([]);

    logSheet.addRow(["Version:", commit.versionNumber]);
    logSheet.addRow(["Version ID:", commit.versionId]);
    logSheet.addRow(["Commit Message:", commit.message]);
    logSheet.addRow(["Author:", commit.author]);
    logSheet.addRow(["Reviewer:", commit.reviewer || "Solo Attestation"]);
    logSheet.addRow(["Committed At:", commit.timestamp]);
    logSheet.addRow(["Content Hash (SHA-256):", commit.contentHash]);
    logSheet.addRow([]);

    // Table Header
    const headerRow = logSheet.addRow([
      "Target Cell",
      "Metric / Label",
      "Role",
      "Old Value",
      "Committed Value",
      "Delta",
      "Delta %",
      "Rationale / Citations",
    ]);

    headerRow.eachCell((c) => {
      c.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      c.alignment = { vertical: "middle", horizontal: "center" };
    });

    for (const diff of commit.diffSummary.cells) {
      // Find matching proposal rationale if available
      const matchingProp = commit.acceptedProposals.find((p) => p.targetAddress === diff.address);
      const citationText = matchingProp?.citations?.length
        ? matchingProp.citations.map((c) => `${c.document}${c.page ? ` (p.${c.page})` : ""}`).join("; ")
        : "";
      const note = matchingProp ? `${matchingProp.rationale}${citationText ? ` [Source: ${citationText}]` : ""}` : "";

      logSheet.addRow([
        diff.address,
        diff.label || "-",
        diff.role.toUpperCase(),
        diff.oldValue,
        diff.newValue,
        diff.delta != null ? diff.delta : "-",
        diff.deltaPct != null ? `${diff.deltaPct.toFixed(2)}%` : "-",
        note,
      ]);
    }

    logSheet.columns = [
      { width: 18 },
      { width: 28 },
      { width: 12 },
      { width: 16 },
      { width: 18 },
      { width: 14 },
      { width: 14 },
      { width: 55 },
    ];

    const outBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(outBuffer);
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
