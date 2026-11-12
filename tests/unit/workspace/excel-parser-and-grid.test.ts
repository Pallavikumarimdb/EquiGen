import { describe, it, expect, beforeEach, vi } from "vitest";
import ExcelJS from "exceljs";
import {
  parseExcelFileToSheets,
  parseExcelFileToWorkbookModel,
  isValidExcelWorkbookModel,
  persistUploadedExcelToWorkspace,
} from "@/components/dashboard/workspace/excelParser";
import {
  formatExcelDisplayValue,
  resolveChartDataFromWorkbook,
  buildChartFromGridSelection,
  parseNumericCellValue,
} from "@/components/dashboard/workspace/financialModelData";
import {
  resolveExcelColor,
  extractWorkbookVisualsFromBuffer,
  DEFAULT_OFFICE_THEME_PALETTE,
} from "@/components/dashboard/workspace/excelOoxmlUtils";

async function createDummyFinancialWorkbookFile(): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const assumptions = wb.addWorksheet("Assumptions");
  assumptions.getCell("A1").value = "ASTER CLOUD ASSUMPTIONS";
  assumptions.getCell("A2").value = "ARR Growth YoY";
  assumptions.getCell("B2").value = 0.28;
  assumptions.getCell("C2").value = { formula: "B2*1.05", result: 0.294 };
  assumptions.getCell("D2").value = { formula: "C2-B2" }; // Formula without cached result

  const pl = wb.addWorksheet("P&L");
  pl.getCell("A1").value = "Line Item";
  pl.getCell("C1").value = "FY26E"; // Blank column B intentionally to verify contiguous column generation
  pl.getCell("A2").value = { richText: [{ text: "Cloud " }, { text: "Revenue" }] };
  pl.getCell("C2").value = 1420;

  const buffer = await wb.xlsx.writeBuffer();
  return new File([buffer], "EquiGen_Dummy_Financial_Model_Aster_Cloud.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

describe("Excel Upload Parser & Grid Validation", () => {
  beforeEach(() => {
    if (typeof window !== "undefined") {
      localStorage.clear();
    }
  });

  it("parses multi-sheet workbooks into valid 2D ExcelWorkbookModel with contiguous columns and .data", async () => {
    const file = await createDummyFinancialWorkbookFile();
    const gridModel = await parseExcelFileToWorkbookModel(file);

    expect(isValidExcelWorkbookModel(gridModel)).toBe(true);
    expect(gridModel["Assumptions"]).toBeDefined();
    expect(gridModel["Assumptions"].data["B2"]).toMatchObject({ value: 0.28, align: "right" });
    expect(gridModel["Assumptions"].data["C2"]).toMatchObject({
      value: 0.294,
      formula: "=B2*1.05",
    });
    expect(gridModel["Assumptions"].data["D2"]).toMatchObject({
      value: 0.014,
      formula: "=C2-B2",
    });

    expect(gridModel["P&L"].columns).toEqual(["A", "B", "C", "D", "E"]);
    expect(gridModel["P&L"].data["A2"]?.value).toBe("Cloud Revenue");
    expect(gridModel["P&L"].data["C2"]?.value).toBe(1420);
  });

  it("rejects SheetData ({ rows }) payloads in isValidExcelWorkbookModel to prevent currentSheet.data crashes", async () => {
    const file = await createDummyFinancialWorkbookFile();
    const sheetsData = await parseExcelFileToSheets(file);

    expect(sheetsData["Assumptions"].rows.length).toBeGreaterThan(0);
    // Regression guard: SheetData does NOT have `.data` and must be rejected as an ExcelWorkbookModel
    expect(isValidExcelWorkbookModel(sheetsData)).toBe(false);
    expect(isValidExcelWorkbookModel(null)).toBe(false);
    expect(isValidExcelWorkbookModel({})).toBe(false);
  });

  it("persists both equigen_workbook and valid equigen_excel_grid into localStorage when window exists", async () => {
    const file = await createDummyFinancialWorkbookFile();

    // Provide minimal browser globals when running in node vitest environment
    const store = new Map<string, string>();
    const dispatchSpy = vi.fn();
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
      value: {
        dispatchEvent: dispatchSpy,
      },
      configurable: true,
    });
    if (typeof globalThis.CustomEvent === "undefined") {
      Object.defineProperty(globalThis, "CustomEvent", {
        value: class CustomEvent {
          type: string;
          constructor(type: string) {
            this.type = type;
          }
        },
        configurable: true,
      });
    }

    try {
      const { parsedSheets, gridModel } = await persistUploadedExcelToWorkspace("ASTERCLOUD", file);

      expect(Object.keys(parsedSheets)).toEqual(["Assumptions", "P&L"]);
      expect(Object.keys(gridModel)).toEqual(["Assumptions", "P&L"]);

      const storedWorkbook = JSON.parse(store.get("equigen_workbook_ASTERCLOUD") || "{}");
      const storedGrid = JSON.parse(store.get("equigen_excel_grid_ASTERCLOUD") || "{}");

      expect(storedWorkbook["Assumptions"].rows).toBeDefined();
      expect(isValidExcelWorkbookModel(storedGrid)).toBe(true);
      expect(storedGrid["Assumptions"].data["B2"]).toBeDefined();
      expect(store.get("equigen_starter_template_ASTERCLOUD")).toBe("custom_upload");
      expect(dispatchSpy).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
      Object.defineProperty(globalThis, "localStorage", { value: prevStorage, configurable: true });
    }
  });

  it("resolves theme+tint, indexed yellows, empty styled cells, borders, and Excel number formats", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Scenario Model");
    ws.getCell("A1").value = "Header Dark";
    ws.getCell("A1").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1E293B" },
    };

    // Theme + tint fill (e.g. light accent4 yellow tint)
    ws.getCell("B2").value = 0.08;
    ws.getCell("B2").numFmt = "0.0%";
    ws.getCell("B2").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { theme: 7, tint: 0.75 } as unknown as Partial<import("exceljs").Color>,
    };
    ws.getCell("B2").border = {
      bottom: { style: "double", color: { argb: "FF1E293B" } },
    };

    // Indexed color yellow on an EMPTY input cell (must not be dropped!)
    ws.getCell("C2").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { indexed: 43 } as unknown as Partial<import("exceljs").Color>,
    };

    const buffer = await wb.xlsx.writeBuffer();
    const file = new File([buffer], "Styled_Model.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const parsed = await parseExcelFileToWorkbookModel(file);
    const sheet = parsed["Scenario Model"];

    expect(sheet.data["A1"]?.bgColor).toBe("#1E293B");
    // Theme color + tint resolves cleanly to light yellow hex
    expect(sheet.data["B2"]?.bgColor).toMatch(/^#[0-9A-F]{6}$/);
    expect(sheet.data["B2"]?.borders?.bottom).toBe("3px double #1E293B");
    expect(formatExcelDisplayValue(sheet.data["B2"]?.value, sheet.data["B2"]?.numFmt, sheet.data["B2"]?.format)).toBe("8.0%");

    // Empty styled cell with indexed 43 yellow preserved
    expect(sheet.data["C2"]?.bgColor).toBe("#FFFF99");
    expect(resolveExcelColor({ indexed: 13 }, DEFAULT_OFFICE_THEME_PALETTE)).toBe("#FFFF00");
    expect(resolveExcelColor({ argb: "00000000" }, DEFAULT_OFFICE_THEME_PALETTE)).toBeUndefined();
    expect(formatExcelDisplayValue(-1250, "#,##0;(#,##0);\"-\"", "currency")).toBe("(₹1,250)");
  });

  it("extracts OOXML charts from xl/charts/chart*.xml and resolves live cell ranges", async () => {
    // Build minimal stored PKZIP archive representing OOXML workbook + chart drawing
    const files: Array<{ name: string; content: string }> = [
      {
        name: "xl/workbook.xml",
        content: `<workbook><sheets><sheet name="P&amp;L" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      },
      {
        name: "xl/_rels/workbook.xml.rels",
        content: `<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      },
      {
        name: "xl/worksheets/_rels/sheet1.xml.rels",
        content: `<Relationships><Relationship Id="rIdDraw" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`,
      },
      {
        name: "xl/drawings/drawing1.xml",
        content: `<xdr:wsDr><xdr:twoCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:row>6</xdr:row></xdr:from><xdr:graphicFrame><a:graphic><a:graphicData><c:chart r:id="rIdChart1"/></a:graphicData></a:graphic></xdr:graphicFrame></xdr:twoCellAnchor></xdr:wsDr>`,
      },
      {
        name: "xl/drawings/_rels/drawing1.xml.rels",
        content: `<Relationships><Relationship Id="rIdChart1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/></Relationships>`,
      },
      {
        name: "xl/charts/chart1.xml",
        content: `<c:chartSpace><c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>Revenue Growth</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:barChart><c:barDir val="col"/><c:ser><c:tx><c:v>Revenue</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="107C41"/></a:solidFill></c:spPr><c:cat><c:strRef><c:f>'P&amp;L'!B1:D1</c:f><c:strCache><c:pt idx="0"><c:v>2026E</c:v></c:pt><c:pt idx="1"><c:v>2027E</c:v></c:pt></c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>'P&amp;L'!B2:D2</c:f><c:numCache><c:pt idx="0"><c:v>100</c:v></c:pt><c:pt idx="1"><c:v>120</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`,
      },
    ];

    const enc = new TextEncoder();
    const localParts: Uint8Array[] = [];
    const cdParts: Uint8Array[] = [];
    let offset = 0;

    for (const f of files) {
      const nameBytes = enc.encode(f.name);
      const dataBytes = enc.encode(f.content);

      const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(8, 0, true); // stored
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      local.set(dataBytes, 30 + nameBytes.length);
      localParts.push(local);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(10, 0, true); // stored
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      cdParts.push(cd);

      offset += local.length;
    }

    const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);

    const totalLen = offset + cdSize + 22;
    const zipBuf = new Uint8Array(totalLen);
    let pos = 0;
    for (const p of localParts) {
      zipBuf.set(p, pos);
      pos += p.length;
    }
    for (const p of cdParts) {
      zipBuf.set(p, pos);
      pos += p.length;
    }
    zipBuf.set(eocd, pos);

    const visuals = await extractWorkbookVisualsFromBuffer(zipBuf.buffer);
    const pnlCharts = visuals.chartsBySheetName["P&L"];
    expect(pnlCharts).toBeDefined();
    expect(pnlCharts).toHaveLength(1);
    expect(pnlCharts[0].title).toBe("Revenue Growth");
    expect(pnlCharts[0].type).toBe("column");
    expect(pnlCharts[0].series[0].color).toBe("#107C41");

    const resolved = resolveChartDataFromWorkbook(
      { id: "c1", ...pnlCharts[0] },
      {
        "P&L": {
          name: "P&L",
          columns: ["A", "B", "C", "D"],
          columnHeaders: {},
          rowCount: 10,
          colCount: 4,
          modifiedCount: 0,
          data: {
            B1: { value: "FY26E" },
            C1: { value: "FY27E" },
            D1: { value: "FY28E" },
            B2: { value: 420 },
            C2: { value: 510 },
            D2: { value: 640 },
          },
        },
      },
      "P&L"
    );

    expect(resolved.categories).toEqual(["FY26E", "FY27E", "FY28E"]);
    expect(resolved.series[0].values).toEqual([420, 510, 640]);
  });

  it("auto-generates charts on single-cell selections below row 18 and skips non-numeric Unit columns", () => {
    const historicalSheet = {
      name: "Historical",
      columns: ["A", "B", "C", "D", "E"],
      columnHeaders: {},
      rowCount: 40,
      colCount: 5,
      modifiedCount: 0,
      data: {
        A4: { value: "Metric" },
        B4: { value: "Unit" },
        C4: { value: "FY23A" },
        D4: { value: "FY24A" },
        E4: { value: "FY25A" },
        A24: { value: "Recurring Revenue" },
        B24: { value: "$M" },
        C24: { value: 320 },
        D24: { value: 440 },
        E24: { value: 580 },
        A25: { value: "Net Retention" },
        B25: { value: "%" },
        C25: { value: "112%" },
        D25: { value: "115%" },
        E25: { value: "118%" },
      },
    };

    // Selecting single cell A32 (below row 18!) must still detect rows 24-25 and skip column B ("Unit")
    const { chart } = buildChartFromGridSelection(
      historicalSheet,
      "Historical",
      { r1: 32, c1: 0, r2: 32, c2: 0, isMulti: false },
      32,
      "column"
    );

    expect(chart).not.toBeNull();
    expect(chart?.series).toHaveLength(2);
    expect(chart?.series[0].categories).toEqual(["FY23A", "FY24A", "FY25A"]);
    expect(chart?.series[0].values).toEqual([320, 440, 580]);
    expect(chart?.series[1].name).toBe("Net Retention");
    expect(chart?.series[1].values).toEqual([1.12, 1.15, 1.18]);
    expect(parseNumericCellValue("FY2026E")).toBeNull();
    expect(parseNumericCellValue("₹1,420")).toBe(1420);
  });
});

