/**
 * EquiGen Design-Partner API Specification (OpenAPI 3.1.0) — planv1.md (Week 10: Task W10-3)
 *
 * Institutional API specification for design partners, quantitative desks,
 * and AI copilot integrations across Indian equity research workflows.
 */

export const EQUIGEN_OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: {
    title: "EquiGen Institutional Equity Research API",
    version: "1.0.0",
    description:
      "Automated compliance-grade research platform for Indian equity markets. Integrates BSE/NSE live corporate announcements, deterministic 3-statement modeling, quantitative results variance, SEBI (Research Analysts) Regulations 2014 compliance gates, and Excel round-trip drivers.",
    contact: {
      name: "EquiGen Institutional Support",
      email: "api@equigen.in",
      url: "https://equigen.in",
    },
  },
  servers: [
    {
      url: "https://app.equigen.in",
      description: "Production Server",
    },
    {
      url: "http://localhost:3000",
      description: "Local Development Server",
    },
  ],
  security: [
    {
      ApiKeyAuth: [],
    },
    {
      BearerAuth: [],
    },
  ],
  paths: {
    "/api/variance": {
      get: {
        summary: "Get Earnings Variance for a Ticker",
        description:
          "Returns historical and latest quarter beat/miss variance between reported filing actuals and model estimates with arithmetic deltas and primary filing provenance.",
        parameters: [
          {
            name: "ticker",
            in: "query",
            required: true,
            schema: { type: "string", example: "TATASTEEL" },
            description: "BSE or NSE ticker symbol",
          },
          {
            name: "quarter",
            in: "query",
            required: false,
            schema: { type: "string", example: "Q2 FY25" },
            description: "Fiscal quarter label",
          },
        ],
        responses: {
          "200": {
            description: "Variance details retrieved successfully",
          },
          "401": { description: "Unauthorized" },
          "404": { description: "Ticker variance not found" },
        },
      },
      post: {
        summary: "Calculate and Store Earnings Variance",
        description:
          "Computes exact quantitative variance between actuals and estimates with zero arithmetic hallucination.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["symbol", "fiscalQuarter", "actual", "estimate"],
                properties: {
                  symbol: { type: "string", example: "TATASTEEL" },
                  fiscalQuarter: { type: "string", example: "Q2 FY25" },
                  actual: {
                    type: "object",
                    properties: {
                      revenue: { type: "number", example: 53904.7 },
                      ebitda: { type: "number", example: 6245.2 },
                      pat: { type: "number", example: 833.4 },
                    },
                  },
                  estimate: {
                    type: "object",
                    properties: {
                      revenue: { type: "number", example: 52100.0 },
                      ebitda: { type: "number", example: 5900.0 },
                      pat: { type: "number", example: 750.0 },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Variance calculated successfully" },
          "400": { description: "Invalid input" },
        },
      },
    },
    "/api/what-if/rerun": {
      post: {
        summary: "Interactive What-If Valuation Rerun",
        description:
          "Applies driver adjustments to the deterministic valuation engine (3-statement DCF or Banking P/BV-RoE/Residual Income) and returns Target Price diff and audit log.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["reportId", "deltas"],
                properties: {
                  reportId: { type: "string" },
                  sector: { type: "string", enum: ["industrial", "banking", "nbfc"] },
                  deltas: {
                    type: "object",
                    description: "Key-value driver overrides (e.g. { volumeGrowthRate: 0.10, ebitdaMargin: 0.19 })",
                  },
                  notes: { type: "string", description: "Analyst rationale for estimate revision" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Rerun completed with target price diff" },
        },
      },
    },
    "/api/excel/export": {
      get: {
        summary: "Export Audit-Ready Excel Financial Model (.xlsx)",
        description:
          "Generates a multi-sheet, 100% formula-backed workbook with color-coded editable driver cells and cryptographic SEBI attestation.",
        parameters: [
          { name: "reportId", in: "query", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": {
            description: "Binary .xlsx workbook download",
            content: {
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {},
            },
          },
        },
      },
    },
    "/api/excel/import": {
      post: {
        summary: "Import Edited Excel Model & Diff Validation",
        description:
          "Parses an analyst-edited Excel model, enforces financial sanity boundaries, extracts driver diffs, and computes Target Price what-if impact.",
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                properties: {
                  file: { type: "string", format: "binary" },
                  reportId: { type: "string" },
                  sector: { type: "string", enum: ["industrial", "banking", "nbfc"] },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Imported drivers with diffs and valuation impact" },
          "422": { description: "Validation failure on driver values" },
        },
      },
    },
    "/api/mcp": {
      get: {
        summary: "Model Context Protocol Tool Discovery",
        description: "Returns MCP tool manifest including deterministic financial modeling, SEBI compliance, and complete workspace capabilities (multi-version management, spreadsheet cell reading & updating, pairwise diffs, acceptance/rejection sign-off, changelog, and notes).",
        responses: {
          "200": { description: "MCP manifest and active tools" },
        },
      },
      post: {
        summary: "Model Context Protocol JSON-RPC 2.0 Dispatcher",
        description:
          "Executes MCP tool requests from external AI copilots (ChatGPT, Claude Desktop, Cursor, IDE assistants) to directly inspect, mutate, compare, accept, or reject models inside EquiGen.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["jsonrpc", "method"],
                properties: {
                  jsonrpc: { type: "string", example: "2.0" },
                  id: { type: "string", example: "1" },
                  method: { type: "string", example: "tools/call" },
                  params: {
                    type: "object",
                    properties: {
                      name: { type: "string", example: "valuation_engine" },
                      arguments: { type: "object" },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "JSON-RPC 2.0 response" },
        },
      },
    },
    "/api/thesis": {
      get: {
        summary: "Get Living Thesis Ledger for Ticker",
        description:
          "Returns all thesis claims and their current evaluation status (intact, drifting, broken) against earnings actuals.",
        parameters: [
          { name: "ticker", in: "query", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Thesis claims and assessment history" },
        },
      },
      post: {
        summary: "Evaluate Thesis Claims Against Results",
        description: "Evaluates claims deterministically against observed results metrics.",
        responses: {
          "200": { description: "Evaluated claims summary" },
        },
      },
    },
    "/api/events": {
      get: {
        summary: "Get Exchange Announcements Feed",
        description:
          "Returns live BSE/NSE corporate announcements categorized into Priority (score >= 70) and Digest lanes.",
        parameters: [
          { name: "lane", in: "query", schema: { type: "string", enum: ["priority", "digest", "all"] } },
          { name: "limit", in: "query", schema: { type: "integer", default: 40 } },
        ],
        responses: {
          "200": { description: "List of announcements" },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: "apiKey",
        in: "header",
        name: "x-api-key",
        description: "Tenant Programmatic API Key (format: eq_live_...)",
      },
      BearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "API Key or JWT",
        description: "Bearer eq_live_... token",
      },
    },
  },
};
