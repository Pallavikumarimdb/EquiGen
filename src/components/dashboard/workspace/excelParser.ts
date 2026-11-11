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
    // Formula cell: { formula: string, result?: string | number }
    if ("result" in rawVal || "formula" in rawVal) {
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
    let maxCol = 5;
    let maxRow = 1;

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > 500) return;
      if (rowNumber > maxRow) maxRow = rowNumber;

      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        if (colNumber > 26) return;
        if (colNumber > maxCol) maxCol = colNumber;
        const colLetter = colIdxToLetter(colNumber - 1);
        const coord = `${colLetter}${rowNumber}`;

        let val: string | number = "";
        let form: string | undefined = undefined;

        if (cell.value != null) {
          if (typeof cell.value === "number") {
            val = cell.value;
          } else if (typeof cell.value === "object" && ("result" in cell.value || "formula" in cell.value)) {
            const res = cell.value as { result?: unknown; formula?: unknown };
            if (typeof res.result === "number") {
              val = res.result;
            } else if (res.result != null) {
              val = String(res.result);
            }
            form = res.formula ? `=${String(res.formula)}` : undefined;
          } else {
            const extracted = extractCellValueAndFormula(cell.value);
            val = extracted.value === "—" ? "" : extracted.value;
            form = extracted.formula || undefined;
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

    const columns: string[] = [];
    for (let c = 0; c < maxCol; c++) {
      columns.push(colIdxToLetter(c));
    }

    parsedWb[worksheet.name] = {
      name: worksheet.name,
      columns,
      columnHeaders: {},
      data: sheetData,
      rowCount: Math.max(maxRow + 5, 25),
      colCount: columns.length,
      modifiedCount: 0,
    };
  });

  return parsedWb;
}

/**
 * Runtime type-guard verifying a parsed object is a valid ExcelWorkbookModel
 * (each sheet has a non-null `data` record and `columns` array, rather than `{ rows: [...] }`).
 */
export function isValidExcelWorkbookModel(
  value: unknown
): value is import("./financialModelData").ExcelWorkbookModel {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const sheets = Object.values(value as Record<string, unknown>);
  if (sheets.length === 0) return false;
  return sheets.every((sheet) => {
    if (!sheet || typeof sheet !== "object" || Array.isArray(sheet)) return false;
    const s = sheet as Record<string, unknown>;
    return (
      typeof s.data === "object" &&
      s.data !== null &&
      !Array.isArray(s.data) &&
      Array.isArray(s.columns)
    );
  });
}

/**
 * Parses an uploaded Excel workbook into both `SheetData` (diff viewer) and
 * `ExcelWorkbookModel` (interactive 2D grid), persists them under the proper
 * localStorage keys for `ticker`, and broadcasts `equigen:workspace-updated`.
 */
export async function persistUploadedExcelToWorkspace(
  ticker: string,
  file: File
): Promise<{
  parsedSheets: Record<string, SheetData>;
  gridModel: import("./financialModelData").ExcelWorkbookModel;
}> {
  const [parsedSheets, gridModel] = await Promise.all([
    parseExcelFileToSheets(file),
    parseExcelFileToWorkbookModel(file),
  ]);

  if (typeof window !== "undefined") {
    if (Object.keys(parsedSheets).length > 0) {
      localStorage.setItem(`equigen_workbook_${ticker}`, JSON.stringify(parsedSheets));
    }
    if (isValidExcelWorkbookModel(gridModel)) {
      localStorage.setItem(`equigen_excel_grid_${ticker}`, JSON.stringify(gridModel));
    }
    localStorage.setItem(
      `equigen_uploaded_excel_meta_${ticker}`,
      JSON.stringify({
        fileName: file.name,
        uploadedAt: new Date().toISOString(),
        sheetNames: Object.keys(gridModel),
      })
    );
    localStorage.setItem(`equigen_starter_template_${ticker}`, "custom_upload");
    window.dispatchEvent(new CustomEvent("equigen:workspace-updated"));
  }

  return { parsedSheets, gridModel };
}

