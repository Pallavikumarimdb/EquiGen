import { describe, it, expect, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import { parseExcelFileToWorkbookModel } from "@/components/dashboard/workspace/excelParser";
import {
  computeRangeStats,
  evaluateExcelFormula,
  recalculateWorkbookFormulas,
  normalizeWorkbookModel,
  getWorkbookStorageKey,
  normalizeWorkbookVersionKey,
  generateVersionedExcelWorkbook,
  indexToExcelCol,
  excelColToIndex,
  type ExcelWorkbookModel,
} from "@/components/dashboard/workspace/financialModelData";
import {
  getDefaultDocumentMarkdown,
  exportMarkdownToDocxBlob,
  extractTextFromDocxArrayBuffer,
  parseWordDocumentXmlToMarkdown,
} from "@/components/dashboard/workspace/docxHelpers";
import {
  getWorkspaceFileTree,
  saveWorkspaceTreeCustomization,
  resetWorkspaceStores,
} from "@/lib/workspace/workspaceManager";

describe("Native Excel Grid & Desktop Document Editor End-to-End", () => {
  beforeEach(() => {
    resetWorkspaceStores();
    if (typeof window !== "undefined") {
      localStorage.clear();
    }
  });

  it("parses merged cells without repeating slave text, and preserves fills, italics, colWidths & rowHeights", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Assumptions");
    ws.getColumn(1).width = 36;
    ws.getColumn(2).width = 16;
    ws.getRow(1).height = 24;

    ws.getCell("A1").value = "Operating & Valuation Assumptions";
    ws.getCell("A1").font = { bold: true };
    ws.mergeCells("A1:B1");

    ws.getCell("A2").value = "Yellow cells are intended for scenario edits";
    ws.getCell("A2").font = { italic: true };
    ws.mergeCells("A2:B2");

    ws.getCell("A4").value = "ARR Growth";
    ws.getCell("B4").value = 0.25;
    ws.getCell("B4").numFmt = "0.0%";
    ws.getCell("B4").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFEF3C7" },
    };

    const buf = await wb.xlsx.writeBuffer();
    const file = new File([buf], "Merged_Test_Model.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const parsed = await parseExcelFileToWorkbookModel(file);
    const sheet = parsed["Assumptions"];
    expect(sheet).toBeDefined();

    // Merged master cells get colSpan=2 and slave cells do not repeat text
    expect(sheet.data["A1"]?.value).toBe("Operating & Valuation Assumptions");
    expect(sheet.data["A1"]?.colSpan).toBe(2);
    expect(sheet.data["B1"]?.mergedInto).toBe("A1");
    expect(sheet.data["B1"]?.value).toBe("");

    expect(sheet.data["A2"]?.isItalic).toBe(true);
    expect(sheet.data["B2"]?.mergedInto).toBe("A2");
    expect(sheet.data["B2"]?.value).toBe("");

    // Custom colWidths & rowHeights preserved
    expect(sheet.colWidths?.["A"]).toBeGreaterThan(250);
    expect(sheet.colWidths?.["B"]).toBeLessThan(200);
    expect(sheet.rowHeights?.[1]).toBeGreaterThanOrEqual(30);

    // Yellow fill & percent format preserved
    expect(sheet.data["B4"]?.bgColor).toBe("#FEF3C7");
    expect(sheet.data["B4"]?.format).toBe("percent");
  });

  it("computes range statistics (SUM, AVG, MIN, MAX, COUNT) and evaluates aggregate & cross-sheet formulas", () => {
    const workbook: ExcelWorkbookModel = {
      Assumptions: {
        name: "Assumptions",
        columns: ["A", "B"],
        columnHeaders: {},
        rowCount: 10,
        colCount: 2,
        modifiedCount: 0,
        data: {
          A1: { value: "Drivers", colSpan: 2 },
          B1: { value: "", mergedInto: "A1" },
          A2: { value: "Rev Growth" },
          B2: { value: 18 },
          A3: { value: "EBITDA Margin" },
          B3: { value: 24 },
          A4: { value: "WACC" },
          B4: { value: 12 },
        },
      },
      "Revenue Build": {
        name: "Revenue Build",
        columns: ["A", "B"],
        columnHeaders: {},
        rowCount: 10,
        colCount: 2,
        modifiedCount: 0,
        data: {
          B5: { value: 1500 },
        },
      },
    };

    const stats = computeRangeStats(workbook.Assumptions, "B2", "B4");
    expect(stats).toEqual({
      cellCount: 3,
      numericCount: 3,
      sum: 54,
      avg: 18,
      min: 12,
      max: 24,
    });

    expect(evaluateExcelFormula("=AVERAGE(B2:B4)", workbook.Assumptions.data, workbook)).toBe(18);
    expect(evaluateExcelFormula("=MIN(B2:B4)", workbook.Assumptions.data, workbook)).toBe(12);
    expect(evaluateExcelFormula("=MAX(B2:B4)", workbook.Assumptions.data, workbook)).toBe(24);
    expect(evaluateExcelFormula("=COUNT(B2:B4)", workbook.Assumptions.data, workbook)).toBe(3);
    expect(
      evaluateExcelFormula("='Revenue Build'!B5", workbook.Assumptions.data, workbook)
    ).toBe(1500);
    expect(evaluateExcelFormula("=Assumptions!B3", workbook["Revenue Build"].data, workbook)).toBe(
      24
    );

    expect(indexToExcelCol(0)).toBe("A");
    expect(indexToExcelCol(26)).toBe("AA");
    expect(excelColToIndex("AA")).toBe(26);
  });

  it("exports edited Markdown research docs into genuine .docx binaries and extracts Word XML back cleanly", async () => {
    const starter = getDefaultDocumentMarkdown("RELIANCE", "RELIANCE_Thesis_Draft.docx");
    expect(starter).toContain("Investment Thesis & Stance");
    expect(starter).toContain("Assumptions!B2");

    const markdown = [
      "# Aster Cloud Initiation Thesis",
      "## Key Drivers",
      "- Revenue growth remains **above 28%** YoY.",
      "Valuation implies 15% upside.",
    ].join("\n");

    const docxBlob = await exportMarkdownToDocxBlob("Aster Thesis", markdown);
    expect(docxBlob.size).toBeGreaterThan(500);

    const arrBuf = await docxBlob.arrayBuffer();
    const view = new DataView(arrBuf);
    expect(view.getUint32(0, true)).toBe(0x04034b50); // Valid ZIP/DOCX signature

    const extracted = await extractTextFromDocxArrayBuffer(arrBuf);
    expect(extracted).toContain("Aster Cloud Initiation Thesis");
    expect(extracted).toContain("Key Drivers");
    expect(extracted).toContain("Valuation implies 15% upside.");

    const parsedXml = parseWordDocumentXmlToMarkdown(
      `<w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Executive Summary</w:t></w:r></w:p><w:p><w:r><w:t>Strong FCF generation.</w:t></w:r></w:p></w:body>`
    );
    expect(parsedXml).toBe("# Executive Summary\n\nStrong FCF generation.");
  });

  it("populates uploaded custom Excel workbook sheets in the sidebar file tree", () => {
    const store = new Map<string, string>();
    const prevWindow = globalThis.window;
    const prevStorage = globalThis.localStorage;

    Object.defineProperty(globalThis, "localStorage", {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, "window", {
      value: { dispatchEvent: () => true },
      configurable: true,
    });

    try {
      store.set(
        "equigen_uploaded_excel_meta_RELIANCE",
        JSON.stringify({
          fileName: "EquiGen_Dummy_Financial_Model_Aster_Cloud.xlsx",
          sheetNames: ["Read Me", "Assumptions", "Historical", "DCF Valuation"],
        })
      );

      saveWorkspaceTreeCustomization("RELIANCE", {
        customFiles: [
          {
            id: "RELIANCE-upload-123",
            name: "EquiGen_Dummy_Financial_Model_Aster_Cloud.xlsx",
            kind: "workbook",
            isCustom: true,
            added: true,
          },
        ],
      });

      const tree = getWorkspaceFileTree("RELIANCE");
      const modelsFolder = tree.find((f) => f.id === "RELIANCE-models");
      const uploadedNode = modelsFolder?.children?.find((c) => c.id === "RELIANCE-upload-123");
      expect(uploadedNode?.children?.map((s) => s.name)).toEqual([
        "Read Me",
        "Assumptions",
        "Historical",
        "DCF Valuation",
      ]);
      expect(uploadedNode?.children?.[1]?.id).toBe("RELIANCE-upload-123-sheet-Assumptions");
    } finally {
      Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
      Object.defineProperty(globalThis, "localStorage", { value: prevStorage, configurable: true });
    }
  });

  it("isolates storage keys for v1/v2/v3 versions from uploaded custom workbooks", () => {
    expect(normalizeWorkbookVersionKey("v1")).toBe("v1");
    expect(normalizeWorkbookVersionKey("V3")).toBe("v3");
    expect(normalizeWorkbookVersionKey("custom")).toBe("custom");
    expect(normalizeWorkbookVersionKey("custom:node-1")).toBe("custom");

    expect(getWorkbookStorageKey("RELIANCE", "custom")).toBe("equigen_excel_grid_RELIANCE");
    expect(getWorkbookStorageKey("RELIANCE", "v1")).toBe("equigen_excel_grid_RELIANCE_ver_v1");
    expect(getWorkbookStorageKey("RELIANCE", "v2")).toBe("equigen_excel_grid_RELIANCE_ver_v2");
    expect(getWorkbookStorageKey("RELIANCE", "v3")).toBe("equigen_excel_grid_RELIANCE_ver_v3");

    const v1Model = generateVersionedExcelWorkbook("RELIANCE", "v1");
    const v3Model = generateVersionedExcelWorkbook("RELIANCE", "v3");
    expect(String(v1Model["P&L"].data.A1.value)).toContain("[V1 BASELINE]");
    expect(String(v3Model["P&L"].data.A1.value)).toContain("[V3 CALIBRATED]");
  });

  it("evaluates multi-sheet formulas and nested arithmetic on .xlsx upload without cached results", async () => {
    const wb = new ExcelJS.Workbook();
    const assumptions = wb.addWorksheet("Assumptions");
    assumptions.getCell("A5").value = "Services / Subscription";
    assumptions.getCell("B5").value = 0.2;

    const revBuild = wb.addWorksheet("Revenue Build");
    revBuild.getCell("A5").value = "Subscription revenue";
    revBuild.getCell("B5").value = 1000;

    const income = wb.addWorksheet("Income Statement");
    income.getCell("A5").value = "Subscription revenue";
    income.getCell("B5").value = { formula: "'Revenue Build'!B5" };
    income.getCell("A6").value = "Services revenue";
    income.getCell("B6").value = { formula: "B5*Assumptions!$B$5" };
    income.getCell("A7").value = "Total revenue";
    income.getCell("B7").value = { formula: "SUM(B5:B6)" };
    income.getCell("A8").value = "Gross profit";
    income.getCell("B8").value = { formula: "B7*(1-0.25)" };

    const buf = await wb.xlsx.writeBuffer();
    const file = new File([buf], "Uncached_Formulas.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const parsed = await parseExcelFileToWorkbookModel(file);
    const pl = parsed["Income Statement"];
    expect(pl.data["B5"]?.value).toBe(1000);
    expect(pl.data["B6"]?.value).toBe(200);
    expect(pl.data["B7"]?.value).toBe(1200);
    expect(pl.data["B8"]?.value).toBe(900);

    // Also verifies recalculateWorkbookFormulas and legacy banner normalization directly
    const legacy: ExcelWorkbookModel = {
      "Income Statement": {
        name: "Income Statement",
        columns: ["A", "B", "C", "D"],
        columnHeaders: {},
        rowCount: 10,
        colCount: 4,
        modifiedCount: 0,
        data: {
          A1: { value: "Income Statement" },
          B1: { value: "Income Statement" },
          C1: { value: "Income Statement" },
          D1: { value: "Income Statement" },
          B5: { value: 500 },
          B6: { value: 150 },
          B7: { value: "", formula: "=B5+B6" },
        },
      },
    };
    const healed = normalizeWorkbookModel(recalculateWorkbookFormulas(legacy));
    expect(healed["Income Statement"].data.A1.colSpan).toBe(4);
    expect(healed["Income Statement"].data.B1.mergedInto).toBe("A1");
    expect(healed["Income Statement"].data.B7.value).toBe(650);
  });
});

