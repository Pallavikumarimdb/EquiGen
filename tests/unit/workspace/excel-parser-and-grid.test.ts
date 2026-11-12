import { describe, it, expect, beforeEach, vi } from "vitest";
import ExcelJS from "exceljs";
import {
  parseExcelFileToSheets,
  parseExcelFileToWorkbookModel,
  isValidExcelWorkbookModel,
  persistUploadedExcelToWorkspace,
} from "@/components/dashboard/workspace/excelParser";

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
});

