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
