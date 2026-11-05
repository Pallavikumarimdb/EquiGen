/**
 * EquiGen Model Context Protocol (MCP) Server — planv1.md (Week 10: Task W10-2)
 *
 * Exposes institutional research tools to external LLM clients, Claude Desktop,
 * Cursor, and internal agents via the standard MCP JSON-RPC 2.0 protocol:
 * 1. valuation_engine: Deterministic 3-statement DCF & Banking valuation.
 * 2. variance_check: Quantitative beat/miss analysis comparing actuals to model estimates.
 * 3. compliance_check: SEBI (Research Analysts) Regulations 2014 rule verification.
 */

import {
  runThreeStatementModel,
  ThreeStatementDrivers,
} from "../financial-modeling/three-statement-engine";
import {
  calculateBankingValuation,
  BankingValuationDrivers,
} from "../financial-modeling/banking-valuation-engine";
import { calculateEarningsVariance } from "../variance/variance-calculator";
import { verifySebiCompliance } from "../compliance/sebi-gate";
import {
  getWorkspaceVersions,
  createWorkspaceVersion,
  acceptWorkspaceVersion,
  rejectWorkspaceVersion,
  getWorkspaceVersionComparison,
  getWorkspaceChangelog,
  getWorkspaceWorkbook,
  updateWorkspaceCell,
  getWorkspaceNotes,
  createWorkspaceNote,
  deleteWorkspaceNote,
  getWorkspaceFileTree,
  getWorkspaceEvidencePack,
  ModelChangeDetail,
} from "../workspace/workspaceManager";

export interface McpJsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export const MCP_TOOLS_MANIFEST = [
  {
    name: "valuation_engine",
    description:
      "Runs deterministic 3-statement DCF or Banking valuation (P/BV-RoE, Residual Income). Code does all arithmetic; zero LLM math hallucination.",
    inputSchema: {
      type: "object",
      properties: {
        sector: {
          type: "string",
          enum: ["industrial", "consumer", "banking", "nbfc"],
          description: "Sector classification. Banking/NBFC triggers P/BV-RoE & Residual Income models.",
        },
        baseRevenue: { type: "number", description: "Base revenue in ₹ Cr (for Industrial/Consumer)" },
        sharesOutstandingCr: { type: "number", description: "Diluted shares outstanding in Cr" },
        volumeGrowthRate: { type: "number", description: "Unit volume growth (e.g. 0.08)" },
        pricingGrowthRate: { type: "number", description: "Realization/pricing growth (e.g. 0.04)" },
        ebitdaMargin: { type: "number", description: "Operating margin (e.g. 0.18)" },
        taxRate: { type: "number", description: "Corporate tax rate (default 0.25)" },
        wacc: { type: "number", description: "WACC discount rate (e.g. 0.115)" },
        terminalGrowth: { type: "number", description: "Terminal growth rate (e.g. 0.04)" },
        // Banking parameters
        bookValuePerShare: { type: "number", description: "Book Value Per Share in ₹ (Banking)" },
        targetRoe: { type: "number", description: "Sustainable Return on Equity (e.g. 0.16)" },
        costOfEquity: { type: "number", description: "Cost of equity Ke (e.g. 0.12)" },
        nim: { type: "number", description: "Net Interest Margin (e.g. 0.038)" },
        creditCost: { type: "number", description: "Credit cost / provisions (e.g. 0.008)" },
      },
    },
  },
  {
    name: "variance_check",
    description:
      "Computes quantitative beat/miss variance between reported quarterly results and model estimates with bps deltas, significance labeling, and provenance.",
    inputSchema: {
      type: "object",
      required: ["symbol", "fiscalQuarter", "actuals", "estimates"],
      properties: {
        symbol: { type: "string", description: "Stock ticker (e.g. TATASTEEL)" },
        fiscalQuarter: { type: "string", description: "Quarter identifier (e.g. Q2 FY25)" },
        actuals: {
          type: "object",
          description: "Reported actual figures (₹ Cr)",
          properties: {
            revenue: { type: "number" },
            ebitda: { type: "number" },
            pat: { type: "number" },
            eps: { type: "number" },
          },
        },
        estimates: {
          type: "object",
          description: "Model forecast estimates (₹ Cr)",
          properties: {
            revenue: { type: "number" },
            ebitda: { type: "number" },
            pat: { type: "number" },
            eps: { type: "number" },
          },
        },
      },
    },
  },
  {
    name: "compliance_check",
    description:
      "Audits an equity research note against SEBI (Research Analysts) Regulations, 2014 (Section 19 conflict disclosure, Reg 20 financial interest, price target rationale).",
    inputSchema: {
      type: "object",
      required: ["reportText"],
      properties: {
        reportText: { type: "string", description: "Full text or markdown of draft research note" },
        authorName: { type: "string", description: "Lead research analyst name" },
        sebiRegNo: { type: "string", description: "SEBI RA registration number (e.g. INH000012345)" },
        targetPrice: { type: "number", description: "Recommended price target" },
        currentPrice: { type: "number", description: "Current market price" },
      },
    },
  },
  {
    name: "workspace_list_versions",
    description:
      "Lists all financial model versions (v1, v2, v3, etc.) in the EquiGen workspace for a company ticker, including target price, review status, author, and SHA-256 hash provenance.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Stock ticker symbol (e.g. RELIANCE, TCS, INFY)" },
      },
    },
  },
  {
    name: "workspace_read_model",
    description:
      "Reads multi-statement financial model sheets (P&L, Balance Sheet, Cash Flow, DCF Valuation, Assumptions) or specific cell ranges, returning calculated values, Excel formulas, and citations.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Stock ticker symbol (e.g. RELIANCE)" },
        sheetName: {
          type: "string",
          description:
            "Optional sheet name ('P&L', 'Balance Sheet', 'Cash Flow', 'DCF Valuation', 'Assumptions'). If omitted, returns workbook structure and sheet summaries.",
        },
        cellRange: {
          type: "string",
          description: "Optional cell coordinate or range (e.g. 'B2' or 'A1:C10'). If omitted, returns all rows in the sheet.",
        },
      },
    },
  },
  {
    name: "workspace_update_cell",
    description:
      "Directly updates a cell value or formula in the active interactive spreadsheet model, recording provenance, recalculating formulas, and setting audit reasoning.",
    inputSchema: {
      type: "object",
      required: ["ticker", "sheetName", "cellAddress", "value"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
        sheetName: { type: "string", description: "Target sheet ('Assumptions', 'P&L', 'DCF Valuation', etc.)" },
        cellAddress: { type: "string", description: "Cell coordinate (e.g. 'B2')" },
        value: { description: "New cell value (number or string)" },
        formula: { type: "string", description: "Optional Excel formula (e.g. '=B5*1.08')" },
        reason: { type: "string", description: "Analyst rationale for the cell recalibration" },
        citation: {
          type: "object",
          description: "Statutory document citation backing the change",
          properties: {
            document: { type: "string" },
            page: { type: "number" },
            quote: { type: "string" },
          },
        },
      },
    },
  },
  {
    name: "workspace_create_version",
    description:
      "Creates a new model version (e.g. v3, v4) across the workspace with driver recalibrations, target price, WACC, SHA-256 hash chaining, and SEBI compliance audit logging.",
    inputSchema: {
      type: "object",
      required: ["ticker", "title", "changes"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
        versionTag: { type: "string", description: "Optional version tag (e.g. 'v3'). Defaults to next sequential version." },
        title: { type: "string", description: "Title of the version revision (e.g. 'Jio Post-IPO SOTP & 5G Monetization')" },
        summary: { type: "string", description: "Summary rationale for recalibration" },
        author: { type: "string", description: "Author or analyst name" },
        targetPrice: { type: "number", description: "New model target price in ₹" },
        priorTargetPrice: { type: "number", description: "Prior target price in ₹" },
        wacc: { type: "number", description: "Blended WACC percentage (e.g. 10.8)" },
        filingRef: { type: "string", description: "Statutory filing reference (e.g. BSE-500325-Q2FY26-A)" },
        triggerSource: { type: "string", description: "Trigger event (e.g. Jio IPO DRHP Filing)" },
        changes: {
          type: "array",
          description: "List of driver changes",
          items: {
            type: "object",
            required: ["cellId", "metric", "sheet", "oldValue", "newValue", "delta", "reason"],
            properties: {
              cellId: { type: "string", description: "e.g. 'Assumptions!B2'" },
              metric: { type: "string", description: "e.g. 'Jio ARPU (₹/subscriber/month)'" },
              sheet: { type: "string", description: "e.g. 'Assumptions'" },
              oldValue: { type: "string" },
              newValue: { type: "string" },
              delta: { type: "string" },
              isNegative: { type: "boolean" },
              reason: { type: "string" },
              citation: { type: "string" },
            },
          },
        },
        evidenceMarkdown: { type: "string", description: "Optional markdown evidence pack" },
      },
    },
  },
  {
    name: "workspace_compare_versions",
    description:
      "Performs pairwise comparison between any two model versions (e.g. v1 vs v2, v2 vs v3) returning cell diffs, formulas, variance %, target price variance, and driver proposals.",
    inputSchema: {
      type: "object",
      required: ["ticker", "baseVersion", "targetVersion"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
        baseVersion: { type: "string", description: "Base version (e.g. 'v1' or 'v2')" },
        targetVersion: { type: "string", description: "Target version to compare against (e.g. 'v2' or 'v3')" },
      },
    },
  },
  {
    name: "workspace_accept_version",
    description:
      "Formally accepts and adopts a proposed financial model version as the canonical baseline with SEBI RA supervisory sign-off and cryptographic audit logging.",
    inputSchema: {
      type: "object",
      required: ["ticker", "versionTag"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
        versionTag: { type: "string", description: "Version tag to accept (e.g. 'v2' or 'v3')" },
        author: { type: "string", description: "Supervisory analyst or research director name" },
      },
    },
  },
  {
    name: "workspace_reject_version",
    description:
      "Rejects a proposed model version and rolls back the active workspace model to the prior baseline, logging regulatory audit justification.",
    inputSchema: {
      type: "object",
      required: ["ticker", "versionTag"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
        versionTag: { type: "string", description: "Version tag to reject (e.g. 'v3')" },
        reason: { type: "string", description: "Justification for declining the model recalibration" },
        author: { type: "string", description: "Analyst name recording the rejection" },
      },
    },
  },
  {
    name: "workspace_get_changelog",
    description:
      "Retrieves the immutable SEBI RA audit ledger with cryptographic SHA-256 hash chains for all model revisions, corporate triggers, and analyst attestations.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
      },
    },
  },
  {
    name: "workspace_get_evidence_pack",
    description:
      "Retrieves grounded statutory filing evidence packs, exchange excerpts, and concall citations backing the workspace model and drivers.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
        versionTag: { type: "string", description: "Optional version tag (e.g. 'v2' or 'v3')" },
        cellId: { type: "string", description: "Optional cell coordinate (e.g. 'Assumptions!B2')" },
      },
    },
  },
  {
    name: "workspace_list_files",
    description:
      "Lists the full workspace file and folder hierarchy (Models, Filings, Research Docs, Notes) for a company workspace.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
      },
    },
  },
  {
    name: "workspace_manage_notes",
    description:
      "Manages researcher thesis notes in the workspace: list notes, create a new note with hashtags, or delete an existing note.",
    inputSchema: {
      type: "object",
      required: ["ticker", "action"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
        action: { type: "string", enum: ["list", "create", "delete"], description: "Action to perform" },
        title: { type: "string", description: "Note title (for 'create')" },
        content: { type: "string", description: "Note content with markdown & tags (for 'create')" },
        tags: { type: "array", items: { type: "string" }, description: "Optional tags like ['#concall', '#valuation']" },
        noteId: { type: "string", description: "Note ID (for 'delete')" },
      },
    },
  },
];

/**
 * Executes a named MCP tool with given arguments.
 */
export async function executeMcpTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case "valuation_engine": {
      const sector = (args.sector as string) || "industrial";
      if (sector === "banking" || sector === "nbfc") {
        const drivers: BankingValuationDrivers = {
          bookValuePerShare: (args.bookValuePerShare as number) || 200,
          currentRoe: (args.targetRoe as number) || 0.15,
          targetRoe: (args.targetRoe as number) || 0.16,
          costOfEquity: (args.costOfEquity as number) || 0.12,
          terminalGrowth: (args.terminalGrowth as number) || 0.05,
          nim: (args.nim as number) || 0.038,
          creditCost: (args.creditCost as number) || 0.008,
        };
        const result = calculateBankingValuation(drivers);
        return {
          engine: "banking_valuation",
          synthesis: result.synthesis,
          residualIncome: result.residualIncome,
          pbRoe: result.pbRoe,
          driversUsed: drivers,
        };
      } else {
        const vol = typeof args.volumeGrowthRate === "number" ? args.volumeGrowthRate : 0.08;
        const prc = typeof args.pricingGrowthRate === "number" ? args.pricingGrowthRate : 0.04;
        const drivers: ThreeStatementDrivers = {
          baseRevenue: (args.baseRevenue as number) || 10000,
          sharesOutstandingCr: (args.sharesOutstandingCr as number) || 100,
          revenueGrowthRate: (1 + vol) * (1 + prc) - 1,
          volumeGrowthRate: vol,
          pricingGrowthRate: prc,
          ebitdaMargin: (args.ebitdaMargin as number) || 0.18,
          taxRate: (args.taxRate as number) || 0.25,
          dso: 60,
          dio: 45,
          dpo: 40,
          capexAsPercentRevenue: 0.05,
          wacc: (args.wacc as number) || 0.115,
          terminalGrowth: (args.terminalGrowth as number) || 0.04,
        };
        const result = runThreeStatementModel(drivers);
        return {
          engine: "three_statement_dcf",
          targetPrice: result.targetPrice,
          enterpriseValue: result.enterpriseValue,
          equityValue: result.equityValue,
          projectedYears: result.projections.map((p) => ({
            year: p.year,
            revenue: p.revenue,
            ebitda: p.ebitda,
            pat: p.pat,
            fcff: p.fcff,
          })),
        };
      }
    }

    case "variance_check": {
      const symbol = (args.symbol as string) || "UNKNOWN";
      const fiscalQuarter = (args.fiscalQuarter as string) || "Current Qtr";
      const actuals = (args.actuals as Record<string, number>) || {};
      const estimates = (args.estimates as Record<string, number>) || {};

      const variance = calculateEarningsVariance({
        ticker: symbol,
        fiscalQuarter,
        actuals: {
          revenueCr: actuals.revenue ?? null,
          ebitdaCr: actuals.ebitda ?? null,
          patCr: actuals.pat ?? null,
          eps: actuals.eps ?? null,
        },
        forecast: {
          revenueEstimateCr: estimates.revenue || 0,
          ebitdaEstimateCr: estimates.ebitda ?? null,
          patEstimateCr: estimates.pat || 0,
          epsEstimate: estimates.eps ?? null,
        },
      });

      return {
        symbol: variance.ticker,
        fiscalQuarter: variance.fiscalQuarter,
        overallVerdict: variance.overallVerdict,
        summary: variance.overallSummary,
        revenue: variance.revenue,
        pat: variance.pat,
        ebitda: variance.ebitda,
      };
    }

    case "compliance_check": {
      const reportText = (args.reportText as string) || "";
      const authorName = args.authorName as string | undefined;
      const sebiRegNo = args.sebiRegNo as string | undefined;
      const targetPrice = args.targetPrice as number | undefined;
      const currentPrice = args.currentPrice as number | undefined;

      const audit = verifySebiCompliance({
        reportMarkdown: reportText,
        authorName,
        sebiRegNo,
        targetPrice,
        currentPrice,
      });

      return audit;
    }

    case "workspace_list_versions": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const versions = getWorkspaceVersions(ticker);
      return {
        ticker: ticker.toUpperCase(),
        totalVersions: versions.length,
        activeVersion:
          versions.find((v) => v.status === "active" || v.status === "accepted")?.versionTag ||
          versions[versions.length - 1].versionTag,
        versions: versions.map((v) => ({
          id: v.id,
          versionTag: v.versionTag,
          versionNumber: v.versionNumber,
          fileName: v.fileName,
          title: v.title,
          status: v.status,
          targetPrice: v.targetPrice,
          priorTargetPrice: v.priorTargetPrice,
          wacc: v.wacc,
          author: v.author,
          createdAt: v.createdAt,
          changesCount: v.changes?.length || 0,
          recordHash: v.recordHash,
          previousHash: v.previousHash,
        })),
      };
    }

    case "workspace_read_model": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const sheetName = args.sheetName as string | undefined;
      const cellRange = args.cellRange as string | undefined;
      const wb = getWorkspaceWorkbook(ticker);

      if (!sheetName) {
        const sheetsOverview: Record<
          string,
          { columns: string[]; rowCount: number; colCount: number; modifiedCount: number }
        > = {};
        for (const [k, v] of Object.entries(wb)) {
          sheetsOverview[k] = {
            columns: v.columns,
            rowCount: v.rowCount,
            colCount: v.colCount,
            modifiedCount: v.modifiedCount,
          };
        }
        return {
          ticker: ticker.toUpperCase(),
          availableSheets: Object.keys(wb),
          sheetsOverview,
        };
      }

      const sheet = wb[sheetName];
      if (!sheet) {
        throw new Error(
          `Sheet '${sheetName}' not found. Available sheets: ${Object.keys(wb).join(", ")}`
        );
      }

      if (cellRange) {
        const rangeClean = cellRange.toUpperCase().trim();
        if (!rangeClean.includes(":")) {
          const cellData = sheet.data[rangeClean];
          return {
            ticker: ticker.toUpperCase(),
            sheet: sheetName,
            cellAddress: rangeClean,
            cellData: cellData || null,
          };
        }

        const [startRef, endRef] = rangeClean.split(":");
        const startCol = startRef.match(/[A-Z]+/)?.[0] || "A";
        const startRow = parseInt(startRef.match(/\d+/)?.[0] || "1", 10);
        const endCol = endRef.match(/[A-Z]+/)?.[0] || startCol;
        const endRow = parseInt(endRef.match(/\d+/)?.[0] || "1", 10);

        const filteredCells: Record<string, unknown> = {};
        for (let r = startRow; r <= endRow; r++) {
          for (let c = startCol.charCodeAt(0); c <= endCol.charCodeAt(0); c++) {
            const coord = `${String.fromCharCode(c)}${r}`;
            if (sheet.data[coord]) {
              filteredCells[coord] = sheet.data[coord];
            }
          }
        }
        return {
          ticker: ticker.toUpperCase(),
          sheet: sheetName,
          range: rangeClean,
          cells: filteredCells,
        };
      }

      return {
        ticker: ticker.toUpperCase(),
        sheet: sheetName,
        columns: sheet.columns,
        columnHeaders: sheet.columnHeaders,
        rowCount: sheet.rowCount,
        modifiedCount: sheet.modifiedCount,
        cells: sheet.data,
      };
    }

    case "workspace_update_cell": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const sheetName = args.sheetName as string;
      const cellAddress = args.cellAddress as string;
      const value = args.value as string | number;
      const formula = args.formula as string | undefined;
      const reason = args.reason as string | undefined;
      const citation = args.citation as
        | { document: string; page?: number; quote?: string }
        | undefined;

      if (!sheetName || !cellAddress || value === undefined) {
        throw new Error("'sheetName', 'cellAddress', and 'value' are required.");
      }

      const result = updateWorkspaceCell(ticker, sheetName, cellAddress, value, formula, reason, citation);
      return {
        ticker: ticker.toUpperCase(),
        ...result,
      };
    }

    case "workspace_create_version": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const title = args.title as string;
      const versionTag = args.versionTag as string | undefined;
      const summary = args.summary as string | undefined;
      const author = args.author as string | undefined;
      const targetPrice = args.targetPrice as number | undefined;
      const priorTargetPrice = args.priorTargetPrice as number | undefined;
      const wacc = args.wacc as number | undefined;
      const filingRef = args.filingRef as string | undefined;
      const triggerSource = args.triggerSource as string | undefined;
      const changes = (args.changes as ModelChangeDetail[]) || [];
      const evidenceMarkdown = args.evidenceMarkdown as string | undefined;

      if (!title) {
        throw new Error("'title' is required to create a workspace model version.");
      }

      const result = createWorkspaceVersion(ticker, {
        versionTag,
        title,
        summary,
        author,
        targetPrice,
        priorTargetPrice,
        wacc,
        filingRef,
        triggerSource,
        changes,
        evidenceMarkdown,
      });

      return {
        ticker: ticker.toUpperCase(),
        success: true,
        createdVersion: result.version,
        changelogEvent: result.changelogEvent,
      };
    }

    case "workspace_compare_versions": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const baseVersion = (args.baseVersion as string) || "v1";
      const targetVersion = (args.targetVersion as string) || "v2";

      const diff = getWorkspaceVersionComparison(ticker, baseVersion, targetVersion);
      return {
        ticker: ticker.toUpperCase(),
        comparison: diff,
      };
    }

    case "workspace_accept_version": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const versionTag = args.versionTag as string;
      const author = args.author as string | undefined;

      if (!versionTag) {
        throw new Error("'versionTag' is required to accept a model version.");
      }

      const result = acceptWorkspaceVersion(ticker, versionTag, author);
      return {
        ticker: ticker.toUpperCase(),
        status: "accepted",
        acceptedVersion: result.version,
        changelogEvent: result.changelogEvent,
      };
    }

    case "workspace_reject_version": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const versionTag = args.versionTag as string;
      const reason = args.reason as string | undefined;
      const author = args.author as string | undefined;

      if (!versionTag) {
        throw new Error("'versionTag' is required to reject a model version.");
      }

      const result = rejectWorkspaceVersion(ticker, versionTag, reason, author);
      return {
        ticker: ticker.toUpperCase(),
        status: "rejected",
        revertedToVersion: result.revertedToVersion,
        changelogEvent: result.changelogEvent,
      };
    }

    case "workspace_get_changelog": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const events = getWorkspaceChangelog(ticker);
      return {
        ticker: ticker.toUpperCase(),
        totalEvents: events.length,
        isChainVerified: events.every((e) => e.isVerifiedChain),
        events,
      };
    }

    case "workspace_get_evidence_pack": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const versionTag = args.versionTag as string | undefined;
      const cellId = args.cellId as string | undefined;

      const pack = getWorkspaceEvidencePack(ticker, versionTag, cellId);
      return pack;
    }

    case "workspace_list_files": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const tree = getWorkspaceFileTree(ticker);
      return {
        ticker: ticker.toUpperCase(),
        files: tree,
      };
    }

    case "workspace_manage_notes": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const action = (args.action as string) || "list";

      if (action === "list") {
        const notes = getWorkspaceNotes(ticker);
        return {
          ticker: ticker.toUpperCase(),
          totalNotes: notes.length,
          notes,
        };
      } else if (action === "create") {
        const title = (args.title as string) || `${ticker} Note`;
        const content = (args.content as string) || "";
        const tags = args.tags as string[] | undefined;
        const createdNote = createWorkspaceNote(ticker, title, content, tags);
        return {
          ticker: ticker.toUpperCase(),
          success: true,
          createdNote,
        };
      } else if (action === "delete") {
        const noteId = args.noteId as string;
        if (!noteId) {
          throw new Error("'noteId' is required for delete action.");
        }
        const success = deleteWorkspaceNote(ticker, noteId);
        return {
          ticker: ticker.toUpperCase(),
          success,
          remainingCount: getWorkspaceNotes(ticker).length,
        };
      } else {
        throw new Error(`Unsupported action '${action}'. Use 'list', 'create', or 'delete'.`);
      }
    }

    default:
      throw new Error(`Tool not found: '${name}'`);
  }
}

/**
 * Main JSON-RPC request dispatcher.
 */
export async function handleMcpRequest(req: McpJsonRpcRequest): Promise<McpJsonRpcResponse> {
  const id = req.id ?? null;

  if (req.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32600, message: "Invalid Request: jsonrpc must be '2.0'" },
    };
  }

  try {
    switch (req.method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: {
              name: "equigen-mcp-server",
              version: "1.0.0",
              description: "Institutional Indian Equity Research MCP Tools Server",
            },
          },
        };

      case "tools/list":
        return {
          jsonrpc: "2.0",
          id,
          result: { tools: MCP_TOOLS_MANIFEST },
        };

      case "tools/call": {
        const params = req.params || {};
        const toolName = params.name as string;
        const toolArgs = (params.arguments as Record<string, unknown>) || {};

        if (!toolName) {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: "Invalid params: 'name' is required" },
          };
        }

        const data = await executeMcpTool(toolName, toolArgs);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(data, null, 2),
              },
            ],
          },
        };
      }

      default:
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${req.method}` },
        };
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: msg },
    };
  }
}
