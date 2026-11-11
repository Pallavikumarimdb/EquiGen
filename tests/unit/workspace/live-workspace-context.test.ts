import { describe, it, expect, beforeEach, vi } from "vitest";
import ExcelJS from "exceljs";
import { persistUploadedExcelToWorkspace } from "@/components/dashboard/workspace/excelParser";
import {
  buildLiveWorkspaceContextMarkdown,
  resetWorkspaceStores,
} from "@/lib/workspace/workspaceManager";
import { buildInstitutionalSystemPrompt } from "@/lib/ai/central-client";

async function createAsterCloudDummyWorkbook(): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const readMe = wb.addWorksheet("Read Me");
  for (let r = 1; r <= 20; r++) {
    readMe.getCell(`A${r}`).value = `Overview Line ${r}: Company modeling conventions and color coding instructions for analysts.`;
  }

  const assumptions = wb.addWorksheet("Assumptions");
  assumptions.getCell("A1").value = "ASTER CLOUD OPERATIONAL DRIVERS";
  assumptions.getCell("A2").value = "ARR Growth YoY";
  assumptions.getCell("B2").value = 0.28;
  assumptions.getCell("C2").value = { formula: "B2*1.05", result: 0.294 };

  const historical = wb.addWorksheet("Historical");
  historical.getCell("A1").value = "Historical Financials";
  historical.getCell("B2").value = 950;

  const revBuild = wb.addWorksheet("Revenue Build");
  revBuild.getCell("A1").value = "ARR & Revenue Bridge";
  revBuild.getCell("B2").value = { formula: "Historical!B2*(1+Assumptions!B2)", result: 1216 };

  const is = wb.addWorksheet("Income Statement");
  is.getCell("A1").value = "Income Statement";
  is.getCell("B1").value = "FY25";
  is.getCell("A2").value = "Cloud Subscription Revenue";
  is.getCell("B2").value = { formula: "'Revenue Build'!B2", result: 1216 };

  const bs = wb.addWorksheet("Balance Sheet");
  bs.getCell("A1").value = "Balance Sheet";
  bs.getCell("B2").value = { formula: "SUM(B3:B5)", result: 2400 };

  const cf = wb.addWorksheet("Cash Flow");
  cf.getCell("A1").value = "Cash Flow Statement";
  cf.getCell("B2").value = { formula: "'Income Statement'!B2*0.22", result: 267.52 };

  const dcf = wb.addWorksheet("DCF Valuation");
  dcf.getCell("A1").value = "Discounted Cash Flow Valuation";
  dcf.getCell("B2").value = { formula: "NPV(Assumptions!B8,'Cash Flow'!B2:F2)", result: 4850 };

  const sens = wb.addWorksheet("Sensitivity");
  sens.getCell("A1").value = "WACC vs Terminal Growth Sensitivity";
  sens.getCell("B2").value = 4850;

  const comps = wb.addWorksheet("Trading Comps");
  comps.getCell("A1").value = "SaaS Peer Trading Multiples";
  comps.getCell("B2").value = 14.2;

  const buffer = await wb.xlsx.writeBuffer();
  return new File([buffer], "EquiGen_Dummy_Financial_Model_Aster_Cloud.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

describe("Live Workspace Context Injection for Agent Chat & Copilot", () => {
  beforeEach(() => {
    resetWorkspaceStores();
  });

  it("includes uploaded Excel workbook filename, sheet tabs, cell values, and formulas in buildLiveWorkspaceContextMarkdown", async () => {
    const file = await createAsterCloudDummyWorkbook();
    const store = new Map<string, string>();
    const prevWindow = globalThis.window;
    const prevStorage = globalThis.localStorage;

    Object.defineProperty(globalThis, "localStorage", {
      value: {
        get length() {
          return store.size;
        },
        key: (index: number) => Array.from(store.keys())[index] ?? null,
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, "window", {
      value: { dispatchEvent: vi.fn() },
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
      await persistUploadedExcelToWorkspace("ASTERCLOUD", file);

      // Even if Agent Chat is opened while viewing RELIANCE or without ticker, it discovers the uploaded custom workbook
      const md = buildLiveWorkspaceContextMarkdown("RELIANCE");

      expect(md).toContain("LIVE WORKSPACE SNAPSHOT: ASTERCLOUD");
      expect(md).toContain("EquiGen_Dummy_Financial_Model_Aster_Cloud.xlsx");
      expect(md).toContain("Sheet Tabs (10, in order)");
      expect(md).toContain('Sheet: "DCF Valuation"');
      expect(md).toContain('Sheet: "Trading Comps"');
      expect(md).toContain("Cross-sheet refs: Assumptions, Cash Flow");
      expect(md).toContain("=NPV(Assumptions!B8,'Cash Flow'!B2:F2)");
      expect(md).toContain("ARR Growth YoY");
      expect(md).toContain("=B2*1.05");
      expect(md).toContain("Cloud Subscription Revenue");

      const systemPrompt = buildInstitutionalSystemPrompt({
        prompt: "check layout/section correctness",
        ticker: "RELIANCE",
        reportData: null,
        workspaceContext: md,
      });

      expect(systemPrompt).toContain("[LIVE USER WORKSPACE, UPLOADED EXCEL MODELS, FILE TREE & AUDIT CONTEXT]");
      expect(systemPrompt).toContain("EquiGen_Dummy_Financial_Model_Aster_Cloud.xlsx");
      expect(systemPrompt).toContain("NEVER ask the user to paste a sheet list");
    } finally {
      Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
      Object.defineProperty(globalThis, "localStorage", { value: prevStorage, configurable: true });
    }
  });
});

