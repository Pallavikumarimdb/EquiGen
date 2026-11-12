import { describe, it, expect, beforeEach, vi } from "vitest";
import { createWorkspaceChatTools } from "@/lib/ai/tools/workspace-chat-tools";
import {
  applyWorkspacePatchClient,
  undoWorkspacePatchClient,
  WorkspacePatchProposal,
} from "@/lib/workspace/liveWorkspaceTelemetry";
import {
  getWorkspaceWorkbook,
  resetWorkspaceStores,
} from "@/lib/workspace/workspaceManager";
import {
  getWorkbookStorageKey,
  normalizeWorkbookModel,
} from "@/components/dashboard/workspace/financialModelData";

function setupStorageMock() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      get length() {
        return store.size;
      },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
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
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      },
      configurable: true,
    });
  }
  return store;
}

describe("Workspace LangChain Tools & Diff-Card Apply / One-Click Undo", () => {
  beforeEach(() => {
    resetWorkspaceStores();
    setupStorageMock();
  });

  it("reads cells beyond column H (J..L), formulas, and bgColor hex accurately via workspace_read_range", async () => {
    const baseWb = normalizeWorkbookModel(getWorkspaceWorkbook("RELIANCE", "v2"));
    baseWb["Assumptions"].data["K5"] = {
      value: 199.5,
      formula: "=C2*1.02",
      bgColor: "#FEF08A",
      format: "number",
    };

    const tools = createWorkspaceChatTools({
      ticker: "RELIANCE",
      liveWorkspace: {
        ticker: "RELIANCE",
        activeVersionTag: "v2",
        activeSheetName: "Assumptions",
        selectedRange: "K5",
        telemetry: {
          ticker: "RELIANCE",
          activeVersionTag: "v2",
          activeSubTab: "workbook",
          activeSheetName: "Assumptions",
          selectedRange: "K5",
          selectedCellValues: [],
          activeSheetCharts: [],
          recentEdits: [],
          updatedAt: new Date().toISOString(),
        },
        workbook: baseWb,
      },
    });

    const readRange = tools.find((t) => t.name === "workspace_read_range")!;
    const out = JSON.parse(
      (await readRange.invoke({ sheetName: "Assumptions", range: "J1:L8" })) as string
    );
    const allCells = out.rows.flatMap((r: { cells: Array<Record<string, unknown>> }) => r.cells);
    const k5 = allCells.find((c: Record<string, unknown>) => c.coord === "K5");
    expect(k5).toBeDefined();
    expect(k5.value).toBe(199.5);
    expect(k5.formula).toBe("=C2*1.02");
    expect(k5.fillHex).toBe("#FEF08A");
  });

  it("proposes excel cell edits as diff-card, applies atomically, and reverts cleanly on Undo", async () => {
    const storageKey = getWorkbookStorageKey("RELIANCE", "v2");
    const seededWb = normalizeWorkbookModel(getWorkspaceWorkbook("RELIANCE", "v2"));
    localStorage.setItem(storageKey, JSON.stringify(seededWb));

    const originalC2 = seededWb["Assumptions"].data["C2"];
    const emitted: WorkspacePatchProposal[] = [];

    const tools = createWorkspaceChatTools({
      ticker: "RELIANCE",
      liveWorkspace: {
        ticker: "RELIANCE",
        activeVersionTag: "v2",
        activeSheetName: "Assumptions",
        selectedRange: "C2",
        telemetry: {
          ticker: "RELIANCE",
          activeVersionTag: "v2",
          activeSubTab: "workbook",
          activeSheetName: "Assumptions",
          selectedRange: "C2",
          selectedCellValues: [],
          activeSheetCharts: [],
          recentEdits: [],
          updatedAt: new Date().toISOString(),
        },
        workbook: seededWb,
      },
      onWorkspacePatch: (p) => emitted.push(p),
    });

    const proposeEdits = tools.find((t) => t.name === "propose_excel_cell_edits")!;
    const toolRes = JSON.parse(
      (await proposeEdits.invoke({
        sheetName: "Assumptions",
        title: "Raise FY26E Jio ARPU to 205",
        reason: "Reflect tariff hike impact",
        edits: [{ coord: "C2", newValue: 205 }],
      })) as string
    );

    expect(toolRes.proposed).toBe(true);
    expect(emitted).toHaveLength(1);
    const patch = emitted[0];
    expect(patch.status).toBe("pending");
    expect(patch.diffs[0].after).toBe("205");

    // Not applied before user clicks Apply
    const preApply = JSON.parse(localStorage.getItem(storageKey)!);
    expect(preApply["Assumptions"].data["C2"].value).toBe(originalC2.value);

    // User clicks Apply
    const applied = applyWorkspacePatchClient("RELIANCE", patch);
    expect(applied.status).toBe("applied");
    expect(applied.undoSnapshot?.cells?.["C2"]?.value).toBe(originalC2.value);

    const afterApply = JSON.parse(localStorage.getItem(storageKey)!);
    expect(afterApply["Assumptions"].data["C2"].value).toBe(205);
    expect(afterApply["Assumptions"].data["C2"].isAiModified).toBe(true);

    // User clicks Undo
    const undone = undoWorkspacePatchClient("RELIANCE", applied);
    expect(undone.status).toBe("undone");

    const afterUndo = JSON.parse(localStorage.getItem(storageKey)!);
    expect(afterUndo["Assumptions"].data["C2"].value).toBe(originalC2.value);
  });

  it("proposes chart insertion, applies it to sheet charts, and removes it on Undo", async () => {
    const storageKey = getWorkbookStorageKey("RELIANCE", "v2");
    const seededWb = normalizeWorkbookModel(getWorkspaceWorkbook("RELIANCE", "v2"));
    seededWb["Assumptions"].data["A1"] = { value: "Metric" };
    seededWb["Assumptions"].data["B1"] = { value: "FY25" };
    seededWb["Assumptions"].data["C1"] = { value: "FY26E" };
    seededWb["Assumptions"].data["A2"] = { value: "Revenue" };
    seededWb["Assumptions"].data["B2"] = { value: 100 };
    seededWb["Assumptions"].data["C2"] = { value: 120 };
    localStorage.setItem(storageKey, JSON.stringify(seededWb));

    const emitted: WorkspacePatchProposal[] = [];
    const tools = createWorkspaceChatTools({
      ticker: "RELIANCE",
      liveWorkspace: {
        ticker: "RELIANCE",
        activeVersionTag: "v2",
        activeSheetName: "Assumptions",
        selectedRange: "A1:C2",
        telemetry: {
          ticker: "RELIANCE",
          activeVersionTag: "v2",
          activeSubTab: "workbook",
          activeSheetName: "Assumptions",
          selectedRange: "A1:C2",
          selectedCellValues: [],
          activeSheetCharts: [],
          recentEdits: [],
          updatedAt: new Date().toISOString(),
        },
        workbook: seededWb,
      },
      onWorkspacePatch: (p) => emitted.push(p),
    });

    const proposeChart = tools.find((t) => t.name === "propose_excel_chart")!;
    await proposeChart.invoke({
      sheetName: "Assumptions",
      range: "A1:C2",
      chartType: "column",
      title: "Revenue Trend Chart",
    });

    expect(emitted).toHaveLength(1);
    const applied = applyWorkspacePatchClient("RELIANCE", emitted[0]);
    const wbAfterApply = JSON.parse(localStorage.getItem(storageKey)!);
    expect(wbAfterApply["Assumptions"].charts.some((c: { title: string }) => c.title === "Revenue Trend Chart")).toBe(true);

    undoWorkspacePatchClient("RELIANCE", applied);
    const wbAfterUndo = JSON.parse(localStorage.getItem(storageKey)!);
    expect(wbAfterUndo["Assumptions"].charts.some((c: { title: string }) => c.title === "Revenue Trend Chart")).toBe(false);
  });

  it("proposes and undoes report targetPrice / rating mutations via callbacks", async () => {
    const emitted: WorkspacePatchProposal[] = [];
    let currentReport = {
      company: { name: "Reliance Industries", ticker: "RELIANCE", sector: "Energy", industry: "Oil & Gas", reportDate: "2026-11-12" },
      recommendation: { rating: "HOLD" as const, targetPrice: 2800, currentPrice: 2600, upsidePotential: 7.7, rationale: [] },
      executiveSummary: "Baseline thesis.",
      keyFinancials: { incomeStatement: [], balanceSheet: [], cashFlow: [] },
      valuationAnalysis: "DCF",
      investmentRisks: [],
      swotAnalysis: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
      fiveYearSummary: [],
    };

    const tools = createWorkspaceChatTools({
      ticker: "RELIANCE",
      reportData: currentReport,
      onWorkspacePatch: (p) => emitted.push(p),
    });

    const proposeReport = tools.find((t) => t.name === "propose_report_updates")!;
    await proposeReport.invoke({
      title: "Upgrade to BUY",
      reason: "Stronger Jio ARPU",
      rating: "BUY",
      targetPrice: 3250,
    });

    const applied = applyWorkspacePatchClient("RELIANCE", emitted[0], {
      reportData: currentReport,
      onUpdateReportData: (next) => {
        currentReport = next as typeof currentReport;
      },
    });
    expect(currentReport.recommendation.rating).toBe("BUY");
    expect(currentReport.recommendation.targetPrice).toBe(3250);

    undoWorkspacePatchClient("RELIANCE", applied, {
      reportData: currentReport,
      onUpdateReportData: (next) => {
        currentReport = next as typeof currentReport;
      },
    });
    expect(currentReport.recommendation.rating).toBe("HOLD");
    expect(currentReport.recommendation.targetPrice).toBe(2800);
  });

  it("executes deterministic valuation_engine and variance_check math accurately", async () => {
    const tools = createWorkspaceChatTools({ ticker: "RELIANCE" });
    const valTool = tools.find((t) => t.name === "valuation_engine")!;
    const varTool = tools.find((t) => t.name === "variance_check")!;

    const valRes = JSON.parse(
      (await valTool.invoke({
        sector: "industrial",
        baseRevenue: 10000,
        sharesOutstandingCr: 50,
        revenueGrowthRate: 0.12,
        ebitdaMargin: 0.2,
        wacc: 0.115,
        terminalGrowth: 0.04,
      })) as string
    );
    expect(valRes.targetPrice).toBeGreaterThan(0);

    const varRes = JSON.parse(
      (await varTool.invoke({
        symbol: "RELIANCE",
        fiscalQuarter: "Q2FY26",
        actualRevenue: 250000,
        estimateRevenue: 240000,
        actualPat: 20500,
        estimatePat: 19000,
      })) as string
    );
    expect(varRes.revenue.verdict).toBe("beat");
    expect(varRes.overallVerdict).toBeDefined();
  });
});
