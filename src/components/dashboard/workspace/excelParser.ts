import type { SheetData, SheetRow } from "./WorkbookDiffViewer";

/**
 * Parses a user-uploaded Microsoft Excel (.xlsx / .xls) workbook into
 * EquiGen's structured multi-sheet interactive workbook model.
 */
export async function parseExcelFileToSheets(
  file: File
): Promise<Record<string, SheetData>> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = await file.arrayBuffer();
  await wb.xlsx.load(arrayBuffer);

  const parsedSheets: Record<string, SheetData> = {};

  wb.eachSheet((worksheet) => {
    const sheetRows: SheetRow[] = [];
    let rIdx = 1;

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const vals = row.values as any[];
      const metricVal = vals[1] || vals[2] || `Row ${rowNumber}`;
      const v1Val = vals[2] != null ? String(vals[2]) : "—";
      const v2Val = vals[3] != null ? String(vals[3]) : v1Val;

      const isHeader =
        rowNumber === 1 ||
        String(metricVal).toUpperCase().includes("STATEMENT") ||
        String(metricVal).toUpperCase().includes("ASSUMPTIONS") ||
        String(metricVal).toUpperCase().includes("VALUATION") ||
        String(metricVal).toUpperCase().includes("SCHEDULE");

      sheetRows.push({
        rowNum: rIdx++,
        cellRef: `B${rowNumber}`,
        metric: String(metricVal),
        v1: v1Val,
        v2: v2Val,
        v1Formula: `=A${rowNumber}`,
        v2Formula: `=A${rowNumber}`,
        isHeader,
        hasChanged: false,
      });
    });

    if (sheetRows.length > 0) {
      parsedSheets[worksheet.name] = {
        rows: sheetRows,
        modifiedCount: 0,
      };
    }
  });

  return parsedSheets;
}
