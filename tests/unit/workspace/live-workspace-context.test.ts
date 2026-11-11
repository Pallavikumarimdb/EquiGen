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
  const assumptions = wb.addWorksheet("Assumptions");
  assumptions.getCell("A1").value = "ASTER CLOUD OPERATIONAL DRIVERS";
  assumptions.getCell("A2").value = "ARR Growth YoY";
  assumptions.getCell("B2").value = 0.28;
  assumptions.getCell("C2").value = { formula: "B2*1.05", result: 0.294 };

  const pl = wb.addWorksheet("P&L");
  pl.getCell("A1").value = "Income Statement";
  pl.getCell("B1").value = "FY25";
  pl.getCell("A2").value = "Cloud Subscription Revenue";
  pl.getCell("B2").value = 1420;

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
      expect(md).toContain("`Assumptions` → `P&L`");
      expect(md).toContain("ARR Growth YoY");
      expect(md).toContain("=B2*1.05");
      expect(md).toContain("Cloud Subscription Revenue");
      expect(md).toContain("1420");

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

