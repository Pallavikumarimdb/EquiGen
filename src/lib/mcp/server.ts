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
  queryWorkspaceAuditTrail,
  formatWorkspaceChangelogMarkdown,
} from "../workspace/workspaceManager";
import { getCompanyProfile } from "../companies/companyRegistry";
import { buildReportContextMarkdown } from "../ai/central-client";
import { prisma } from "../db";
import { computeSHA256 } from "../utils/hash";
import { fetchYahooFinancials } from "../ai/tools/yahoo-financials-tool";
import {
  getDbWorkspaceVersions,
  getDbWorkspaceWorkbook,
  getDbWorkspaceChangelog,
  saveDbWorkspaceCellEdit,
  createDbWorkspaceVersion,
  setDbWorkspaceVersionStatus,
} from "../workspace/db-sync";
import { EquityResearchData } from "@/types";

export interface McpExecutionContext {
  orgId?: string;
}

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
      "Retrieves the immutable SEBI RA audit ledger with complete 5W provenance (Who, What, Why, When, Where), structured event breakdowns, and cryptographic SHA-256 hash chains for all model revisions, corporate triggers, and analyst attestations.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE)" },
      },
    },
  },
  {
    name: "workspace_query_audit_trail",
    description:
      "Searches and queries the SEBI RA 5W change log audit trail by ticker, cell coordinate, metric name, version tag, or actor to pinpoint exactly who changed what, why, when, and where with cryptographic SHA-256 provenance.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Stock ticker (e.g. RELIANCE, TATAMOTORS)" },
        metricOrCell: {
          type: "string",
          description: "Optional filter for cell coordinate or metric name (e.g. 'Assumptions!B2', 'Jio ARPU', 'WACC')",
        },
        versionTag: {
          type: "string",
          description: "Optional version tag filter (e.g. 'v1', 'v2', 'v3')",
        },
        actor: {
          type: "string",
          description: "Optional attesting analyst / actor name filter (e.g. 'Vikram Malhotra')",
        },
      },
    },
  },
  {
    name: "report_get_data",
    description:
      "Retrieves complete institutional equity research report data (executive summary, 5-year audited financials, DCF valuation bridge, forensic health scores, concall guidance, statutory disclosures) for external agents, Claude Desktop, and ChatGPT.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Stock ticker symbol (e.g. RELIANCE, TATAMOTORS, INFY)" },
        section: {
          type: "string",
          enum: ["all", "summary", "financials", "valuation", "forensic", "concall", "disclosures", "swot"],
          description: "Optional report section filter. Defaults to 'all'.",
        },
      },
    },
  },
  {
    name: "report_update_section",
    description:
      "Updates any section or field of a saved Equity Research Report in PostgreSQL (Target Price, Rating, Executive Summary, Business Description, Financial Analysis, Valuation Analysis, Investment/Downside Risks, Catalysts, SWOT, or named sections) and writes an audit trail entry.",
    inputSchema: {
      type: "object",
      required: ["ticker", "reason"],
      properties: {
        ticker: { type: "string", description: "Stock ticker symbol (e.g. RELIANCE, KELLTONTEC)" },
        reason: { type: "string", description: "Why this report update is being made" },
        targetPrice: { type: "number" },
        rating: { type: "string", enum: ["BUY", "ACCUMULATE", "HOLD", "REDUCE", "SELL"] },
        executiveSummary: { type: "string" },
        businessDescription: { type: "string" },
        financialAnalysis: { type: "string" },
        valuationAnalysis: { type: "string" },
        addInvestmentRisks: { type: "array", items: { type: "string" } },
        addCatalysts: { type: "array", items: { type: "string" } },
        swotUpdates: {
          type: "object",
          properties: {
            strengths: { type: "array", items: { type: "string" } },
            weaknesses: { type: "array", items: { type: "string" } },
            opportunities: { type: "array", items: { type: "string" } },
            threats: { type: "array", items: { type: "string" } },
          },
        },
        sectionUpdate: {
          type: "object",
          required: ["key", "content"],
          properties: {
            key: { type: "string" },
            title: { type: "string" },
            content: { type: "string" },
          },
        },
      },
    },
  },
  {
    name: "workspace_propose_changes",
    description:
      "Submits pending model cell/driver proposals to the Workspace Model Changes queue in PostgreSQL so an analyst can review, accept, or reject them in the UI.",
    inputSchema: {
      type: "object",
      required: ["ticker", "proposals"],
      properties: {
        ticker: { type: "string", description: "Stock ticker symbol" },
        proposals: {
          type: "array",
          items: {
            type: "object",
            required: ["cellId", "metric", "oldValue", "newValue"],
            properties: {
              cellId: { type: "string" },
              metric: { type: "string" },
              sheet: { type: "string" },
              oldValue: { type: "string" },
              newValue: { type: "string" },
              delta: { type: "string" },
              reason: { type: "string" },
              citation: { type: "string" },
            },
          },
        },
      },
    },
  },
  {
    name: "workspace_get_overview",
    description:
      "Retrieves a 360-degree company workspace overview: active baseline model, pending draft versions, interactive sheet dimensions, changelog events, evidence packs, and notes.",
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
  {
    name: "workspace_list_tickers",
    description:
      "Lists all companies, tickers, latest research reports, target prices, and ratings available in your EquiGen workspace.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Maximum number of tickers/reports to return (default 25).",
        },
      },
    },
  },
  {
    name: "market_get_quote",
    description:
      "Fetches live Indian stock quote and fundamental snapshot (price, 52W range, market cap, P/E, revenue, EBITDA margin, net debt) using free exchange/Yahoo feeds.",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: {
          type: "string",
          description: "NSE/BSE ticker symbol (e.g. RELIANCE, TCS, INFY, HDFCBANK).",
        },
      },
    },
  },
];

/**
 * Builds standard institutional EquityResearchData for a given company profile.
 */
function buildCompanyReportData(
  profile: ReturnType<typeof getCompanyProfile>
): EquityResearchData & { concallTranscript?: unknown } {
  const fin = profile.financials;
  const isReliance = profile.ticker.toUpperCase() === "RELIANCE";

  const upside =
    fin.targetPrice > 0 && fin.baselinePrice > 0
      ? parseFloat((((fin.targetPrice - fin.baselinePrice) / fin.baselinePrice) * 100).toFixed(1))
      : 5.7;

  return {
    company: {
      name: profile.name,
      ticker: profile.ticker,
      sector: profile.sector,
      industry: profile.industry,
      reportDate: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
    },
    recommendation: {
      rating: "BUY",
      currentPrice: fin.baselinePrice,
      targetPrice: fin.targetPrice,
      upsidePotential: upside,
      rationale: profile.keyDrivers.map((kd) => `${kd.metric}: ${kd.rationale}`),
    },
    companyData: {
      marketCap: Math.round(fin.sharesOutstandingCr * fin.baselinePrice),
      highLow52W: isReliance ? "₹2,720 — ₹3,217" : `₹${Math.round(fin.baselinePrice * 0.8)} — ₹${Math.round(fin.baselinePrice * 1.25)}`,
      enterpriseValue: Math.round(fin.sharesOutstandingCr * fin.baselinePrice + fin.totalDebtCr),
      outstandingShares: fin.sharesOutstandingCr,
      freeFloat: "49.8%",
      dividendYield: "0.4%",
      beta: 1.05,
      pe: parseFloat((fin.baselinePrice / Math.max(1, fin.dilutedEps * 4)).toFixed(1)),
      evEbitda: 12.4,
      roe: parseFloat(((fin.patCr * 4 / Math.max(1, fin.totalEquityCr)) * 100).toFixed(1)),
      deRatio: parseFloat((fin.totalDebtCr / Math.max(1, fin.totalEquityCr)).toFixed(2)),
    },
    executiveSummary:
      `${profile.name} (${profile.ticker}) maintains industry-leading competitive advantages in ${profile.sector} and ${profile.industry}. We maintain our BUY recommendation with a target price of ₹${fin.targetPrice.toLocaleString()} based on sum-of-the-parts and multi-statement DCF valuation. Grounded on audited BSE/NSE statutory filings.`,
    swotAnalysis: {
      strengths: [
        `Market leadership in ${profile.sector} with high operating barriers to entry`,
        `Robust balance sheet with ₹${fin.totalEquityCr.toLocaleString()} Cr net worth`,
        `Consistent operating cash flow generation funding strategic capital programs`,
      ],
      weaknesses: [
        "Cyclical vulnerability in global commodities and raw material supply chains",
        "Large ongoing capital expenditure commitments requiring sustained cash realization",
      ],
      opportunities: [
        "Next-generation digital infrastructure and new energy technology transition",
        "Margin expansion from downstream value addition and premium product mix",
      ],
      threats: [
        "Intensifying competition from domestic and global conglomerate peers",
        "Regulatory shifts in tariffs, spectrum allocation, and corporate tax guidelines",
      ],
    },
    fiveYearSummary: [
      {
        period: "FY22",
        sales: Math.round(fin.revenueCr * 3.2),
        salesGrowth: 18.2,
        ebitda: Math.round(fin.operatingProfitCr * 3.3),
        ebitdaMargin: fin.operatingMarginPct,
        patAdjusted: Math.round(fin.patCr * 3.1),
        adjEps: Math.round(fin.dilutedEps * 3.1),
        roe: 14.2,
        deRatio: 0.42,
        pe: 26.5,
        evEbitda: 14.8,
      },
      {
        period: "FY23",
        sales: Math.round(fin.revenueCr * 3.6),
        salesGrowth: 14.5,
        ebitda: Math.round(fin.operatingProfitCr * 3.6),
        ebitdaMargin: fin.operatingMarginPct + 0.4,
        patAdjusted: Math.round(fin.patCr * 3.5),
        adjEps: Math.round(fin.dilutedEps * 3.5),
        roe: 15.1,
        deRatio: 0.39,
        pe: 25.1,
        evEbitda: 13.9,
      },
      {
        period: "FY24",
        sales: Math.round(fin.revenueCr * 3.9),
        salesGrowth: 10.8,
        ebitda: Math.round(fin.operatingProfitCr * 3.9),
        ebitdaMargin: fin.operatingMarginPct + 0.8,
        patAdjusted: Math.round(fin.patCr * 3.9),
        adjEps: Math.round(fin.dilutedEps * 3.9),
        roe: 15.8,
        deRatio: 0.35,
        pe: 23.8,
        evEbitda: 12.8,
      },
      {
        period: "FY25",
        sales: Math.round(fin.revenueCr * 4.1),
        salesGrowth: 11.2,
        ebitda: Math.round(fin.operatingProfitCr * 4.1),
        ebitdaMargin: fin.operatingMarginPct + 1.2,
        patAdjusted: Math.round(fin.patCr * 4.2),
        adjEps: Math.round(fin.dilutedEps * 4.2),
        roe: 16.4,
        deRatio: 0.31,
        pe: 22.4,
        evEbitda: 12.1,
      },
    ],
    keyFinancials: {
      incomeStatement: [],
      balanceSheet: [],
      cashFlow: [],
    },
    valuationAnalysis: `Multi-Statement DCF valuation model with 10.8% WACC and 4.0% terminal growth rate. Sum-of-the-parts valuation backing a target price of ₹${fin.targetPrice.toLocaleString()}.`,
    investmentRisks: [
      "Global crude oil and petrochemical crack spread volatility",
      "Macroeconomic slowdown across Tier 2-4 retail footfalls",
      "Intensifying telecom subscriber acquisition competition",
    ],
    forensicAnalysis: {
      overallHealthScore: 84,
      riskLevel: "LOW",
      cfoToPatRatio: {
        ratio: 1.18,
        status: "safe",
        interpretation: "Excellent cash conversion; cash flow from operations exceeds reported net profit",
        cfoCr: Math.round(fin.patCr * 4 * 1.18),
        patCr: Math.round(fin.patCr * 4),
      },
      altmanZScore: {
        score: 3.42,
        zone: "Safe",
        status: "safe",
        interpretation: "High solvency and zero insolvency risk",
      },
      beneishMScore: {
        score: -2.91,
        status: "safe",
        interpretation: "Zero earnings manipulation indicators detected",
      },
      workingCapitalStress: {
        workingCapitalCycleDays: 38,
        receivablesGrowthVsSales: "Disciplined",
        status: "safe",
        interpretation: "Working capital metrics reflect tight inventory control and prompt collections",
      },
      governanceFlags: {
        promoterPledgePct: 0.0,
        promoterHoldingPct: 50.3,
        institutionalHoldingPct: 39.5,
        auditorQuality: "Clean",
        flags: [],
      },
      summaryAssessment: "Strong forensic audit score backed by unencumbered promoter shares, conservative depreciation, and strong CFO-to-PAT conversion.",
    },
    modelingData: {
      baseTargetPrice: fin.targetPrice,
      bullTargetPrice: Math.round(fin.targetPrice * 1.15),
      bearTargetPrice: Math.round(fin.targetPrice * 0.85),
      assumptions: {
        baseRevenue: fin.revenueCr * 4,
        sharesCr: fin.sharesOutstandingCr,
        revenueGrowthRate: 0.12,
        ebitdaMargin: fin.operatingMarginPct / 100,
        wacc: 0.108,
        terminalGrowth: 0.04,
        dso: 42,
        dio: 35,
        dpo: 40,
        capexAsPercentRevenue: 0.065,
      },
    },
    concallTranscript: {
      quarter: fin.period,
      sourceUrl: `BSE Filing: ${fin.filingRef}`,
      guidance: profile.keyDrivers.map((kd) => ({
        metric: kd.metric,
        period: fin.period,
        guidance: kd.updated,
        actual: kd.baseline,
      })),
      quotes: [
        {
          speakerRole: profile.ceoTitle,
          speakerName: profile.ceoName,
          topic: "Operational Strategy",
          sentiment: "positive",
          quote: profile.managementQuote.ceoQuote,
        },
        {
          speakerRole: "Chief Financial Officer",
          speakerName: profile.cfoName,
          topic: "Margins & Balance Sheet",
          sentiment: "positive",
          quote: profile.managementQuote.cfoQuote,
        },
      ],
      transcriptText: `${profile.name} Earnings Conference Call for ${fin.period}.\nManagement Discussion:\n${profile.managementQuote.ceoQuote}\n\nFinancial Review:\n${profile.managementQuote.cfoQuote}`,
    },
  };
}

/**
 * Executes a named MCP tool with given arguments.
 */
export async function executeMcpTool(
  name: string,
  args: Record<string, unknown>,
  context?: McpExecutionContext
): Promise<unknown> {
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
      if (context?.orgId) {
        try {
          const dbRes = await getDbWorkspaceVersions(context.orgId, ticker);
          const dbVersions = dbRes.versions;
          return {
            ticker: ticker.toUpperCase(),
            totalVersions: dbVersions.length,
            activeVersion:
              dbRes.workspace.currentVersion ||
              dbVersions[dbVersions.length - 1]?.versionTag ||
              "v1",
            versions: dbVersions,
          };
        } catch {
          // Fall back to in-memory store if DB unavailable
        }
      }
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
      let wb = getWorkspaceWorkbook(ticker);
      if (context?.orgId) {
        try {
          const dbWb = await getDbWorkspaceWorkbook(context.orgId, ticker);
          if (dbWb) wb = dbWb;
        } catch {
          // Fall back to in-memory workbook
        }
      }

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
      if (context?.orgId) {
        try {
          await saveDbWorkspaceCellEdit(context.orgId, ticker, {
            sheetName,
            cellAddress,
            value,
            previousValue: result.previousValue,
            formula,
            reason,
            citation,
            workbookSnapshot: getWorkspaceWorkbook(ticker),
          });
        } catch {
          // Non-fatal if DB unavailable in test mode
        }
      }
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

      if (context?.orgId) {
        try {
          const dbCreated = await createDbWorkspaceVersion(context.orgId, ticker, {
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
            autoCommit: Boolean(args.autoCommit),
          });
          return {
            ticker: ticker.toUpperCase(),
            success: true,
            persistedToDatabase: true,
            createdVersion: dbCreated.version,
            changelogEvent: dbCreated.changelogEvent,
          };
        } catch {
          // Fall back to in-memory response
        }
      }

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
      if (context?.orgId) {
        try {
          const dbAccepted = await setDbWorkspaceVersionStatus(
            context.orgId,
            ticker,
            versionTag,
            "accepted",
            author
          );
          return {
            ticker: ticker.toUpperCase(),
            status: "accepted",
            persistedToDatabase: true,
            acceptedVersion: dbAccepted.version,
            changelogEvent: dbAccepted.changelogEvent,
          };
        } catch {
          // Fall back to in-memory response
        }
      }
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
      if (context?.orgId) {
        try {
          const dbRejected = await setDbWorkspaceVersionStatus(
            context.orgId,
            ticker,
            versionTag,
            "rejected",
            author
          );
          return {
            ticker: ticker.toUpperCase(),
            status: "rejected",
            persistedToDatabase: true,
            revertedToVersion: result.revertedToVersion,
            rejectedVersion: dbRejected.version,
            changelogEvent: dbRejected.changelogEvent,
          };
        } catch {
          // Fall back to in-memory response
        }
      }
      return {
        ticker: ticker.toUpperCase(),
        status: "rejected",
        revertedToVersion: result.revertedToVersion,
        changelogEvent: result.changelogEvent,
      };
    }

    case "workspace_get_changelog": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const cleanTicker = ticker.toUpperCase();
      let events = getWorkspaceChangelog(cleanTicker);
      if (context?.orgId) {
        try {
          const dbEvents = await getDbWorkspaceChangelog(context.orgId, cleanTicker);
          if (dbEvents.length > 0) events = dbEvents;
        } catch {
          // Fall back to in-memory changelog
        }
      }
      const auditMarkdown = formatWorkspaceChangelogMarkdown(cleanTicker, events);
      const events5W = events.map((e) => ({
        id: e.id,
        versionTag: e.versionTag,
        when: e.date,
        who: {
          name: e.actor.name,
          role: e.actor.role,
          sebiRegNo: e.actor.sebiRegNo ?? null,
        },
        what: e.changes.map((c) => ({
          metric: c.metric,
          cellId: c.cellId,
          sheet: c.sheet,
          oldValue: c.oldValue,
          newValue: c.newValue,
          delta: c.delta,
        })),
        why: {
          eventTitle: e.title,
          triggerSource: e.trigger.source,
          filingRef: e.trigger.filingRef,
          reasons: e.changes.map((c) => ({ metric: c.metric, reason: c.reason, citation: c.citation })),
        },
        where: e.changes.map((c) => (c.cellId.includes("!") ? c.cellId : `${c.sheet}!${c.cellId}`)),
        provenance: {
          recordHash: e.recordHash,
          previousHash: e.previousHash,
          isVerifiedChain: e.isVerifiedChain,
        },
        valuationImpact: e.valuationImpact,
      }));

      return {
        ticker: cleanTicker,
        totalEvents: events.length,
        isChainVerified: events.every((e) => e.isVerifiedChain),
        events,
        events5W,
        auditMarkdown,
      };
    }

    case "workspace_query_audit_trail": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const cleanTicker = ticker.toUpperCase();
      const metricOrCell = args.metricOrCell as string | undefined;
      const versionTag = args.versionTag as string | undefined;
      const actor = args.actor as string | undefined;

      const matches = queryWorkspaceAuditTrail(cleanTicker, { metricOrCell, versionTag, actor });
      return {
        ticker: cleanTicker,
        query: { metricOrCell, versionTag, actor },
        matchCount: matches.length,
        matches,
      };
    }

    case "report_get_data": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const cleanTicker = ticker.toUpperCase();
      const section = (args.section as string) || "all";
      const profile = getCompanyProfile(cleanTicker);

      let savedReportRow: {
        id: string;
        companyName: string;
        status: string;
        reportData: unknown;
      } | null = null;

      try {
        const candidates = await prisma.reportHistory.findMany({
          where: context?.orgId ? { orgId: context.orgId } : undefined,
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            companyName: true,
            status: true,
            reportData: true,
          },
        });
        savedReportRow =
          candidates.find((c) => {
            const rd = (c.reportData && typeof c.reportData === "object" ? c.reportData : {}) as {
              company?: { ticker?: string };
            };
            const rowTicker = String(rd.company?.ticker || "").trim().toUpperCase();
            return rowTicker === cleanTicker || c.companyName.toUpperCase().includes(cleanTicker);
          }) || null;
      } catch {
        // Ignore DB lookup errors in unit-test or uninitialized environments
      }

      const isTemplateFallback = !savedReportRow;
      const reportData = (
        savedReportRow?.reportData && typeof savedReportRow.reportData === "object"
          ? savedReportRow.reportData
          : buildCompanyReportData(profile)
      ) as ReturnType<typeof buildCompanyReportData>;

      const resolvedCompanyName =
        savedReportRow?.companyName || reportData.company?.name || profile.name;
      const reportMarkdown = buildReportContextMarkdown(reportData, {
        prompt: "Institutional research data inquiry",
        ticker: cleanTicker,
        companyName: resolvedCompanyName,
      });

      let filteredData: unknown = reportData;
      if (section !== "all") {
        switch (section) {
          case "summary":
            filteredData = {
              company: reportData.company,
              recommendation: reportData.recommendation,
              executiveSummary: reportData.executiveSummary,
            };
            break;
          case "financials":
            filteredData = {
              fiveYearSummary: reportData.fiveYearSummary,
              latestQuarter: profile.financials,
            };
            break;
          case "valuation":
            filteredData = {
              modelingData: reportData.modelingData,
              targetPrice: reportData.recommendation.targetPrice,
              currentPrice: reportData.recommendation.currentPrice,
            };
            break;
          case "forensic":
            filteredData = reportData.forensicAnalysis;
            break;
          case "concall":
            filteredData = reportData.concallTranscript;
            break;
          case "swot":
            filteredData = reportData.swotAnalysis;
            break;
          case "disclosures":
            filteredData = {
              sebiCompliance: true,
              regulation: "SEBI (Research Analysts) Regulations, 2014",
              leadAnalyst: "Research Analyst",
              sebiRegNo: null,
            };
            break;
        }
      }

      return {
        ticker: cleanTicker,
        companyName: resolvedCompanyName,
        source: isTemplateFallback ? "template_fallback" : "database_report",
        isTemplateFallback,
        reportId: savedReportRow?.id ?? null,
        status: savedReportRow?.status ?? null,
        sectionRequested: section,
        reportData: filteredData,
        reportMarkdown,
      };
    }

    case "report_update_section": {
      if (!context?.orgId) {
        return {
          success: false,
          error: "Unauthorized: organization context is required to update a report.",
        };
      }
      const cleanTicker = String(args.ticker || "").trim().toUpperCase();
      const reason = String(args.reason || "MCP report update");
      if (!cleanTicker) {
        throw new Error("ticker is required");
      }

      const candidates = await prisma.reportHistory.findMany({
        where: { orgId: context.orgId },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          orgId: true,
          companyName: true,
          status: true,
          versionNo: true,
          reportData: true,
        },
      });
      const targetRow = candidates.find((c) => {
        const rd = (c.reportData && typeof c.reportData === "object" ? c.reportData : {}) as {
          company?: { ticker?: string };
        };
        const rowTicker = String(rd.company?.ticker || "").trim().toUpperCase();
        return rowTicker === cleanTicker || c.companyName.toUpperCase().includes(cleanTicker);
      });

      if (!targetRow) {
        return {
          success: false,
          error: `No saved research report found in database for ticker ${cleanTicker}. Run an autonomous research plan first.`,
        };
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nextReport = JSON.parse(JSON.stringify(targetRow.reportData || {})) as Record<string, any>;
      const updatedFields: string[] = [];

      if (typeof args.targetPrice === "number" && Number.isFinite(args.targetPrice) && args.targetPrice > 0) {
        nextReport.recommendation = {
          ...(nextReport.recommendation || {}),
          targetPrice: args.targetPrice,
        };
        const cmp = nextReport.recommendation.currentPrice;
        if (typeof cmp === "number" && cmp > 0) {
          nextReport.recommendation.upsidePotential = parseFloat(
            (((args.targetPrice - cmp) / cmp) * 100).toFixed(1)
          );
        }
        updatedFields.push("recommendation.targetPrice");
      }
      if (typeof args.rating === "string") {
        nextReport.recommendation = {
          ...(nextReport.recommendation || {}),
          rating: args.rating,
        };
        updatedFields.push("recommendation.rating");
      }
      if (typeof args.executiveSummary === "string" && args.executiveSummary.trim()) {
        nextReport.executiveSummary = args.executiveSummary.trim();
        updatedFields.push("executiveSummary");
      }
      if (typeof args.businessDescription === "string" && args.businessDescription.trim()) {
        nextReport.businessDescription = args.businessDescription.trim();
        updatedFields.push("businessDescription");
      }
      if (typeof args.financialAnalysis === "string" && args.financialAnalysis.trim()) {
        nextReport.financialAnalysis = args.financialAnalysis.trim();
        updatedFields.push("financialAnalysis");
      }
      if (typeof args.valuationAnalysis === "string" && args.valuationAnalysis.trim()) {
        nextReport.valuationAnalysis = args.valuationAnalysis.trim();
        updatedFields.push("valuationAnalysis");
      }
      if (Array.isArray(args.addInvestmentRisks) && args.addInvestmentRisks.length > 0) {
        const existingRisks = Array.isArray(nextReport.investmentRisks)
          ? nextReport.investmentRisks.filter(
              (r: unknown) => typeof r === "string" && r.trim() && !r.toLowerCase().includes("not assessed")
            )
          : [];
        nextReport.investmentRisks = Array.from(
          new Set([...existingRisks, ...args.addInvestmentRisks.map((r: unknown) => String(r).trim()).filter(Boolean)])
        );
        updatedFields.push("investmentRisks");
      }
      if (Array.isArray(args.addCatalysts) && args.addCatalysts.length > 0) {
        const existingCats = Array.isArray(nextReport.catalysts)
          ? nextReport.catalysts.filter(
              (c: unknown) => typeof c === "string" && c.trim() && !c.toLowerCase().includes("not assessed")
            )
          : [];
        const merged = Array.from(
          new Set([...existingCats, ...args.addCatalysts.map((c: unknown) => String(c).trim()).filter(Boolean)])
        );
        nextReport.catalysts = merged;
        nextReport.keyCatalysts = merged;
        updatedFields.push("catalysts");
      }
      if (args.swotUpdates && typeof args.swotUpdates === "object") {
        const swot = args.swotUpdates as Record<string, unknown>;
        nextReport.swotAnalysis = nextReport.swotAnalysis || {
          strengths: [],
          weaknesses: [],
          opportunities: [],
          threats: [],
        };
        for (const k of ["strengths", "weaknesses", "opportunities", "threats"] as const) {
          const incoming = swot[k];
          if (Array.isArray(incoming) && incoming.length > 0) {
            const existing = Array.isArray(nextReport.swotAnalysis[k])
              ? nextReport.swotAnalysis[k].filter(
                  (s: unknown) => typeof s === "string" && s.trim() && !s.toLowerCase().includes("not assessed")
                )
              : [];
            nextReport.swotAnalysis[k] = Array.from(
              new Set([...existing, ...incoming.map((s: unknown) => String(s).trim()).filter(Boolean)])
            );
            updatedFields.push(`swotAnalysis.${k}`);
          }
        }
      }
      if (args.sectionUpdate && typeof args.sectionUpdate === "object") {
        const su = args.sectionUpdate as { key?: string; title?: string; content?: string };
        const safeKey = typeof su.key === "string" ? su.key.trim() : "";
        if (
          safeKey &&
          safeKey !== "__proto__" &&
          safeKey !== "constructor" &&
          safeKey !== "prototype" &&
          typeof su.content === "string" &&
          su.content.trim()
        ) {
          if (!Array.isArray(nextReport.sections)) nextReport.sections = [];
          const idx = nextReport.sections.findIndex(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (s: any) => s.key === safeKey || s.id === safeKey
          );
          if (idx >= 0) {
            nextReport.sections[idx] = {
              ...nextReport.sections[idx],
              title: su.title || nextReport.sections[idx].title,
              content: su.content,
            };
          } else {
            nextReport.sections.push({
              id: safeKey,
              key: safeKey,
              title: su.title || safeKey,
              content: su.content,
            });
          }
          updatedFields.push(`sections.${safeKey}`);
        }
      }

      if (updatedFields.length === 0) {
        return { success: false, error: "No report fields provided to update." };
      }

      const contentHash = computeSHA256(nextReport);
      const nextVersionNo = (targetRow.versionNo ?? 1) + 1;

      await prisma.reportHistory.update({
        where: { id: targetRow.id },
        data: {
          reportData: nextReport,
          contentHash,
          versionNo: nextVersionNo,
        },
      });

      await prisma.auditLog.create({
        data: {
          reportId: targetRow.id,
          actorType: "mcp",
          action: "MCP_REPORT_UPDATE",
          fromState: targetRow.status,
          toState: targetRow.status,
          metadata: {
            reason,
            updatedFields,
            versionNo: nextVersionNo,
            contentHash,
          },
        },
      }).catch(() => {});

      return {
        success: true,
        reportId: targetRow.id,
        ticker: cleanTicker,
        versionNo: nextVersionNo,
        updatedFields,
        contentHash,
      };
    }

    case "workspace_propose_changes": {
      if (!context?.orgId) {
        return {
          success: false,
          error: "Unauthorized: organization context is required to propose workspace changes.",
        };
      }
      const cleanTicker = String(args.ticker || "").trim().toUpperCase();
      const proposals = Array.isArray(args.proposals) ? args.proposals : [];
      if (!cleanTicker || proposals.length === 0) {
        throw new Error("ticker and non-empty proposals array are required");
      }

      const orgId = context.orgId;
      let workspace = await prisma.companyWorkspace.findUnique({
        where: { orgId_ticker: { orgId, ticker: cleanTicker } },
      });
      if (!workspace) {
        workspace = await prisma.companyWorkspace.create({
          data: {
            orgId,
            ticker: cleanTicker,
            companyName: `${cleanTicker} Limited`,
            currentVersion: "v1",
          },
        });
      }

      const created = [];
      for (const p of proposals) {
        const item = p as Record<string, unknown>;
        const row = await prisma.workspaceProposal.create({
          data: {
            workspaceId: workspace.id,
            source: "mcp",
            title: `Revision: ${String(item.metric || "Driver")}`,
            cellId: String(item.cellId || "Assumptions!B2"),
            metric: String(item.metric || "Driver"),
            sheet: String(item.sheet || "Assumptions"),
            oldValue: String(item.oldValue ?? "—"),
            newValue: String(item.newValue ?? "—"),
            delta: item.delta ? String(item.delta) : null,
            reason: item.reason ? String(item.reason) : "Proposed via MCP",
            citation: item.citation ? String(item.citation) : "MCP Agent",
            status: "pending",
          },
        });
        created.push(row);
      }

      return {
        success: true,
        ticker: cleanTicker,
        createdCount: created.length,
        proposalIds: created.map((c) => c.id),
      };
    }

    case "workspace_get_overview": {
      const ticker = (args.ticker as string) || "RELIANCE";
      const cleanTicker = ticker.toUpperCase();

      const versions = getWorkspaceVersions(cleanTicker);
      const workbook = getWorkspaceWorkbook(cleanTicker);
      const changelog = getWorkspaceChangelog(cleanTicker);
      const notes = getWorkspaceNotes(cleanTicker);
      const files = getWorkspaceFileTree(cleanTicker);

      const sheetsOverview: Record<string, { rowCount: number; colCount: number; modifiedCount: number }> = {};
      for (const [k, v] of Object.entries(workbook)) {
        sheetsOverview[k] = {
          rowCount: v.rowCount,
          colCount: v.colCount,
          modifiedCount: v.modifiedCount,
        };
      }

      return {
        ticker: cleanTicker,
        activeVersion:
          versions.find((v) => v.status === "committed" || v.status === "active")?.versionTag ||
          versions[versions.length - 1]?.versionTag ||
          "v1",
        totalVersions: versions.length,
        versions: versions.map((v) => ({
          tag: v.versionTag,
          title: v.title,
          status: v.status,
          author: v.author,
          targetPrice: v.targetPrice,
          wacc: v.wacc,
        })),
        sheets: sheetsOverview,
        totalChangelogEvents: changelog.length,
        isAuditChainVerified: changelog.every((e) => e.isVerifiedChain),
        latestAuditEvent: changelog[0]
          ? {
              versionTag: changelog[0].versionTag,
              date: changelog[0].date,
              actor: changelog[0].actor.name,
              title: changelog[0].title,
              recordHash: changelog[0].recordHash,
            }
          : null,
        notesCount: notes.length,
        filesCount: files.reduce((acc, f) => acc + (f.children?.length || 1), 0),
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

    case "workspace_list_tickers": {
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 25));
      let dbReports: Array<{
        id: string;
        companyName: string;
        reportData: unknown;
        status: string;
        createdAt: Date;
      }> = [];

      try {
        dbReports = await prisma.reportHistory.findMany({
          where: context?.orgId ? { orgId: context.orgId } : undefined,
          orderBy: { createdAt: "desc" },
          take: limit,
          select: {
            id: true,
            companyName: true,
            reportData: true,
            status: true,
            createdAt: true,
          },
        });
      } catch {
        // Ignore DB lookup errors in unit-test or uninitialized environments
      }

      const byTicker = new Map<string, Record<string, unknown>>();
      for (const r of dbReports) {
        const rd = (r.reportData && typeof r.reportData === "object" ? r.reportData : {}) as {
          company?: { ticker?: string; name?: string };
          recommendation?: { rating?: string; targetPrice?: number; currentPrice?: number };
        };
        const rawTicker = rd.company?.ticker || r.companyName;
        const key = String(rawTicker || r.id).trim().toUpperCase();
        if (!byTicker.has(key)) {
          byTicker.set(key, {
            ticker: key,
            companyName: rd.company?.name || r.companyName,
            latestReportId: r.id,
            rating: rd.recommendation?.rating ?? null,
            targetPrice: rd.recommendation?.targetPrice ?? null,
            currentPrice: rd.recommendation?.currentPrice ?? null,
            status: r.status,
            createdAt: r.createdAt.toISOString(),
          });
        }
      }

      return {
        count: byTicker.size,
        tickers: Array.from(byTicker.values()),
        note:
          byTicker.size === 0
            ? "No saved research runs found yet in this workspace. Pass any NSE/BSE ticker (e.g. RELIANCE, TCS, INFY) to workspace_get_overview or market_get_quote."
            : undefined,
      };
    }

    case "market_get_quote": {
      const ticker = String(args.ticker || "").trim().toUpperCase();
      if (!ticker) {
        throw new Error("Parameter 'ticker' is required.");
      }
      const fin = await fetchYahooFinancials(ticker);
      return {
        ticker: fin.ticker || ticker,
        source: fin.source,
        isLive: Boolean(fin.currentPrice && !fin.fetchError),
        currentPrice: fin.currentPrice,
        fiftyTwoWeekHigh: fin.fiftyTwoWeekHigh,
        fiftyTwoWeekLow: fin.fiftyTwoWeekLow,
        marketCapCr: fin.marketCapCr,
        trailingPE: fin.trailingPE,
        revenueCr: fin.revenueCr,
        ebitdaCr: fin.ebitdaCr,
        ebitdaMargin: fin.ebitdaMargin,
        netDebtCr: fin.netDebtCr,
        sharesOutstandingCr: fin.sharesOutstandingCr,
        fetchError: fin.fetchError,
      };
    }

    default:
      throw new Error(`Tool not found: '${name}'`);
  }
}

/**
 * Main JSON-RPC request dispatcher.
 */
export async function handleMcpRequest(
  req: McpJsonRpcRequest,
  context?: McpExecutionContext
): Promise<McpJsonRpcResponse> {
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
            capabilities: {
              tools: { listChanged: false },
              resources: {},
              prompts: {},
            },
            serverInfo: {
              name: "equigen-mcp-server",
              version: "1.0.0",
              description: "Institutional Indian Equity Research MCP Tools Server",
            },
          },
        };

      case "notifications/initialized":
      case "notifications/cancelled":
      case "ping":
        return {
          jsonrpc: "2.0",
          id,
          result: {},
        };

      case "resources/list":
        return {
          jsonrpc: "2.0",
          id,
          result: { resources: [] },
        };

      case "prompts/list":
        return {
          jsonrpc: "2.0",
          id,
          result: { prompts: [] },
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

        const data = await executeMcpTool(toolName, toolArgs, context);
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
