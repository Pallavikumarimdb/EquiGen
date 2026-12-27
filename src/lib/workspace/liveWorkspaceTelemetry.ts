/**
 * Real-Time Workspace Telemetry Store, Payload Builder & Diff-Patch Executor
 *
 * Bridges live browser workspace state (active sheet, cell range selection, version tag,
 * unsaved/recent cell edits, charts, active DOCX/MD document) to Agent Chat & Copilot,
 * and handles deterministic Diff-Card confirmation + One-Click Undo mutations.
 */

import { EquityResearchData } from "@/types";
import {
  ExcelCellData,
  ExcelSheetChart,
  ExcelWorkbookModel,
  getWorkbookStorageKey,
  normalizeWorkbookVersionKey,
  normalizeWorkbookModel,
} from "@/components/dashboard/workspace/financialModelData";
import {
  appendWorkspaceChangelogEvent,
  createWorkspaceNote,
  createWorkspaceVersion,
  getWorkspaceChangelog,
  getWorkspaceNotes,
  getWorkspaceVersions,
  getWorkspaceWorkbook,
  ModelChangeDetail,
} from "@/lib/workspace/workspaceManager";
import { calculateChangeDelta } from "@/lib/workspace/changelogChain";

export interface TelemetryCellPreview {
  coord: string;
  value: string | number | undefined;
  formula?: string;
  numFmt?: string;
  fillHex?: string;
}

export interface TelemetryRecentEdit {
  sheet: string;
  coord: string;
  oldValue: string;
  newValue: string;
  timestamp: string;
}

export interface LiveWorkspaceTelemetry {
  ticker: string;
  activeVersionTag: string;
  activeSubTab: "workbook" | "document" | "changelog" | "notes";
  activeSheetName: string;
  selectedRange: string;
  selectedCellValues: TelemetryCellPreview[];
  activeSheetCharts: Array<{
    id: string;
    title: string;
    type: string;
    categoriesRef?: string;
  }>;
  activeDocId?: string;
  activeDocTitle?: string;
  activeDocPreview?: string;
  recentEdits: TelemetryRecentEdit[];
  updatedAt: string;
}

export interface LiveWorkspacePayload {
  ticker: string;
  activeVersionTag: string;
  activeSheetName: string;
  selectedRange: string;
  telemetry: LiveWorkspaceTelemetry;
  workbook?: ExcelWorkbookModel;
  notes?: Array<{ id: string; title: string; date: string; tags: string[]; content: string }>;
  documents?: Array<{ id: string; title: string; content: string }>;
  versionsSummary?: Array<{
    versionTag: string;
    title: string;
    status: string;
    targetPrice?: number;
    author?: string;
  }>;
  changelogSummary?: Array<{
    versionTag: string;
    title: string;
    date: string;
    who?: string;
    why?: string;
  }>;
}

export type WorkspacePatchKind =
  | "excel_cells"
  | "excel_chart"
  | "workspace_version"
  | "workspace_note"
  | "report_fields";

export interface WorkspacePatchDiffItem {
  target: string;
  label?: string;
  before: string;
  after: string;
}

export interface ExcelCellPatchEdit {
  coord: string;
  newValue: string | number;
  formula?: string;
  numFmt?: string;
  format?: ExcelCellData["format"];
}

export interface WorkspacePatchProposal {
  id: string;
  kind: WorkspacePatchKind;
  title: string;
  reason: string;
  citation?: string;
  ticker: string;
  versionTag?: string;
  status: "pending" | "applied" | "undone" | "dismissed";
  diffs: WorkspacePatchDiffItem[];
  payload: {
    sheetName?: string;
    edits?: ExcelCellPatchEdit[];
    chart?: ExcelSheetChart;
    versionTitle?: string;
    versionTag?: string;
    targetPrice?: number;
    changes?: ModelChangeDetail[];
    noteTitle?: string;
    noteContent?: string;
    noteTags?: string[];
    reportUpdates?: {
      targetPrice?: number;
      rating?: "BUY" | "ACCUMULATE" | "HOLD" | "REDUCE" | "SELL";
      wacc?: number;
      terminalGrowth?: number;
      ebitdaMargin?: number;
      revenueGrowthRate?: number;
      executiveSummary?: string;
      addInvestmentRisks?: string[];
      addCatalysts?: string[];
      businessDescription?: string;
      financialAnalysis?: string;
      valuationAnalysis?: string;
      swotUpdates?: {
        strengths?: string[];
        weaknesses?: string[];
        opportunities?: string[];
        threats?: string[];
      };
      sectionUpdate?: {
        key: string;
        title?: string;
        content: string;
      };
    };
  };
  undoSnapshot?: {
    cells?: Record<string, ExcelCellData | undefined>;
    removedChartId?: string;
    sheetName?: string;
    versionTag?: string;
    previousReport?: EquityResearchData;
  };
  createdAt: string;
}

const telemetryStore = new Map<string, LiveWorkspaceTelemetry>();

function normalizeTicker(ticker?: string): string {
  return (ticker || "RELIANCE").trim().toUpperCase();
}

export function getLiveWorkspaceTelemetry(ticker?: string): LiveWorkspaceTelemetry | null {
  return telemetryStore.get(normalizeTicker(ticker)) || null;
}

export function clearLiveWorkspaceTelemetry(ticker?: string): void {
  if (ticker) {
    telemetryStore.delete(normalizeTicker(ticker));
  } else {
    telemetryStore.clear();
  }
}

export function updateLiveWorkspaceTelemetry(
  ticker: string,
  partial: Partial<Omit<LiveWorkspaceTelemetry, "ticker" | "updatedAt">>
): LiveWorkspaceTelemetry {
  const cleanTicker = normalizeTicker(ticker);
  const existing = telemetryStore.get(cleanTicker);
  const next: LiveWorkspaceTelemetry = {
    ticker: cleanTicker,
    activeVersionTag: partial.activeVersionTag ?? existing?.activeVersionTag ?? "v2",
    activeSubTab: partial.activeSubTab ?? existing?.activeSubTab ?? "workbook",
    activeSheetName: partial.activeSheetName ?? existing?.activeSheetName ?? "P&L",
    selectedRange: partial.selectedRange ?? existing?.selectedRange ?? "B2",
    selectedCellValues: partial.selectedCellValues ?? existing?.selectedCellValues ?? [],
    activeSheetCharts: partial.activeSheetCharts ?? existing?.activeSheetCharts ?? [],
    activeDocId: partial.activeDocId !== undefined ? partial.activeDocId : existing?.activeDocId,
    activeDocTitle:
      partial.activeDocTitle !== undefined ? partial.activeDocTitle : existing?.activeDocTitle,
    activeDocPreview:
      partial.activeDocPreview !== undefined
        ? partial.activeDocPreview
        : existing?.activeDocPreview,
    recentEdits: partial.recentEdits ?? existing?.recentEdits ?? [],
    updatedAt: new Date().toISOString(),
  };

  telemetryStore.set(cleanTicker, next);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("equigen:telemetry-updated", {
        detail: { ticker: cleanTicker, telemetry: next },
      })
    );
  }

  return next;
}

export function recordTelemetryCellEdit(
  ticker: string,
  sheet: string,
  coord: string,
  oldValue: string,
  newValue: string
): LiveWorkspaceTelemetry {
  const cleanTicker = normalizeTicker(ticker);
  const existing = getLiveWorkspaceTelemetry(cleanTicker);
  const prevEdits = existing?.recentEdits || [];
  const nextEdits: TelemetryRecentEdit[] = [
    {
      sheet,
      coord,
      oldValue,
      newValue,
      timestamp: new Date().toISOString(),
    },
    ...prevEdits.filter((e) => !(e.sheet === sheet && e.coord === coord)),
  ].slice(0, 12);

  return updateLiveWorkspaceTelemetry(cleanTicker, {
    activeSheetName: sheet,
    recentEdits: nextEdits,
  });
}

export function formatLiveTelemetryMarkdown(telemetry: LiveWorkspaceTelemetry | null): string {
  if (!telemetry) return "";

  const lines: string[] = [
    `### Live Screen Focus (${telemetry.ticker})`,
    `- **Active Tab**: \`${telemetry.activeSubTab}\` | **Model Version**: \`${telemetry.activeVersionTag}\``,
    `- **Active Sheet**: \`${telemetry.activeSheetName}\` | **Selected Range**: \`${telemetry.selectedRange}\``,
  ];

  if (telemetry.selectedCellValues.length > 0) {
    lines.push(`- **Selected Cells Verbatim (${telemetry.selectedCellValues.length} cells)**:`);
    for (const c of telemetry.selectedCellValues.slice(0, 40)) {
      const val = c.value !== undefined && c.value !== null ? String(c.value) : "";
      const formula = c.formula ? ` [Formula: ${c.formula}]` : "";
      const fill = c.fillHex ? ` [Fill: ${c.fillHex}]` : "";
      if (val || formula) {
        lines.push(`  - \`${c.coord}\`: ${val}${formula}${fill}`);
      }
    }
  }

  if (telemetry.activeSheetCharts.length > 0) {
    lines.push(
      `- **Visible Charts on \`${telemetry.activeSheetName}\`**: ${telemetry.activeSheetCharts
        .map((ch) => `"${ch.title}" (${ch.type})`)
        .join(", ")}`
    );
  }

  if (telemetry.activeSubTab === "document" && telemetry.activeDocTitle) {
    lines.push(`- **Open Document**: \`${telemetry.activeDocTitle}\``);
    if (telemetry.activeDocPreview) {
      lines.push(`\`\`\`\n${telemetry.activeDocPreview.slice(0, 1500)}\n\`\`\``);
    }
  }

  if (telemetry.recentEdits.length > 0) {
    lines.push(`- **Recent Unsaved/Session Edits**:`);
    for (const ed of telemetry.recentEdits.slice(0, 6)) {
      lines.push(`  - \`${ed.sheet}!${ed.coord}\`: ${ed.oldValue || "(empty)"} -> ${ed.newValue}`);
    }
  }

  return lines.join("\n");
}

/**
 * Packs live browser workspace state so backend LangChain tools can query
 * exact unsaved/edited cells, formulas, custom uploaded files, notes, and versions.
 */
export function buildLiveWorkspacePayload(ticker?: string): LiveWorkspacePayload | undefined {
  const cleanTicker = normalizeTicker(ticker);
  const telemetry =
    getLiveWorkspaceTelemetry(cleanTicker) || {
      ticker: cleanTicker,
      activeVersionTag: "v2",
      activeSubTab: "workbook" as const,
      activeSheetName: "P&L",
      selectedRange: "B2",
      selectedCellValues: [],
      activeSheetCharts: [],
      recentEdits: [],
      updatedAt: new Date().toISOString(),
    };

  try {
    const workbook = normalizeWorkbookModel(
      getWorkspaceWorkbook(cleanTicker, telemetry.activeVersionTag)
    );
    const notes = getWorkspaceNotes(cleanTicker);
    const versions = getWorkspaceVersions(cleanTicker);
    const changelog = getWorkspaceChangelog(cleanTicker);

    const customDocs: Array<{ id: string; title: string; content: string }> = [];
    if (typeof localStorage !== "undefined") {
      try {
        const rawTree = localStorage.getItem(`equigen_ws_custom_tree_${cleanTicker}`);
        if (rawTree) {
          const parsed = JSON.parse(rawTree) as {
            customFiles?: Array<{ id: string; name: string }>;
            customDocContents?: Record<string, string>;
          };
          for (const [docId, content] of Object.entries(parsed.customDocContents || {})) {
            const matched = parsed.customFiles?.find((f) => f.id === docId);
            customDocs.push({
              id: docId,
              title: matched?.name || docId,
              content: content.slice(0, 12000),
            });
          }
        }
      } catch {}
    }

    return {
      ticker: cleanTicker,
      activeVersionTag: telemetry.activeVersionTag,
      activeSheetName: telemetry.activeSheetName,
      selectedRange: telemetry.selectedRange,
      telemetry,
      workbook,
      notes: notes.map((n) => ({
        id: n.id,
        title: n.title,
        date: n.date,
        tags: n.tags,
        content: n.content,
      })),
      documents: customDocs,
      versionsSummary: versions.map((v) => ({
        versionTag: v.versionTag,
        title: v.title,
        status: v.status,
        targetPrice: v.targetPrice,
        author: v.author,
      })),
      changelogSummary: changelog.slice(0, 15).map((ev) => ({
        versionTag: ev.versionTag,
        title: ev.title,
        date: ev.date,
        who: ev.actor?.name,
        why: ev.trigger?.source,
      })),
    };
  } catch {
    return undefined;
  }
}

export interface PatchExecutionCallbacks {
  reportData?: EquityResearchData | null;
  onUpdateReportData?: (updated: EquityResearchData) => void;
}

function resolveWorkbookKey(ticker: string, versionTag?: string): string {
  const telemetry = getLiveWorkspaceTelemetry(ticker);
  const vKey = normalizeWorkbookVersionKey(versionTag || telemetry?.activeVersionTag);
  return getWorkbookStorageKey(ticker, vKey);
}

/**
 * Applies a Diff-Card workspace patch atomically and captures an exact undoSnapshot.
 */
export function applyWorkspacePatchClient(
  ticker: string,
  patch: WorkspacePatchProposal,
  callbacks?: PatchExecutionCallbacks
): WorkspacePatchProposal {
  const cleanTicker = normalizeTicker(patch.ticker || ticker);

  if (patch.kind === "excel_cells" && patch.payload.sheetName && patch.payload.edits) {
    const versionTag = patch.versionTag || getLiveWorkspaceTelemetry(cleanTicker)?.activeVersionTag;
    const storageKey = resolveWorkbookKey(cleanTicker, versionTag);
    const currentWb = normalizeWorkbookModel(getWorkspaceWorkbook(cleanTicker, versionTag));
    const sheetName = patch.payload.sheetName;
    const sheet = currentWb[sheetName];
    if (!sheet) {
      throw new Error(`Worksheet "${sheetName}" not found.`);
    }

    const undoCells: Record<string, ExcelCellData | undefined> = {};
    const nextData = { ...sheet.data };
    const auditChanges: ModelChangeDetail[] = [];

    for (const edit of patch.payload.edits) {
      const coord = edit.coord.trim().toUpperCase();
      undoCells[coord] = nextData[coord] ? { ...nextData[coord] } : undefined;
      const oldCell = nextData[coord];
      const oldVal = oldCell?.value;
      const rawFormula =
        edit.formula ||
        (typeof edit.newValue === "string" && edit.newValue.startsWith("=") ? edit.newValue : undefined);

      nextData[coord] = {
        ...nextData[coord],
        value: rawFormula ? edit.newValue : edit.newValue,
        formula: rawFormula,
        numFmt: edit.numFmt ?? nextData[coord]?.numFmt,
        format: edit.format ?? nextData[coord]?.format,
        isAiModified: true,
        aiDelta: oldVal !== undefined ? `${edit.newValue} (prev: ${oldVal})` : undefined,
        aiCitation: patch.citation
          ? {
              filingRef: patch.citation,
              document: patch.citation,
              page: 1,
              quote: patch.reason,
            }
          : nextData[coord]?.aiCitation,
      };

      const rowMatch = coord.match(/\d+/);
      const rowLabel = rowMatch ? nextData[`A${rowMatch[0]}`]?.value : undefined;
      const matchingDiff = patch.diffs?.find((d) => d.target.toUpperCase().endsWith(coord));
      const metricName =
        matchingDiff?.label || (rowLabel != null && String(rowLabel).trim() ? String(rowLabel).trim() : `${sheetName}!${coord}`);
      const oldStr = oldVal !== undefined ? String(oldVal) : "";
      const newStr = String(edit.newValue);
      const { delta, isNegative } = calculateChangeDelta(oldStr, newStr);

      auditChanges.push({
        cellId: `${sheetName}!${coord}`,
        metric: metricName,
        sheet: sheetName,
        oldValue: oldStr || "—",
        newValue: newStr,
        oldFormula: oldCell?.formula,
        newFormula: rawFormula,
        delta,
        isNegative,
        reason: patch.reason || patch.title,
        citation: patch.citation || "AI Workspace Copilot",
      });

      recordTelemetryCellEdit(
        cleanTicker,
        sheetName,
        coord,
        oldVal !== undefined ? String(oldVal) : "",
        String(edit.newValue)
      );
    }

    const updatedWb: ExcelWorkbookModel = {
      ...currentWb,
      [sheetName]: {
        ...sheet,
        data: nextData,
        modifiedCount: Object.values(nextData).filter((c) => c?.isAiModified).length,
      },
    };

    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(storageKey, JSON.stringify(updatedWb));
        localStorage.setItem(`equigen_excel_grid_${cleanTicker}`, JSON.stringify(updatedWb));
      } catch {}
    }

    if (auditChanges.length > 0) {
      appendWorkspaceChangelogEvent(cleanTicker, {
        eventType: "copilot_patch",
        title: patch.title || `AI Copilot Patch (${sheetName})`,
        triggerType: "ai_copilot",
        triggerSource: patch.reason || "Workspace Copilot Diff-Card Applied",
        filingRef: patch.citation,
        exchange: "Workspace Copilot",
        actorName: "EquiGen Copilot (Analyst Confirmed)",
        actorRole: "AI Financial Copilot",
        changes: auditChanges,
      });
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("equigen:workspace-updated", { detail: { ticker: cleanTicker } })
      );
      window.dispatchEvent(
        new CustomEvent("equigen:apply-workspace-patch", {
          detail: { ticker: cleanTicker, patchId: patch.id, sheetName },
        })
      );
    }

    return {
      ...patch,
      status: "applied",
      undoSnapshot: {
        sheetName,
        versionTag,
        cells: undoCells,
      },
    };
  }

  if (patch.kind === "excel_chart" && patch.payload.sheetName && patch.payload.chart) {
    const versionTag = patch.versionTag || getLiveWorkspaceTelemetry(cleanTicker)?.activeVersionTag;
    const storageKey = resolveWorkbookKey(cleanTicker, versionTag);
    const currentWb = normalizeWorkbookModel(getWorkspaceWorkbook(cleanTicker, versionTag));
    const sheetName = patch.payload.sheetName;
    const sheet = currentWb[sheetName];
    if (!sheet) {
      throw new Error(`Worksheet "${sheetName}" not found.`);
    }

    const chart = patch.payload.chart;
    const updatedWb: ExcelWorkbookModel = {
      ...currentWb,
      [sheetName]: {
        ...sheet,
        charts: [...(sheet.charts || []), chart],
      },
    };

    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(storageKey, JSON.stringify(updatedWb));
        localStorage.setItem(`equigen_excel_grid_${cleanTicker}`, JSON.stringify(updatedWb));
      } catch {}
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("equigen:workspace-updated", { detail: { ticker: cleanTicker } })
      );
    }

    return {
      ...patch,
      status: "applied",
      undoSnapshot: {
        sheetName,
        versionTag,
        removedChartId: chart.id,
      },
    };
  }

  if (patch.kind === "workspace_note" && patch.payload.noteTitle && patch.payload.noteContent) {
    createWorkspaceNote(
      cleanTicker,
      patch.payload.noteTitle,
      patch.payload.noteContent,
      patch.payload.noteTags || ["#AI-Copilot"]
    );
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("equigen:workspace-updated", { detail: { ticker: cleanTicker } })
      );
    }
    return { ...patch, status: "applied" };
  }

  if (patch.kind === "workspace_version" && patch.payload.versionTitle) {
    createWorkspaceVersion(cleanTicker, {
      versionTag: patch.payload.versionTag,
      title: patch.payload.versionTitle,
      targetPrice: patch.payload.targetPrice,
      changes: patch.payload.changes || [],
      summary: patch.reason,
      filingRef: patch.citation,
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("equigen:workspace-updated", { detail: { ticker: cleanTicker } })
      );
    }
    return { ...patch, status: "applied" };
  }

  if (patch.kind === "report_fields" && patch.payload.reportUpdates && callbacks?.reportData && callbacks.onUpdateReportData) {
    const previousReport = JSON.parse(JSON.stringify(callbacks.reportData)) as EquityResearchData;
    const nextReport = JSON.parse(JSON.stringify(callbacks.reportData)) as EquityResearchData & {
      modelingData?: { assumptions?: Record<string, number> };
    };
    const u = patch.payload.reportUpdates;

    if (typeof u.targetPrice === "number") {
      nextReport.recommendation = {
        ...nextReport.recommendation,
        targetPrice: u.targetPrice,
      };
      const cmp = nextReport.recommendation.currentPrice;
      if (typeof cmp === "number" && cmp > 0) {
        nextReport.recommendation.upsidePotential = parseFloat(
          (((u.targetPrice - cmp) / cmp) * 100).toFixed(1)
        );
      }
    }
    if (u.rating) {
      nextReport.recommendation = {
        ...nextReport.recommendation,
        rating: u.rating,
      };
    }
    if (typeof u.executiveSummary === "string" && u.executiveSummary.trim()) {
      nextReport.executiveSummary = u.executiveSummary.trim();
    }
    if (Array.isArray(u.addInvestmentRisks) && u.addInvestmentRisks.length > 0) {
      const existingRisks = Array.isArray(nextReport.investmentRisks)
        ? nextReport.investmentRisks.filter(
            (r) => typeof r === "string" && r.trim() && !r.toLowerCase().includes("not assessed")
          )
        : [];
      const mergedRisks = Array.from(
        new Set([...existingRisks, ...u.addInvestmentRisks.map((r) => r.trim()).filter(Boolean)])
      );
      nextReport.investmentRisks = mergedRisks;
      if (nextReport.swotAnalysis) {
        const existingThreats = Array.isArray(nextReport.swotAnalysis.threats)
          ? nextReport.swotAnalysis.threats.filter(
              (t) => typeof t === "string" && t.trim() && !t.toLowerCase().includes("not assessed")
            )
          : [];
        nextReport.swotAnalysis.threats = Array.from(
          new Set([...existingThreats, ...u.addInvestmentRisks.map((r) => r.trim()).filter(Boolean)])
        );
      }
    }
    if (Array.isArray(u.addCatalysts) && u.addCatalysts.length > 0) {
      const repAny = nextReport as unknown as { catalysts?: string[]; keyCatalysts?: string[] };
      const existingCats = Array.isArray(repAny.catalysts)
        ? repAny.catalysts.filter(
            (c) => typeof c === "string" && c.trim() && !c.toLowerCase().includes("not assessed")
          )
        : [];
      const mergedCats = Array.from(
        new Set([...existingCats, ...u.addCatalysts.map((c) => c.trim()).filter(Boolean)])
      );
      repAny.catalysts = mergedCats;
      repAny.keyCatalysts = mergedCats;
    }
    if (typeof u.businessDescription === "string" && u.businessDescription.trim()) {
      (nextReport as unknown as Record<string, unknown>).businessDescription = u.businessDescription.trim();
    }
    if (typeof u.financialAnalysis === "string" && u.financialAnalysis.trim()) {
      (nextReport as unknown as Record<string, unknown>).financialAnalysis = u.financialAnalysis.trim();
    }
    if (typeof u.valuationAnalysis === "string" && u.valuationAnalysis.trim()) {
      nextReport.valuationAnalysis = u.valuationAnalysis.trim();
    }
    if (u.swotUpdates) {
      nextReport.swotAnalysis = nextReport.swotAnalysis || {
        strengths: [],
        weaknesses: [],
        opportunities: [],
        threats: [],
      };
      const mergeSwotField = (existing: string[] | undefined, incoming: string[] | undefined) => {
        if (!Array.isArray(incoming) || incoming.length === 0) return existing || [];
        const cleanExisting = Array.isArray(existing)
          ? existing.filter((s) => typeof s === "string" && s.trim() && !s.toLowerCase().includes("not assessed"))
          : [];
        return Array.from(new Set([...cleanExisting, ...incoming.map((s) => s.trim()).filter(Boolean)]));
      };
      if (u.swotUpdates.strengths) nextReport.swotAnalysis.strengths = mergeSwotField(nextReport.swotAnalysis.strengths, u.swotUpdates.strengths);
      if (u.swotUpdates.weaknesses) nextReport.swotAnalysis.weaknesses = mergeSwotField(nextReport.swotAnalysis.weaknesses, u.swotUpdates.weaknesses);
      if (u.swotUpdates.opportunities) nextReport.swotAnalysis.opportunities = mergeSwotField(nextReport.swotAnalysis.opportunities, u.swotUpdates.opportunities);
      if (u.swotUpdates.threats) nextReport.swotAnalysis.threats = mergeSwotField(nextReport.swotAnalysis.threats, u.swotUpdates.threats);
    }
    if (u.sectionUpdate?.key && u.sectionUpdate.content) {
      const repWithSections = nextReport as unknown as {
        sections?: Array<{ id?: string; key?: string; title?: string; content?: string }>;
      };
      if (Array.isArray(repWithSections.sections)) {
        const idx = repWithSections.sections.findIndex(
          (s) => s.key === u.sectionUpdate!.key || s.id === u.sectionUpdate!.key
        );
        if (idx >= 0) {
          repWithSections.sections[idx] = {
            ...repWithSections.sections[idx],
            title: u.sectionUpdate.title || repWithSections.sections[idx].title,
            content: u.sectionUpdate.content,
          };
        } else {
          repWithSections.sections.push({
            id: u.sectionUpdate.key,
            key: u.sectionUpdate.key,
            title: u.sectionUpdate.title || u.sectionUpdate.key,
            content: u.sectionUpdate.content,
          });
        }
      }
    }
    if (
      typeof u.wacc === "number" ||
      typeof u.terminalGrowth === "number" ||
      typeof u.ebitdaMargin === "number" ||
      typeof u.revenueGrowthRate === "number"
    ) {
      nextReport.modelingData = nextReport.modelingData || {};
      nextReport.modelingData.assumptions = nextReport.modelingData.assumptions || {};
      if (typeof u.wacc === "number") nextReport.modelingData.assumptions.wacc = u.wacc;
      if (typeof u.terminalGrowth === "number") {
        nextReport.modelingData.assumptions.terminalGrowth = u.terminalGrowth;
      }
      if (typeof u.ebitdaMargin === "number") {
        nextReport.modelingData.assumptions.ebitdaMargin = u.ebitdaMargin;
      }
      if (typeof u.revenueGrowthRate === "number") {
        nextReport.modelingData.assumptions.revenueGrowthRate = u.revenueGrowthRate;
      }
    }

    callbacks.onUpdateReportData(nextReport);

    const reportAuditChanges: ModelChangeDetail[] = [];
    if (typeof u.targetPrice === "number") {
      reportAuditChanges.push({
        cellId: "Summary!TargetPrice",
        metric: "12M Target Price",
        sheet: "Valuation Summary",
        oldValue:
          previousReport.recommendation?.targetPrice != null
            ? String(previousReport.recommendation.targetPrice)
            : "—",
        newValue: String(u.targetPrice),
        delta: patch.reason || "Target Price Recalibrated",
        isNegative: false,
        reason: patch.reason || "Copilot Thesis Recalibration",
        citation: patch.citation || "AI Copilot Diff-Card",
      });
    }
    if (u.rating) {
      reportAuditChanges.push({
        cellId: "Summary!Rating",
        metric: "Analyst Rating",
        sheet: "Valuation Summary",
        oldValue: previousReport.recommendation?.rating || "—",
        newValue: u.rating,
        delta: u.rating,
        isNegative: u.rating === "SELL",
        reason: patch.reason || "Copilot Rating Update",
        citation: patch.citation || "AI Copilot Diff-Card",
      });
    }
    if (Array.isArray(u.addInvestmentRisks) && u.addInvestmentRisks.length > 0) {
      reportAuditChanges.push({
        cellId: "Report!InvestmentRisks",
        metric: "Downside & Investment Risks",
        sheet: "Research Report",
        oldValue: `${previousReport.investmentRisks?.length ?? 0} risk(s)`,
        newValue: `+${u.addInvestmentRisks.length} risk(s): ${u.addInvestmentRisks[0].slice(0, 60)}`,
        delta: `+${u.addInvestmentRisks.length} risk(s)`,
        isNegative: true,
        reason: patch.reason || "Copilot Risk Addition",
        citation: patch.citation || "AI Copilot Diff-Card",
      });
    }
    if (Array.isArray(u.addCatalysts) && u.addCatalysts.length > 0) {
      reportAuditChanges.push({
        cellId: "Report!Catalysts",
        metric: "Investment Catalysts",
        sheet: "Research Report",
        oldValue: "Existing catalysts",
        newValue: `+${u.addCatalysts.length} catalyst(s): ${u.addCatalysts[0].slice(0, 60)}`,
        delta: `+${u.addCatalysts.length} catalyst(s)`,
        isNegative: false,
        reason: patch.reason || "Copilot Catalyst Addition",
        citation: patch.citation || "AI Copilot Diff-Card",
      });
    }
    if (u.businessDescription || u.financialAnalysis || u.valuationAnalysis || u.swotUpdates || u.sectionUpdate) {
      const updatedLabels = [
        u.businessDescription && "Business Description",
        u.financialAnalysis && "Financial Analysis",
        u.valuationAnalysis && "Valuation Analysis",
        u.swotUpdates && "SWOT",
        u.sectionUpdate && (u.sectionUpdate.title || u.sectionUpdate.key),
      ]
        .filter(Boolean)
        .join(", ");
      reportAuditChanges.push({
        cellId: `Report!${u.sectionUpdate?.key || "Sections"}`,
        metric: updatedLabels || "Report Section",
        sheet: "Research Report",
        oldValue: "Prior draft",
        newValue: `Updated ${updatedLabels}`,
        delta: "Section Updated",
        isNegative: false,
        reason: patch.reason || "Copilot Section Update",
        citation: patch.citation || "AI Copilot Diff-Card",
      });
    }
    const prevAssumptions =
      (previousReport as EquityResearchData & { modelingData?: { assumptions?: Record<string, number> } })
        .modelingData?.assumptions || {};
    const assumptionFields: Array<{ key: "wacc" | "terminalGrowth" | "ebitdaMargin" | "revenueGrowthRate"; label: string }> = [
      { key: "wacc", label: "WACC (%)" },
      { key: "terminalGrowth", label: "Terminal Growth Rate (%)" },
      { key: "ebitdaMargin", label: "EBITDA Margin (%)" },
      { key: "revenueGrowthRate", label: "Revenue Growth Rate (%)" },
    ];
    for (const f of assumptionFields) {
      const nextVal = u[f.key];
      if (typeof nextVal === "number") {
        reportAuditChanges.push({
          cellId: `DCF!${f.key}`,
          metric: f.label,
          sheet: "Valuation Summary",
          oldValue: prevAssumptions[f.key] != null ? String(prevAssumptions[f.key]) : "—",
          newValue: String(nextVal),
          delta: "Updated",
          isNegative: false,
          reason: patch.reason || "Copilot DCF Assumption Update",
          citation: patch.citation || "AI Copilot Diff-Card",
        });
      }
    }
    if (reportAuditChanges.length > 0) {
      const priorTPVal = previousReport.recommendation?.targetPrice;
      const nextTPVal = nextReport.recommendation?.targetPrice;
      const valuationImpact =
        typeof priorTPVal === "number" && typeof nextTPVal === "number" && priorTPVal > 0
          ? {
              priorTP: `₹${priorTPVal.toLocaleString("en-IN")}`,
              newTP: `₹${nextTPVal.toLocaleString("en-IN")}`,
              deltaPct: `${nextTPVal >= priorTPVal ? "+" : ""}${(((nextTPVal - priorTPVal) / priorTPVal) * 100).toFixed(1)}%`,
            }
          : undefined;
      appendWorkspaceChangelogEvent(cleanTicker, {
        eventType: "copilot_patch",
        title: `Copilot Thesis Update: ${patch.title}`,
        triggerType: "ai_copilot",
        triggerSource: `AI Copilot Diff-Card (${patch.title})`,
        filingRef: patch.citation,
        exchange: "Thesis & Valuation",
        actorName: "Analyst + EquiGen Copilot",
        actorRole: "Equity Research Analyst",
        valuationImpact,
        changes: reportAuditChanges,
      });
    }

    return {
      ...patch,
      status: "applied",
      undoSnapshot: { previousReport },
    };
  }

  return { ...patch, status: "applied" };
}

/**
 * Reverts an applied Diff-Card patch back to its exact pre-patch undoSnapshot.
 */
export function undoWorkspacePatchClient(
  ticker: string,
  patch: WorkspacePatchProposal,
  callbacks?: PatchExecutionCallbacks
): WorkspacePatchProposal {
  const cleanTicker = normalizeTicker(patch.ticker || ticker);
  const snap = patch.undoSnapshot;
  if (!snap) {
    return { ...patch, status: "undone" };
  }

  if (patch.kind === "excel_cells" && snap.sheetName && snap.cells) {
    const versionTag = snap.versionTag || patch.versionTag;
    const storageKey = resolveWorkbookKey(cleanTicker, versionTag);
    const currentWb = normalizeWorkbookModel(getWorkspaceWorkbook(cleanTicker, versionTag));
    const sheet = currentWb[snap.sheetName];
    if (sheet) {
      const nextData = { ...sheet.data };
      const undoAuditChanges: ModelChangeDetail[] = [];
      for (const [coord, prevCell] of Object.entries(snap.cells)) {
        const appliedCell = nextData[coord];
        if (prevCell === undefined) {
          delete nextData[coord];
        } else {
          nextData[coord] = { ...prevCell };
        }
        const rowMatch = coord.match(/\d+/);
        const rowLabel = rowMatch ? nextData[`A${rowMatch[0]}`]?.value : undefined;
        undoAuditChanges.push({
          cellId: `${snap.sheetName}!${coord}`,
          metric: rowLabel != null && String(rowLabel).trim() ? String(rowLabel).trim() : `${snap.sheetName}!${coord}`,
          sheet: snap.sheetName,
          oldValue: appliedCell?.value != null ? String(appliedCell.value) : "—",
          newValue: prevCell?.value != null ? String(prevCell.value) : "—",
          oldFormula: appliedCell?.formula,
          newFormula: prevCell?.formula,
          delta: "Undone",
          isNegative: false,
          reason: `One-click Undo of Copilot patch "${patch.title}"`,
          citation: patch.citation || "Analyst Undo",
        });
      }
      const updatedWb: ExcelWorkbookModel = {
        ...currentWb,
        [snap.sheetName]: {
          ...sheet,
          data: nextData,
          modifiedCount: Object.values(nextData).filter((c) => c?.isAiModified).length,
        },
      };
      if (typeof localStorage !== "undefined") {
        try {
          localStorage.setItem(storageKey, JSON.stringify(updatedWb));
          localStorage.setItem(`equigen_excel_grid_${cleanTicker}`, JSON.stringify(updatedWb));
        } catch {}
      }
      if (undoAuditChanges.length > 0) {
        appendWorkspaceChangelogEvent(cleanTicker, {
          eventType: "copilot_undo",
          title: `Undid Copilot Patch: ${patch.title}`,
          triggerType: "ai_copilot",
          triggerSource: "One-Click Diff-Card Undo by Analyst",
          filingRef: patch.citation,
          exchange: "Workspace Copilot",
          actorName: "Analyst (One-Click Undo)",
          actorRole: "Equity Research Analyst",
          changes: undoAuditChanges,
        });
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("equigen:workspace-updated", { detail: { ticker: cleanTicker } })
        );
      }
    }
    return { ...patch, status: "undone" };
  }

  if (patch.kind === "excel_chart" && snap.sheetName && snap.removedChartId) {
    const versionTag = snap.versionTag || patch.versionTag;
    const storageKey = resolveWorkbookKey(cleanTicker, versionTag);
    const currentWb = normalizeWorkbookModel(getWorkspaceWorkbook(cleanTicker, versionTag));
    const sheet = currentWb[snap.sheetName];
    if (sheet && Array.isArray(sheet.charts)) {
      const updatedWb: ExcelWorkbookModel = {
        ...currentWb,
        [snap.sheetName]: {
          ...sheet,
          charts: sheet.charts.filter((c) => c.id !== snap.removedChartId),
        },
      };
      if (typeof localStorage !== "undefined") {
        try {
          localStorage.setItem(storageKey, JSON.stringify(updatedWb));
          localStorage.setItem(`equigen_excel_grid_${cleanTicker}`, JSON.stringify(updatedWb));
        } catch {}
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("equigen:workspace-updated", { detail: { ticker: cleanTicker } })
        );
      }
    }
    return { ...patch, status: "undone" };
  }

  if (patch.kind === "report_fields" && snap.previousReport && callbacks?.onUpdateReportData) {
    callbacks.onUpdateReportData(snap.previousReport);
    appendWorkspaceChangelogEvent(cleanTicker, {
      eventType: "copilot_undo",
      title: `Undid Copilot Thesis Update: ${patch.title}`,
      triggerType: "ai_copilot",
      triggerSource: "One-Click Diff-Card Undo by Analyst",
      filingRef: patch.citation,
      exchange: "Thesis & Valuation",
      actorName: "Analyst (One-Click Undo)",
      actorRole: "Equity Research Analyst",
      changes: [
        {
          cellId: "Summary!TargetPrice",
          metric: "Report Valuation & Thesis Fields",
          sheet: "Valuation Summary",
          oldValue: "Copilot Proposal",
          newValue:
            snap.previousReport.recommendation?.targetPrice != null
              ? `TP ${snap.previousReport.recommendation.targetPrice} (${snap.previousReport.recommendation.rating})`
              : "Restored Prior Thesis",
          delta: "Undone",
          isNegative: false,
          reason: `One-click Undo of "${patch.title}"`,
          citation: patch.citation || "Analyst Undo",
        },
      ],
    });
    return { ...patch, status: "undone" };
  }

  return { ...patch, status: "undone" };
}
