import type { SheetData, SheetRow } from "./WorkbookDiffViewer";

/**
 * Extracts display string and formula safely from an ExcelJS cell value.
 * Prevents `[object Object]` rendering for formula or rich text cells.
 */
function extractCellValueAndFormula(rawVal: unknown): {
  value: string;
  formula: string;
} {
  if (rawVal == null) {
    return { value: "—", formula: "" };
  }

  if (typeof rawVal === "object") {
    // Formula cell: { formula: string, result: string | number }
    if ("result" in rawVal) {
      const resObj = rawVal as { result?: unknown; formula?: unknown };
      const valStr = resObj.result != null ? String(resObj.result).trim() : "—";
      const formStr = resObj.formula ? `=${String(resObj.formula)}` : "";
      return { value: valStr || "—", formula: formStr };
    }

    // Rich text cell: { richText: Array<{ text: string }> }
    if ("richText" in rawVal && Array.isArray((rawVal as { richText: unknown[] }).richText)) {
      const textArr = (rawVal as { richText: Array<{ text?: string }> }).richText;
      const combined = textArr.map((t) => t.text || "").join("").trim();
      return { value: combined || "—", formula: "" };
    }

    // Date object
    if (rawVal instanceof Date) {
      return {
        value: rawVal.toISOString().split("T")[0],
        formula: "",
      };
    }

    // Error cell: { error: string }
    if ("error" in rawVal) {
      return {
        value: String((rawVal as { error: unknown }).error),
        formula: "",
      };
    }

    // Plain text object wrapper: { text: string }
    if ("text" in rawVal) {
      return {
        value: String((rawVal as { text: unknown }).text).trim() || "—",
        formula: "",
      };
    }
  }

  const str = String(rawVal).trim();
  return { value: str || "—", formula: "" };
}

const MAX_PARSE_ROWS = 1000;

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
      if (rIdx > MAX_PARSE_ROWS) return; // Prevent memory exhaustion / UI hang

      const vals = (row.values || []) as unknown[];
      const cell1 = extractCellValueAndFormula(vals[1]);
      const cell2 = extractCellValueAndFormula(vals[2]);
      const cell3 = extractCellValueAndFormula(vals[3]);

      const metricVal =
        cell1.value !== "—"
          ? cell1.value
          : cell2.value !== "—"
          ? cell2.value
          : `Row ${rowNumber}`;

      const v1Val = cell2.value !== "—" ? cell2.value : "—";
      const v2Val = cell3.value !== "—" ? cell3.value : v1Val;

      const v1Formula = cell2.formula || `=A${rowNumber}`;
      const v2Formula = cell3.formula || v1Formula;

      const metricUpper = metricVal.toUpperCase();
      const isHeader =
        rowNumber === 1 ||
        metricUpper.includes("STATEMENT") ||
        metricUpper.includes("ASSUMPTIONS") ||
        metricUpper.includes("VALUATION") ||
        metricUpper.includes("SCHEDULE");

      sheetRows.push({
        rowNum: rIdx++,
        cellRef: `B${rowNumber}`,
        metric: metricVal,
        v1: v1Val,
        v2: v2Val,
        v1Formula,
        v2Formula,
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

function colIdxToLetter(idx: number): string {
  let temp = idx;
  let letter = "";
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
}

/**
 * Parses a user-uploaded Microsoft Excel (.xlsx / .xls) workbook into
 * EquiGen's full-fidelity multi-column 2D InteractiveExcelGrid model.
 */
export async function parseExcelFileToWorkbookModel(
  file: File
): Promise<import("./financialModelData").ExcelWorkbookModel> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = await file.arrayBuffer();
  await wb.xlsx.load(arrayBuffer);

  const parsedWb: import("./financialModelData").ExcelWorkbookModel = {};

  wb.eachSheet((worksheet) => {
    const sheetData: Record<string, import("./financialModelData").ExcelCellData> = {};
    const colsSet = new Set<string>();
    let maxRow = 1;

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > 500) return;
      if (rowNumber > maxRow) maxRow = rowNumber;

      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        if (colNumber > 26) return;
        const colLetter = colIdxToLetter(colNumber - 1);
        colsSet.add(colLetter);
        const coord = `${colLetter}${rowNumber}`;

        let val: string | number = "";
        let form: string | undefined = undefined;

        if (cell.value != null) {
          if (typeof cell.value === "object" && "result" in cell.value) {
            const res = cell.value as { result?: unknown; formula?: unknown };
            val = res.result != null ? String(res.result) : "";
            form = res.formula ? `=${String(res.formula)}` : undefined;
          } else if (typeof cell.value === "object" && "richText" in cell.value) {
            const rt = cell.value as { richText: Array<{ text?: string }> };
            val = rt.richText.map((t) => t.text || "").join("");
          } else if (typeof cell.value === "number") {
            val = cell.value;
          } else {
            val = String(cell.value);
          }
        }

        sheetData[coord] = {
          value: val,
          formula: form,
          isBold: rowNumber === 1 || Boolean(cell.font?.bold),
          align: typeof val === "number" ? "right" : "left",
        };
      });
    });

    const sortedCols = Array.from(colsSet).sort((a, b) => {
      const idxA = a.charCodeAt(0);
      const idxB = b.charCodeAt(0);
      return idxA - idxB;
    });

    if (sortedCols.length === 0) sortedCols.push("A", "B", "C", "D", "E");

    parsedWb[worksheet.name] = {
      name: worksheet.name,
      columns: sortedCols,
      columnHeaders: {},
      data: sheetData,
      rowCount: Math.max(maxRow + 5, 25),
      colCount: sortedCols.length,
      modifiedCount: 0,
    };
  });

  return parsedWb;
}

