/**
 * Native LangChain Tool Suite for EquiGen Agent Chat & Workspace Copilot
 *
 * Gives the AI real-time, untruncated read/search access across spreadsheets,
 * formulas, charts, custom uploaded docs, DB PDF extractions, 5W audit logs,
 * deterministic valuation/variance calculators, persistent AgentMemory, and
 * diff-gated workspace mutation proposals (with one-click Undo).
 */

import { tool, StructuredToolInterface } from "@langchain/core/tools";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  buildChartFromGridSelection,
  excelColToIndex,
  ExcelWorkbookModel,
  findWorkbookSheetKey,
  formatExcelDisplayValue,
  indexToExcelCol,
  parseExcelCoord,
} from "@/components/dashboard/workspace/financialModelData";
import {
  getWorkspaceChangelog,
  getWorkspaceNotes,
  getWorkspaceVersions,
  getWorkspaceWorkbook,
} from "@/lib/workspace/workspaceManager";
import {
  LiveWorkspacePayload,
  WorkspacePatchDiffItem,
  WorkspacePatchProposal,
} from "@/lib/workspace/liveWorkspaceTelemetry";
import {
  AgentMemoryRecord,
  AgentMemoryScope,
  deleteAgentMemoryByKeyOrId,
  GLOBAL_MEMORY_TICKER,
  upsertAgentMemory,
} from "@/lib/ai/memory/agent-memory";
import { runThreeStatementModel } from "@/lib/financial-modeling/three-statement-engine";
import { runBankingValuation } from "@/lib/financial-modeling/banking-valuation-engine";
import { calculateVariance } from "@/lib/variance/variance-calculator";
import { EquityResearchData } from "@/types";

export interface WorkspaceToolRuntimeContext {
  orgId?: string;
  userId?: string;
  ticker?: string;
  companyName?: string;
  reportData?: EquityResearchData | null;
  liveWorkspace?: LiveWorkspacePayload;
  onWorkspacePatch?: (patch: WorkspacePatchProposal) => void;
  onMemoryEvent?: (ev: {
    action: "saved" | "deleted";
    memory?: AgentMemoryRecord;
    key?: string;
  }) => void;
}

function makePatchId(): string {
  return `patch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

async function resolveWorkbookForTools(
  ctx: WorkspaceToolRuntimeContext,
  requestedTicker?: string
): Promise<{ ticker: string; workbook: ExcelWorkbookModel }> {
  const ticker = (requestedTicker || ctx.liveWorkspace?.ticker || ctx.ticker || "RELIANCE")
    .trim()
    .toUpperCase();

  if (
    ctx.liveWorkspace?.workbook &&
    (!requestedTicker || ticker === ctx.liveWorkspace.ticker.toUpperCase())
  ) {
    return { ticker, workbook: ctx.liveWorkspace.workbook };
  }

  // Fallback: check persisted ModelVersion in DB if orgId exists
  if (ctx.orgId) {
    try {
      const ws = await prisma.companyWorkspace?.findFirst?.({
        where: { orgId: ctx.orgId, ticker },
        include: {
          versions: {
            orderBy: { versionNumber: "desc" },
            take: 1,
          },
        },
      });
      const latestWb = ws?.versions?.[0]?.workbookJson as ExcelWorkbookModel | undefined;
      if (latestWb && typeof latestWb === "object" && Object.keys(latestWb).length > 0) {
        return { ticker, workbook: latestWb };
      }
    } catch {}
  }

  return {
    ticker,
    workbook: getWorkspaceWorkbook(ticker, ctx.liveWorkspace?.activeVersionTag),
  };
}

/**
 * Builds the native LangChain tool array bound to the current user turn & live workspace.
 */
export function createWorkspaceChatTools(
  ctx: WorkspaceToolRuntimeContext
): StructuredToolInterface[] {
  const workspaceListStructure = tool(
    async ({ ticker }) => {
      const { ticker: activeTicker, workbook } = await resolveWorkbookForTools(ctx, ticker);
      const sheetNames = Object.keys(workbook);
      const sheets = sheetNames.map((name) => {
        const s = workbook[name];
        const populatedCells = Object.keys(s?.data || {}).length;
        const formulaCells = Object.values(s?.data || {}).filter((c) => Boolean(c?.formula)).length;
        return {
          name,
          rowCount: s?.rowCount || 0,
          colCount: s?.colCount || s?.columns?.length || 0,
          columns: s?.columns || [],
          populatedCells,
          formulaCells,
          charts: (s?.charts || []).map((c) => ({
            id: c.id,
            title: c.title,
            type: c.type,
          })),
        };
      });

      const versions =
        ctx.liveWorkspace?.versionsSummary ||
        getWorkspaceVersions(activeTicker).map((v) => ({
          versionTag: v.versionTag,
          title: v.title,
          status: v.status,
          targetPrice: v.targetPrice,
        }));

      const notes = (ctx.liveWorkspace?.notes || getWorkspaceNotes(activeTicker)).map((n) => ({
        id: n.id,
        title: n.title,
        tags: n.tags,
      }));

      const docs = (ctx.liveWorkspace?.documents || []).map((d) => ({
        id: d.id,
        title: d.title,
        chars: d.content.length,
      }));

      return JSON.stringify({
        ticker: activeTicker,
        activeVersionTag: ctx.liveWorkspace?.activeVersionTag || "v2",
        activeSheetName: ctx.liveWorkspace?.activeSheetName || sheetNames[0] || "P&L",
        selectedRange: ctx.liveWorkspace?.selectedRange || "B2",
        sheets,
        versions,
        notes,
        documents: docs,
      });
    },
    {
      name: "workspace_list_structure",
      description:
        "Returns the complete structural index of the active company workspace: all Excel sheet tabs, exact dimensions, formula counts, charts, active selection, versions, notes, and uploaded documents.",
      schema: z.object({
        ticker: z.string().optional().describe("Optional ticker override (defaults to active company)"),
      }),
    }
  );

  const workspaceReadRange = tool(
    async ({ sheetName, range, ticker }) => {
      const { ticker: activeTicker, workbook } = await resolveWorkbookForTools(ctx, ticker);
      const targetKey = findWorkbookSheetKey(workbook, sheetName) || sheetName;
      const sheet = workbook[targetKey];
      if (!sheet) {
        return JSON.stringify({
          error: `Sheet "${sheetName}" not found for ${activeTicker}. Available sheets: ${Object.keys(workbook).join(", ")}`,
        });
      }

      const rawRange = (range || "A1:Z40").trim().replace(/\$/g, "");
      const parts = rawRange.split(":");
      const startCoord = parseExcelCoord(parts[0]) || { col: "A", row: 1 };
      const endCoord = parseExcelCoord(parts[1] || parts[0]) || { col: "Z", row: 60 };

      let c1 = Math.min(excelColToIndex(startCoord.col), excelColToIndex(endCoord.col));
      let c2 = Math.max(excelColToIndex(startCoord.col), excelColToIndex(endCoord.col));
      let r1 = Math.min(startCoord.row, endCoord.row);
      let r2 = Math.max(startCoord.row, endCoord.row);

      if (parts.length === 1 && range.toUpperCase() === "ALL") {
        r1 = 1;
        r2 = Math.min(sheet.rowCount || 80, 80);
        c1 = 0;
        c2 = Math.min((sheet.colCount || 20) - 1, 25);
      }

      const rows: Array<{
        row: number;
        cells: Array<{
          coord: string;
          value: string | number | undefined;
          display: string;
          formula?: string;
          fillHex?: string;
          isAiModified?: boolean;
          citation?: string;
        }>;
      }> = [];

      let cellCount = 0;
      const MAX_CELLS = 260;

      for (let r = r1; r <= r2 && cellCount < MAX_CELLS; r++) {
        const rowCells: (typeof rows)[number]["cells"] = [];
        for (let c = c1; c <= c2 && cellCount < MAX_CELLS; c++) {
          const coord = `${indexToExcelCol(c)}${r}`;
          const cell = sheet.data?.[coord];
          if (!cell || (cell.value === undefined && !cell.formula)) continue;
          cellCount++;
          rowCells.push({
            coord,
            value: cell.value,
            display: formatExcelDisplayValue(cell.value, cell.numFmt, cell.format),
            ...(cell.formula ? { formula: cell.formula } : {}),
            ...(cell.bgColor ? { fillHex: cell.bgColor } : {}),
            ...(cell.isAiModified ? { isAiModified: true } : {}),
            ...(cell.aiCitation?.filingRef ? { citation: cell.aiCitation.filingRef } : {}),
          });
        }
        if (rowCells.length > 0) {
          rows.push({ row: r, cells: rowCells });
        }
      }

      return JSON.stringify({
        ticker: activeTicker,
        sheet: targetKey,
        range: `${indexToExcelCol(c1)}${r1}:${indexToExcelCol(c2)}${r2}`,
        columnHeaders: sheet.columnHeaders || {},
        truncatedAtLimit: cellCount >= MAX_CELLS,
        rows,
      });
    },
    {
      name: "workspace_read_range",
      description:
        "Reads exact cells from any Excel worksheet and cell range (e.g. A1:M40 or J1:Z30) with raw values, formatted display strings, Excel formulas, fill colors, and citations. Use this whenever context summary lacks a specific row, column, or sheet.",
      schema: z.object({
        sheetName: z.string().describe("Exact or partial worksheet name (e.g. Assumptions, Cash Flow, P&L)"),
        range: z
          .string()
          .describe('A1 notation range such as "A1:M35", "K1:P25", or "B2"'),
        ticker: z.string().optional(),
      }),
    }
  );

  const workspaceSearchCells = tool(
    async ({ query, ticker }) => {
      const { ticker: activeTicker, workbook } = await resolveWorkbookForTools(ctx, ticker);
      const q = query.trim().toLowerCase();
      if (!q) return JSON.stringify({ matches: [] });

      const matches: Array<{
        sheet: string;
        coord: string;
        value: string | number | undefined;
        formula?: string;
      }> = [];

      for (const [sheetName, sheet] of Object.entries(workbook)) {
        if (!sheet?.data) continue;
        for (const [coord, cell] of Object.entries(sheet.data)) {
          if (!cell) continue;
          const hay = `${coord} ${cell.value ?? ""} ${cell.formula ?? ""} ${cell.aiCitation?.filingRef ?? ""}`.toLowerCase();
          if (hay.includes(q)) {
            matches.push({
              sheet: sheetName,
              coord,
              value: cell.value,
              ...(cell.formula ? { formula: cell.formula } : {}),
            });
            if (matches.length >= 40) break;
          }
        }
        if (matches.length >= 40) break;
      }

      return JSON.stringify({ ticker: activeTicker, query, count: matches.length, matches });
    },
    {
      name: "workspace_search_cells",
      description:
        "Searches all Excel sheets, cells, formulas, labels, and citations in the active workspace for a metric name, keyword, or formula reference.",
      schema: z.object({
        query: z.string().describe("Metric name, formula keyword, or cell value to search for"),
        ticker: z.string().optional(),
      }),
    }
  );

  const workspaceReadDocument = tool(
    async ({ query, docId, ticker }) => {
      const activeTicker = (ticker || ctx.liveWorkspace?.ticker || ctx.ticker || "RELIANCE")
        .trim()
        .toUpperCase();
      const q = (query || "").trim().toLowerCase();

      const customDocs = ctx.liveWorkspace?.documents || [];
      const notes = ctx.liveWorkspace?.notes || getWorkspaceNotes(activeTicker);
      const hits: Array<{ sourceType: string; title: string; excerpt: string }> = [];

      for (const d of customDocs) {
        if (docId && d.id !== docId && !d.title.toLowerCase().includes(docId.toLowerCase())) continue;
        if (!q || d.content.toLowerCase().includes(q) || d.title.toLowerCase().includes(q)) {
          const idx = q ? d.content.toLowerCase().indexOf(q) : 0;
          const start = Math.max(0, idx - 250);
          hits.push({
            sourceType: "uploaded_document",
            title: d.title,
            excerpt: d.content.slice(start, start + 2500),
          });
        }
      }

      for (const n of notes) {
        if (!q || `${n.title} ${n.content} ${n.tags.join(" ")}`.toLowerCase().includes(q)) {
          hits.push({
            sourceType: "workspace_note",
            title: `${n.title} (${n.date})`,
            excerpt: n.content.slice(0, 1500),
          });
        }
      }

      // Check uploaded DB DocumentPage records if orgId present
      if (ctx.orgId && q) {
        try {
          const dbPages = await prisma.documentPage?.findMany?.({
            where: {
              document: {
                orgId: ctx.orgId,
              },
              OR: [
                { nativeText: { contains: query, mode: "insensitive" } },
                { ocrText: { contains: query, mode: "insensitive" } },
              ],
            },
            include: {
              document: { select: { fileName: true } },
            },
            take: 4,
          });
          if (Array.isArray(dbPages)) {
            for (const p of dbPages) {
              const pageText = p.nativeText || p.ocrText || "";
              hits.push({
                sourceType: "pdf_filing_page",
                title: `${p.document?.fileName || "Document"} (Page ${p.pageNo})`,
                excerpt: pageText.slice(0, 2000),
              });
            }
          }
        } catch {}
      }

      return JSON.stringify({
        ticker: activeTicker,
        query: query || null,
        results: hits.slice(0, 8),
      });
    },
    {
      name: "workspace_read_document",
      description:
        "Reads or searches uploaded Word/Markdown/CSV documents, analyst workspace notes, and extracted PDF filing pages.",
      schema: z.object({
        query: z.string().optional().describe("Keyword or topic to search within documents and notes"),
        docId: z.string().optional().describe("Optional document id or title filter"),
        ticker: z.string().optional(),
      }),
    }
  );

  const workspaceGetAuditTrail = tool(
    async ({ ticker }) => {
      const activeTicker = (ticker || ctx.liveWorkspace?.ticker || ctx.ticker || "RELIANCE")
        .trim()
        .toUpperCase();
      const versions = ctx.liveWorkspace?.versionsSummary || getWorkspaceVersions(activeTicker);
      const changelog =
        ctx.liveWorkspace?.changelogSummary ||
        getWorkspaceChangelog(activeTicker).slice(0, 15);
      return JSON.stringify({
        ticker: activeTicker,
        versions,
        changelog,
      });
    },
    {
      name: "workspace_get_audit_trail",
      description:
        "Returns the SEBI RA 5W Change Log audit trail (WHO, WHAT, WHY, WHEN, WHERE, SHA-256 hash) and version history (v1, v2, v3...) for a company.",
      schema: z.object({
        ticker: z.string().optional(),
      }),
    }
  );

  const valuationEngineTool = tool(
    async (args) => {
      try {
        if (args.sector === "banking" || args.sector === "nbfc") {
          const out = runBankingValuation({
            baseAdvancesCr: args.baseAdvancesCr ?? args.baseRevenue ?? 100000,
            baseNetWorthCr: args.baseNetWorthCr ?? (args.bookValuePerShare ?? 500) * (args.sharesOutstandingCr ?? 100),
            advancesGrowthRate: args.advancesGrowthRate ?? 0.14,
            nim: args.nim ?? 0.038,
            costToIncomeRatio: args.costToIncomeRatio ?? 0.46,
            creditCost: args.creditCost ?? 0.008,
            costOfEquity: args.costOfEquity ?? 0.125,
            terminalGrowth: args.terminalGrowth ?? 0.06,
            sustainableRoe: args.targetRoe,
            sharesOutstandingCr: args.sharesOutstandingCr ?? 100,
          });
          return JSON.stringify(out);
        }
        const volumeG = args.volumeGrowthRate ?? 0.08;
        const priceG = args.pricingGrowthRate ?? 0.04;
        const out = runThreeStatementModel({
          baseRevenue: args.baseRevenue ?? 10000,
          sharesOutstandingCr: args.sharesOutstandingCr ?? 50,
          revenueGrowthRate: args.revenueGrowthRate ?? volumeG + priceG,
          volumeGrowthRate: volumeG,
          pricingGrowthRate: priceG,
          ebitdaMargin: args.ebitdaMargin ?? 0.18,
          taxRate: args.taxRate ?? 0.25,
          dso: args.dso ?? 55,
          dio: args.dio ?? 40,
          dpo: args.dpo ?? 45,
          capexAsPercentRevenue: args.capexAsPercentRevenue ?? 0.05,
          wacc: args.wacc ?? 0.115,
          terminalGrowth: args.terminalGrowth ?? 0.04,
        });
        return JSON.stringify(out);
      } catch (err) {
        return JSON.stringify({
          error: err instanceof Error ? err.message : "Valuation calculation failed",
        });
      }
    },
    {
      name: "valuation_engine",
      description:
        "Runs deterministic 3-statement DCF or Banking (P/BV-RoE / Residual Income) valuation math without LLM arithmetic errors.",
      schema: z.object({
        sector: z.enum(["industrial", "consumer", "banking", "nbfc"]).optional(),
        baseRevenue: z.number().optional(),
        sharesOutstandingCr: z.number().optional(),
        revenueGrowthRate: z.number().optional(),
        volumeGrowthRate: z.number().optional(),
        pricingGrowthRate: z.number().optional(),
        ebitdaMargin: z.number().optional(),
        taxRate: z.number().optional(),
        dso: z.number().optional(),
        dio: z.number().optional(),
        dpo: z.number().optional(),
        capexAsPercentRevenue: z.number().optional(),
        wacc: z.number().optional(),
        terminalGrowth: z.number().optional(),
        baseAdvancesCr: z.number().optional(),
        baseNetWorthCr: z.number().optional(),
        advancesGrowthRate: z.number().optional(),
        costToIncomeRatio: z.number().optional(),
        bookValuePerShare: z.number().optional(),
        targetRoe: z.number().optional(),
        costOfEquity: z.number().optional(),
        nim: z.number().optional(),
        creditCost: z.number().optional(),
      }),
    }
  );

  const varianceCheckTool = tool(
    async ({ symbol, fiscalQuarter, actualRevenue, estimateRevenue, actualPat, estimatePat }) => {
      try {
        const res = calculateVariance({
          ticker: symbol,
          fiscalQuarter,
          actuals: {
            revenueCr: actualRevenue,
            patCr: actualPat,
          },
          forecast: {
            revenueEstimateCr: estimateRevenue,
            patEstimateCr: estimatePat,
          },
        });
        return JSON.stringify(res);
      } catch (err) {
        return JSON.stringify({
          error: err instanceof Error ? err.message : "Variance check failed",
        });
      }
    },
    {
      name: "variance_check",
      description:
        "Computes exact percentage/bps beat or miss variance between reported actuals and model estimates.",
      schema: z.object({
        symbol: z.string(),
        fiscalQuarter: z.string(),
        actualRevenue: z.number(),
        estimateRevenue: z.number(),
        actualPat: z.number(),
        estimatePat: z.number(),
      }),
    }
  );

  const memorySaveTool = tool(
    async ({ scope, key, content, ticker, pinned }) => {
      if (!ctx.orgId) {
        return JSON.stringify({ saved: false, reason: "No organization session context." });
      }
      const targetTicker =
        scope === "analyst_preference"
          ? GLOBAL_MEMORY_TICKER
          : ticker || ctx.ticker || ctx.liveWorkspace?.ticker || GLOBAL_MEMORY_TICKER;
      const saved = await upsertAgentMemory({
        orgId: ctx.orgId,
        userId: ctx.userId,
        ticker: targetTicker,
        scope: scope as AgentMemoryScope,
        key,
        content,
        pinned: pinned ?? false,
      });
      if (saved) {
        ctx.onMemoryEvent?.({ action: "saved", memory: saved });
      }
      return JSON.stringify({ saved: Boolean(saved), memory: saved });
    },
    {
      name: "memory_save",
      description:
        "Saves an important long-term fact, analyst formatting/methodology preference, modeling convention, or key decision to durable memory across future sessions.",
      schema: z.object({
        scope: z.enum([
          "analyst_preference",
          "company_fact",
          "model_convention",
          "decision_log",
        ]),
        key: z.string().describe("Short snake_case identifier, e.g. preferred_valuation_multiple"),
        content: z.string().describe("Concise factual rule or finding to remember"),
        ticker: z.string().optional().describe("Company ticker (omit for global analyst_preference)"),
        pinned: z.boolean().optional(),
      }),
    }
  );

  const memoryForgetTool = tool(
    async ({ key, ticker }) => {
      if (!ctx.orgId) {
        return JSON.stringify({ deleted: false });
      }
      const deleted = await deleteAgentMemoryByKeyOrId({
        orgId: ctx.orgId,
        key,
        ticker: ticker || ctx.ticker || ctx.liveWorkspace?.ticker,
      });
      if (deleted) {
        ctx.onMemoryEvent?.({ action: "deleted", key });
      }
      return JSON.stringify({ deleted, key });
    },
    {
      name: "memory_forget",
      description: "Deletes an outdated or corrected memory entry by key.",
      schema: z.object({
        key: z.string(),
        ticker: z.string().optional(),
      }),
    }
  );

  // ── Diff-Gated Proposal Tools (User clicks Apply with One-Click Undo) ─────

  const proposeExcelCellEditsTool = tool(
    async ({ sheetName, title, reason, citation, edits }) => {
      const { ticker: activeTicker, workbook } = await resolveWorkbookForTools(ctx);
      const targetKey = findWorkbookSheetKey(workbook, sheetName) || sheetName;
      const sheet = workbook[targetKey];
      if (!sheet) {
        return JSON.stringify({
          error: `Sheet "${sheetName}" not found. Available: ${Object.keys(workbook).join(", ")}`,
        });
      }

      const diffs: WorkspacePatchDiffItem[] = [];
      const cleanEdits = edits.slice(0, 25).map((ed) => {
        const coord = ed.coord.trim().toUpperCase();
        const prev = sheet.data?.[coord];
        const beforeVal = prev?.formula
          ? `${formatExcelDisplayValue(prev.value, prev.numFmt, prev.format)} (${prev.formula})`
          : formatExcelDisplayValue(prev?.value, prev?.numFmt, prev?.format) || "(empty)";
        const label =
          sheet.data?.[`A${parseExcelCoord(coord)?.row || 1}`]?.value?.toString() || coord;

        diffs.push({
          target: `${targetKey}!${coord}`,
          label,
          before: beforeVal,
          after: ed.formula ? `${ed.newValue} (${ed.formula})` : String(ed.newValue),
        });

        return {
          coord,
          newValue: ed.newValue,
          formula: ed.formula,
          numFmt: ed.numFmt,
        };
      });

      const patch: WorkspacePatchProposal = {
        id: makePatchId(),
        kind: "excel_cells",
        title: title || `Update ${cleanEdits.length} cell(s) in ${targetKey}`,
        reason,
        citation,
        ticker: activeTicker,
        versionTag: ctx.liveWorkspace?.activeVersionTag,
        status: "pending",
        diffs,
        payload: {
          sheetName: targetKey,
          edits: cleanEdits,
        },
        createdAt: new Date().toISOString(),
      };

      ctx.onWorkspacePatch?.(patch);
      return JSON.stringify({
        proposed: true,
        requiresUserConfirmation: true,
        patchId: patch.id,
        diffs,
      });
    },
    {
      name: "propose_excel_cell_edits",
      description:
        "Proposes one or more spreadsheet cell value or formula updates via an interactive diff-confirmation card (with one-click Undo). Use this whenever the analyst asks to edit Excel cells.",
      schema: z.object({
        sheetName: z.string(),
        title: z.string(),
        reason: z.string(),
        citation: z.string().optional(),
        edits: z
          .array(
            z.object({
              coord: z.string().describe("Cell coordinate e.g. B2, C14"),
              newValue: z.union([z.string(), z.number()]),
              formula: z.string().optional().describe("Optional Excel formula starting with ="),
              numFmt: z.string().optional(),
            })
          )
          .min(1)
          .max(25),
      }),
    }
  );

  const proposeExcelChartTool = tool(
    async ({ sheetName, range, chartType, title, reason }) => {
      const { ticker: activeTicker, workbook } = await resolveWorkbookForTools(ctx);
      const targetKey = findWorkbookSheetKey(workbook, sheetName) || sheetName;
      const sheet = workbook[targetKey];
      if (!sheet) {
        return JSON.stringify({
          error: `Sheet "${sheetName}" not found.`,
        });
      }

      const parts = range.replace(/\$/g, "").trim().split(":");
      const s = parseExcelCoord(parts[0]);
      const e = parseExcelCoord(parts[1] || parts[0]);
      if (!s || !e) {
        return JSON.stringify({ error: `Invalid range "${range}". Expected e.g. A1:E6.` });
      }

      const c1 = Math.min(excelColToIndex(s.col), excelColToIndex(e.col));
      const c2 = Math.max(excelColToIndex(s.col), excelColToIndex(e.col));
      const r1 = Math.min(s.row, e.row);
      const r2 = Math.max(s.row, e.row);

      const { chart, error } = buildChartFromGridSelection(
        sheet,
        targetKey,
        { r1, r2, c1, c2, isMulti: r1 !== r2 || c1 !== c2 },
        r1,
        chartType
      );

      if (!chart) {
        return JSON.stringify({
          proposed: false,
          error: error || "No numeric data found in selected range.",
        });
      }

      const finalChart = title ? { ...chart, title } : chart;
      const patch: WorkspacePatchProposal = {
        id: makePatchId(),
        kind: "excel_chart",
        title: `Add ${chartType} chart: ${finalChart.title}`,
        reason: reason || `Generate ${chartType} chart from ${targetKey}!${range}`,
        ticker: activeTicker,
        versionTag: ctx.liveWorkspace?.activeVersionTag,
        status: "pending",
        diffs: [
          {
            target: `${targetKey} Charts`,
            before: `${sheet.charts?.length || 0} chart(s)`,
            after: `+ "${finalChart.title}" (${finalChart.type}, ${range})`,
          },
        ],
        payload: {
          sheetName: targetKey,
          chart: finalChart,
        },
        createdAt: new Date().toISOString(),
      };

      ctx.onWorkspacePatch?.(patch);
      return JSON.stringify({
        proposed: true,
        requiresUserConfirmation: true,
        patchId: patch.id,
        chartTitle: finalChart.title,
      });
    },
    {
      name: "propose_excel_chart",
      description:
        "Proposes inserting a new interactive chart (column, bar, line, area, or pie) into the active Excel worksheet via diff-card confirmation.",
      schema: z.object({
        sheetName: z.string(),
        range: z.string().describe("Range e.g. A1:E6"),
        chartType: z.enum(["column", "bar", "line", "area", "pie"]),
        title: z.string().optional(),
        reason: z.string().optional(),
      }),
    }
  );

  const proposeWorkspaceNoteTool = tool(
    async ({ title, content, tags }) => {
      const activeTicker = (ctx.liveWorkspace?.ticker || ctx.ticker || "RELIANCE")
        .trim()
        .toUpperCase();
      const patch: WorkspacePatchProposal = {
        id: makePatchId(),
        kind: "workspace_note",
        title: `Create Workspace Note: ${title}`,
        reason: "Captured research synthesis from AI conversation",
        ticker: activeTicker,
        status: "pending",
        diffs: [
          {
            target: "Workspace Notes",
            before: "(new note)",
            after: `${title}: ${content.slice(0, 120)}${content.length > 120 ? "..." : ""}`,
          },
        ],
        payload: {
          noteTitle: title,
          noteContent: content,
          noteTags: tags || ["AI-Copilot"],
        },
        createdAt: new Date().toISOString(),
      };

      ctx.onWorkspacePatch?.(patch);
      return JSON.stringify({ proposed: true, requiresUserConfirmation: true, patchId: patch.id });
    },
    {
      name: "propose_workspace_note",
      description: "Proposes saving a structured research note in the Workspace Notes tab.",
      schema: z.object({
        title: z.string(),
        content: z.string(),
        tags: z.array(z.string()).optional(),
      }),
    }
  );

  const proposeReportUpdatesTool = tool(
    async ({ title, reason, targetPrice, rating, wacc, terminalGrowth, ebitdaMargin, revenueGrowthRate, executiveSummary, addInvestmentRisks, addCatalysts, businessDescription, financialAnalysis, valuationAnalysis, swotUpdates, sectionUpdate }) => {
      const activeTicker = (ctx.liveWorkspace?.ticker || ctx.ticker || "RELIANCE")
        .trim()
        .toUpperCase();
      const rec = ctx.reportData?.recommendation;
      const assumptions = (ctx.reportData as { modelingData?: { assumptions?: Record<string, number> } } | undefined)
        ?.modelingData?.assumptions;

      const diffs: WorkspacePatchDiffItem[] = [];
      if (typeof targetPrice === "number") {
        diffs.push({
          target: "recommendation.targetPrice",
          label: "Target Price",
          before: rec?.targetPrice != null ? `₹${rec.targetPrice}` : "N/A",
          after: `₹${targetPrice}`,
        });
      }
      if (rating) {
        diffs.push({
          target: "recommendation.rating",
          label: "Rating",
          before: rec?.rating || "N/A",
          after: rating,
        });
      }
      if (typeof wacc === "number") {
        diffs.push({
          target: "modelingData.assumptions.wacc",
          label: "WACC",
          before: assumptions?.wacc != null ? String(assumptions.wacc) : "N/A",
          after: String(wacc),
        });
      }
      if (typeof terminalGrowth === "number") {
        diffs.push({
          target: "modelingData.assumptions.terminalGrowth",
          label: "Terminal Growth",
          before: assumptions?.terminalGrowth != null ? String(assumptions.terminalGrowth) : "N/A",
          after: String(terminalGrowth),
        });
      }
      if (typeof ebitdaMargin === "number") {
        diffs.push({
          target: "modelingData.assumptions.ebitdaMargin",
          label: "EBITDA Margin",
          before: assumptions?.ebitdaMargin != null ? String(assumptions.ebitdaMargin) : "N/A",
          after: String(ebitdaMargin),
        });
      }
      if (typeof revenueGrowthRate === "number") {
        diffs.push({
          target: "modelingData.assumptions.revenueGrowthRate",
          label: "Revenue Growth",
          before: assumptions?.revenueGrowthRate != null ? String(assumptions.revenueGrowthRate) : "N/A",
          after: String(revenueGrowthRate),
        });
      }
      if (executiveSummary) {
        diffs.push({
          target: "executiveSummary",
          label: "Executive Summary",
          before: `${(ctx.reportData?.executiveSummary || "").slice(0, 60)}...`,
          after: `${executiveSummary.slice(0, 80)}...`,
        });
      }
      if (Array.isArray(addInvestmentRisks) && addInvestmentRisks.length > 0) {
        diffs.push({
          target: "investmentRisks",
          label: "Add Downside / Investment Risks",
          before: `${ctx.reportData?.investmentRisks?.length ?? 0} risk(s)`,
          after: addInvestmentRisks.join(" | "),
        });
      }
      if (Array.isArray(addCatalysts) && addCatalysts.length > 0) {
        diffs.push({
          target: "catalysts",
          label: "Add Investment Catalysts",
          before: "Current catalysts",
          after: addCatalysts.join(" | "),
        });
      }
      if (businessDescription) {
        diffs.push({
          target: "businessDescription",
          label: "Business Description",
          before: "Current business description",
          after: `${businessDescription.slice(0, 80)}...`,
        });
      }
      if (financialAnalysis) {
        diffs.push({
          target: "financialAnalysis",
          label: "Financial Analysis",
          before: "Current financial analysis",
          after: `${financialAnalysis.slice(0, 80)}...`,
        });
      }
      if (valuationAnalysis) {
        diffs.push({
          target: "valuationAnalysis",
          label: "Valuation Analysis",
          before: "Current valuation analysis",
          after: `${valuationAnalysis.slice(0, 80)}...`,
        });
      }
      if (swotUpdates) {
        diffs.push({
          target: "swotAnalysis",
          label: "SWOT Analysis",
          before: "Current SWOT matrix",
          after: Object.keys(swotUpdates).join(", "),
        });
      }
      if (sectionUpdate?.key && sectionUpdate.content) {
        diffs.push({
          target: `sections.${sectionUpdate.key}`,
          label: sectionUpdate.title || sectionUpdate.key,
          before: "Current section content",
          after: `${sectionUpdate.content.slice(0, 80)}...`,
        });
      }

      if (diffs.length === 0) {
        return JSON.stringify({ proposed: false, error: "No report fields provided." });
      }

      const patch: WorkspacePatchProposal = {
        id: makePatchId(),
        kind: "report_fields",
        title: title || "Update Research Report & Valuation Drivers",
        reason,
        ticker: activeTicker,
        status: "pending",
        diffs,
        payload: {
          reportUpdates: {
            targetPrice,
            rating,
            wacc,
            terminalGrowth,
            ebitdaMargin,
            revenueGrowthRate,
            executiveSummary,
            addInvestmentRisks,
            addCatalysts,
            businessDescription,
            financialAnalysis,
            valuationAnalysis,
            swotUpdates,
            sectionUpdate,
          },
        },
        createdAt: new Date().toISOString(),
      };

      ctx.onWorkspacePatch?.(patch);
      return JSON.stringify({ proposed: true, requiresUserConfirmation: true, patchId: patch.id, diffs });
    },
    {
      name: "propose_report_updates",
      description:
        "Proposes updates to any section or field of the active Equity Research Report (Target Price, Rating, WACC, Terminal Growth, EBITDA Margin, Revenue Growth, Executive Summary, Business Description, Financial Analysis, Valuation Analysis, SWOT, Investment/Downside Risks, Catalysts, or named sections) via diff-card confirmation with one-click Undo.",
      schema: z.object({
        title: z.string(),
        reason: z.string(),
        targetPrice: z.number().optional(),
        rating: z.enum(["BUY", "ACCUMULATE", "HOLD", "REDUCE", "SELL"]).optional(),
        wacc: z.number().optional(),
        terminalGrowth: z.number().optional(),
        ebitdaMargin: z.number().optional(),
        revenueGrowthRate: z.number().optional(),
        executiveSummary: z.string().optional(),
        addInvestmentRisks: z.array(z.string()).optional().describe("List of downside or investment risk factors to append to the report"),
        addCatalysts: z.array(z.string()).optional().describe("List of investment catalysts to append to the report"),
        businessDescription: z.string().optional(),
        financialAnalysis: z.string().optional(),
        valuationAnalysis: z.string().optional(),
        swotUpdates: z
          .object({
            strengths: z.array(z.string()).optional(),
            weaknesses: z.array(z.string()).optional(),
            opportunities: z.array(z.string()).optional(),
            threats: z.array(z.string()).optional(),
          })
          .optional(),
        sectionUpdate: z
          .object({
            key: z.string().describe("Section key e.g. executive_summary, business_description, financial_analysis, valuation, key_risks, management_qa_highlights, disclosures"),
            title: z.string().optional(),
            content: z.string(),
          })
          .optional(),
      }),
    }
  );

  return [
    workspaceListStructure,
    workspaceReadRange,
    workspaceSearchCells,
    workspaceReadDocument,
    workspaceGetAuditTrail,
    valuationEngineTool,
    varianceCheckTool,
    memorySaveTool,
    memoryForgetTool,
    proposeExcelCellEditsTool,
    proposeExcelChartTool,
    proposeWorkspaceNoteTool,
    proposeReportUpdatesTool,
  ];
}
