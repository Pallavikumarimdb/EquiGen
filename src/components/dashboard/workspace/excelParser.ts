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

import {
  indexToExcelCol,
  excelColToIndex,
  parseExcelCoord,
  recalculateWorkbookFormulas,
  type ExcelCellBorders,
  type ExcelSheetChart,
} from "./financialModelData";
import {
  extractWorkbookVisualsFromBuffer,
  resolveExcelColor,
  resolveExcelBorderEdge,
  type ExcelColorInput,
} from "./excelOoxmlUtils";

function extractFillBgColor(fill: unknown, themePalette: string[]): string | undefined {
  if (!fill || typeof fill !== "object") return undefined;
  const f = fill as {
    type?: string;
    pattern?: string;
    fgColor?: ExcelColorInput;
    bgColor?: ExcelColorInput;
    stops?: Array<{ color?: ExcelColorInput }>;
  };
  if (f.type === "pattern") {
    if (f.pattern === "none") return undefined;
    return (
      resolveExcelColor(f.fgColor, themePalette) ||
      resolveExcelColor(f.bgColor, themePalette)
    );
  }
  if (f.type === "gradient" && Array.isArray(f.stops) && f.stops.length > 0) {
    return resolveExcelColor(f.stops[0]?.color, themePalette);
  }
  return undefined;
}

/**
 * Parses a user-uploaded Microsoft Excel (.xlsx / .xls) workbook into
 * EquiGen's full-fidelity multi-column 2D InteractiveExcelGrid model,
 * preserving OOXML theme/indexed/ARGB fills, fonts, borders, number formats,
 * merged ranges, embedded charts, and embedded images.
 */
export async function parseExcelFileToWorkbookModel(
  file: File
): Promise<import("./financialModelData").ExcelWorkbookModel> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = await file.arrayBuffer();
  const [_, visuals] = await Promise.all([
    wb.xlsx.load(arrayBuffer),
    extractWorkbookVisualsFromBuffer(arrayBuffer).catch(() => ({
      themePalette: undefined,
      chartsBySheetName: {} as Record<string, never[]>,
      imagesBySheetName: {} as Record<string, never[]>,
    })),
  ]);
  const themePalette = visuals.themePalette;

  const parsedWb: import("./financialModelData").ExcelWorkbookModel = {};

  wb.eachSheet((worksheet) => {
    const sheetData: Record<string, import("./financialModelData").ExcelCellData> = {};
    const rowHeights: Record<number, number> = {};
    const colMaxTextLen: Record<string, number> = {};
    let maxCol = 5;
    let maxRow = 1;

    // 1. Pre-index merged ranges so slave cells never duplicate master text
    const mergedMasters = new Map<string, { colSpan: number; rowSpan: number }>();
    const mergedSlaves = new Map<string, string>();
    const rawMerges = (worksheet.model as { merges?: unknown } | undefined)?.merges;
    if (Array.isArray(rawMerges)) {
      for (const rangeStr of rawMerges) {
        if (typeof rangeStr !== "string") continue;
        const parts = rangeStr.split(":");
        if (parts.length !== 2) continue;
        const start = parseExcelCoord(parts[0]);
        const end = parseExcelCoord(parts[1]);
        if (!start || !end) continue;

        const c1 = Math.min(excelColToIndex(start.col), excelColToIndex(end.col));
        const c2 = Math.max(excelColToIndex(start.col), excelColToIndex(end.col));
        const r1 = Math.min(start.row, end.row);
        const r2 = Math.max(start.row, end.row);
        if (c2 >= 26 || r2 > 500) continue;

        if (c2 + 1 > maxCol) maxCol = c2 + 1;
        if (r2 > maxRow) maxRow = r2;

        const masterCoord = `${indexToExcelCol(c1)}${r1}`;
        mergedMasters.set(masterCoord, {
          colSpan: c2 - c1 + 1,
          rowSpan: r2 - r1 + 1,
        });

        for (let r = r1; r <= r2; r++) {
          for (let c = c1; c <= c2; c++) {
            const coord = `${indexToExcelCol(c)}${r}`;
            if (coord !== masterCoord) {
              mergedSlaves.set(coord, masterCoord);
            }
          }
        }
      }
    }

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > 500) return;
      if (rowNumber > maxRow) maxRow = rowNumber;
      if (typeof row.height === "number" && row.height > 0) {
        rowHeights[rowNumber] = Math.min(180, Math.max(24, Math.round(row.height * 1.33)));
      }

      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        if (colNumber > 26) return;
        const colLetter = indexToExcelCol(colNumber - 1);
        const coord = `${colLetter}${rowNumber}`;

        // Detect ExcelJS master/slave merge even if worksheet.model.merges didn't list it
        const masterAddress = cell.isMerged && cell.master ? cell.master.address : undefined;
        const slaveOf =
          mergedSlaves.get(coord) ||
          (masterAddress && masterAddress !== cell.address ? masterAddress : undefined);
        if (slaveOf) {
          sheetData[coord] = {
            value: "",
            mergedInto: slaveOf,
          };
          return;
        }

        let val: string | number = "";
        let form: string | undefined = undefined;

        if (cell.value != null) {
          if (typeof cell.value === "number") {
            val = cell.value;
          } else if (
            typeof cell.value === "object" &&
            ("result" in cell.value || "formula" in cell.value)
          ) {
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

        // Fill (supports ARGB, OOXML theme + tint, indexed palette, gradient) & font metadata
        const bgColor =
          extractFillBgColor(cell.fill, themePalette || []) ||
          extractFillBgColor(row.fill, themePalette || []);
        const textColor = resolveExcelColor(
          cell.font?.color as ExcelColorInput | undefined,
          themePalette,
          { treatBlackAsUndefined: !bgColor }
        );

        // Cell borders (thin / medium / thick / double / dashed / dotted)
        const rawBorder = cell.border as
          | {
              top?: { style?: string; color?: ExcelColorInput };
              bottom?: { style?: string; color?: ExcelColorInput };
              left?: { style?: string; color?: ExcelColorInput };
              right?: { style?: string; color?: ExcelColorInput };
            }
          | undefined;
        let borders: ExcelCellBorders | undefined;
        if (rawBorder) {
          const top = resolveExcelBorderEdge(rawBorder.top, themePalette || []);
          const bottom = resolveExcelBorderEdge(rawBorder.bottom, themePalette || []);
          const left = resolveExcelBorderEdge(rawBorder.left, themePalette || []);
          const right = resolveExcelBorderEdge(rawBorder.right, themePalette || []);
          if (top || bottom || left || right) {
            borders = {
              ...(top ? { top } : {}),
              ...(bottom ? { bottom } : {}),
              ...(left ? { left } : {}),
              ...(right ? { right } : {}),
            };
          }
        }

        const mergeMeta = mergedMasters.get(coord);
        // Skip unstyled empty filler cells emitted when `includeEmpty: true`
        if (val === "" && !form && !bgColor && !borders && !mergeMeta) {
          return;
        }

        if (colNumber > maxCol) maxCol = colNumber;

        const rawAlign = cell.alignment?.horizontal;
        const align: "left" | "center" | "right" =
          rawAlign === "right" || rawAlign === "center" || rawAlign === "left"
            ? rawAlign
            : typeof val === "number"
            ? "right"
            : "left";

        if (!mergeMeta && val !== "") {
          const textLen = String(val).length;
          colMaxTextLen[colLetter] = Math.max(
            colMaxTextLen[colLetter] || 0,
            Math.min(textLen, 42)
          );
        }

        const numFmt =
          typeof cell.numFmt === "string" && cell.numFmt !== "General"
            ? cell.numFmt
            : undefined;
        const format =
          numFmt?.includes("%")
            ? "percent"
            : numFmt?.includes("₹") || numFmt?.includes("$")
            ? "currency"
            : typeof val === "number"
            ? "number"
            : undefined;

        sheetData[coord] = {
          value: val,
          formula: form,
          isBold: rowNumber === 1 || Boolean(cell.font?.bold),
          isItalic: Boolean(cell.font?.italic),
          align,
          format,
          numFmt,
          bgColor,
          textColor,
          ...(borders ? { borders } : {}),
          ...(cell.alignment?.wrapText ? { wrapText: true } : {}),
          ...(typeof cell.font?.size === "number" && cell.font.size !== 11
            ? { fontSize: cell.font.size }
            : {}),
          ...(mergeMeta && mergeMeta.colSpan > 1 ? { colSpan: mergeMeta.colSpan } : {}),
          ...(mergeMeta && mergeMeta.rowSpan > 1 ? { rowSpan: mergeMeta.rowSpan } : {}),
        };
      });
    });

    // Ensure every slave cell in worksheet.model.merges exists even if empty
    for (const [slaveCoord, masterCoord] of mergedSlaves.entries()) {
      if (!sheetData[slaveCoord]) {
        sheetData[slaveCoord] = { value: "", mergedInto: masterCoord };
      }
    }

    const columns: string[] = [];
    const colWidths: Record<string, number> = {};
    for (let c = 0; c < maxCol; c++) {
      const colLetter = indexToExcelCol(c);
      columns.push(colLetter);
      const wsColWidth = worksheet.getColumn(c + 1).width;
      if (typeof wsColWidth === "number" && wsColWidth > 0) {
        colWidths[colLetter] = Math.min(460, Math.max(84, Math.round(wsColWidth * 7.5 + 16)));
      } else {
        const approxChars = colMaxTextLen[colLetter] || (c === 0 ? 28 : 12);
        colWidths[colLetter] = Math.min(380, Math.max(105, Math.round(approxChars * 7.2 + 24)));
      }
    }

    const rawCharts = visuals.chartsBySheetName[worksheet.name] || [];
    const sheetCharts: ExcelSheetChart[] = rawCharts.map((ch, idx) => ({
      id: `ooxml-${worksheet.name}-${idx}`,
      title: ch.title,
      type: ch.type,
      anchorRow: ch.anchorRow,
      anchorCol: ch.anchorCol,
      series: ch.series,
    }));
    const sheetImages = visuals.imagesBySheetName[worksheet.name];

    parsedWb[worksheet.name] = {
      name: worksheet.name,
      columns,
      columnHeaders: {},
      data: sheetData,
      rowCount: Math.max(maxRow + 5, 25),
      colCount: columns.length,
      modifiedCount: 0,
      colWidths,
      ...(Object.keys(rowHeights).length > 0 ? { rowHeights } : {}),
      ...(sheetCharts.length > 0 ? { charts: sheetCharts } : {}),
      ...(sheetImages && sheetImages.length > 0 ? { images: sheetImages } : {}),
    };
  });

  return recalculateWorkbookFormulas(parsedWb);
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

