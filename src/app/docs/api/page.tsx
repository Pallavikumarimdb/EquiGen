"use client";

import React, { useState } from "react";
import {
  Code2,
  Key,
  ShieldAlert,
  Zap,
  Layers,
  CheckCircle2,
  Copy,
  ExternalLink,
} from "lucide-react";

interface EndpointDoc {
  method: "GET" | "POST" | "DELETE";
  path: string;
  title: string;
  description: string;
  scope: string;
  curlExample: string;
  responseExample: string;
}

const ENDPOINTS: EndpointDoc[] = [
  {
    method: "POST",
    path: "/api/excel/import",
    title: "Excel Model Round-Trip Importer",
    description:
      "Parses an analyst-edited Excel model (.xlsx), validates driver ranges, computes field-level diffs, and reruns the valuation engine to compute Target Price impact.",
    scope: "valuation",
    curlExample: `curl -X POST https://app.equigen.in/api/excel/import \\
  -H "x-api-key: eq_live_your_api_key_here" \\
  -F "file=@/path/to/TataSteel_Financial_Model.xlsx" \\
  -F "sector=industrial"`,
    responseExample: `{
  "success": true,
  "diffs": [
    {
      "field": "ebitdaMargin",
      "label": "Baseline EBITDA Margin",
      "oldValue": 0.18,
      "newValue": 0.20,
      "delta": 0.02,
      "percentChange": 11.11,
      "unit": "%"
    }
  ],
  "valuationImpact": {
    "engine": "three_statement_dcf",
    "oldTargetPrice": 168.4,
    "newTargetPrice": 184.2,
    "targetPriceDelta": 15.8,
    "targetPriceChangePct": 9.38
  }
}`,
  },
  {
    method: "POST",
    path: "/api/mcp",
    title: "Model Context Protocol (MCP) Dispatcher",
    description:
      "Standard JSON-RPC 2.0 interface for AI copilots (ChatGPT, Claude Desktop, Cursor). Exposes complete workspace operations: multi-version model management, spreadsheet cell reading/updating, pairwise comparisons, version sign-off/rejection, changelog ledger, and thesis notes.",
    scope: "mcp",
    curlExample: `curl -X POST https://app.equigen.in/api/mcp \\
  -H "x-api-key: eq_live_your_api_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "variance_check",
      "arguments": {
        "symbol": "TATASTEEL",
        "fiscalQuarter": "Q2 FY25",
        "actuals": { "revenue": 53904.7, "ebitda": 6245.2, "pat": 833.4 },
        "estimates": { "revenue": 52100.0, "ebitda": 5900.0, "pat": 750.0 }
      }
    }
  }'`,
    responseExample: `{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\\n  \\"symbol\\": \\"TATASTEEL\\",\\n  \\"overallVerdict\\": \\"beat\\",\\n  \\"revenueBeatMiss\\": \\"beat\\"\\n}"
      }
    ]
  }
}`,
  },
  {
    method: "POST",
    path: "/api/mcp (Workspace Direct Integration)",
    title: "MCP Workspace: Inspect, Mutate & Version Models",
    description:
      "Allows ChatGPT, Claude Desktop, and external autonomous agents to read spreadsheet sheets/cells, update model drivers, create new versions, compare pairwise diffs, or execute supervisory sign-offs.",
    scope: "mcp",
    curlExample: `curl -X POST https://app.equigen.in/api/mcp \\
  -H "x-api-key: eq_live_your_api_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "workspace_read_model",
      "arguments": {
        "ticker": "RELIANCE",
        "sheetName": "Assumptions",
        "cellRange": "B2"
      }
    }
  }'`,
    responseExample: `{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\\n  \\"ticker\\": \\"RELIANCE\\",\\n  \\"sheet\\": \\"Assumptions\\",\\n  \\"cellAddress\\": \\"B2\\",\\n  \\"cellData\\": {\\n    \\"value\\": \\"₹195.10\\",\\n    \\"formula\\": \\"=Headline_Tariff_Hike_v2\\",\\n    \\"isAiModified\\": true,\\n    \\"aiDelta\\": \\"+7.37%\\"\\n  }\\n}"
      }
    ]
  }
}`,
  },
  {
    method: "POST",
    path: "/api/what-if/rerun",
    title: "What-If Valuation Rerun",
    description:
      "Applies driver adjustments to the deterministic valuation engine and outputs Target Price diffs with full audit trail.",
    scope: "valuation",
    curlExample: `curl -X POST https://app.equigen.in/api/what-if/rerun \\
  -H "x-api-key: eq_live_your_api_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "reportId": "rep-tata-steel-q2",
    "deltas": { "volumeGrowthRate": 0.10, "ebitdaMargin": 0.19 },
    "notes": "Capacity ramp-up guidance from Q2 earnings call"
  }'`,
    responseExample: `{
  "success": true,
  "oldTargetPrice": 168.4,
  "newTargetPrice": 179.5,
  "targetPriceDelta": 11.1,
  "changePercent": 6.59,
  "estimateChangeId": "est-uuid-1234"
}`,
  },
  {
    method: "GET",
    path: "/api/variance?ticker=TATASTEEL",
    title: "Results-Day Earnings Variance",
    description:
      "Fetches beat/miss variance and provenance links between reported actuals and model estimates.",
    scope: "read",
    curlExample: `curl -X GET "https://app.equigen.in/api/variance?ticker=TATASTEEL" \\
  -H "x-api-key: eq_live_your_api_key_here"`,
    responseExample: `{
  "symbol": "TATASTEEL",
  "fiscalQuarter": "Q2 FY25",
  "revenue": { "actual": 53904.7, "estimate": 52100.0, "delta": 1804.7, "deltaPct": 3.46, "verdict": "beat" },
  "overallVerdict": "beat"
}`,
  },
];

export default function ApiDocumentationPage() {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleCopy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-6 md:p-12">
      <div className="max-w-5xl mx-auto space-y-10">
        {/* Header */}
        <div className="space-y-3 border-b border-slate-800 pb-8">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <Code2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                EquiGen Institutional API Documentation
              </h1>
              <p className="text-sm text-slate-400">
                Design-Partner API Reference & Distribution Surfaces (Version 1.0.0)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-4 pt-2">
            <a
              href="/api/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              OpenAPI 3.1 Spec (JSON)
            </a>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 py-1.5">
              <ShieldAlert className="h-4 w-4 text-emerald-400" />
              SEBI RA registration field available — analyst responsible for own compliance
            </span>
          </div>
        </div>

        {/* Authentication & Rate Limiting Overview */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-800 bg-slate-850 p-6 space-y-3">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
              <Key className="h-4 w-4" />
              Authentication & Scopes
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Every request must present an organization API key in the <code className="text-emerald-300 font-mono">x-api-key</code> header or as a Bearer token:
            </p>
            <div className="rounded bg-slate-950 p-2.5 font-mono text-xs text-slate-200 border border-slate-800">
              x-api-key: eq_live_9b4e...
            </div>
            <p className="text-[11px] text-slate-400">
              Scopes enforce principle of least privilege: <code className="text-slate-300">read</code>, <code className="text-slate-300">valuation</code>, <code className="text-slate-300">variance</code>, <code className="text-slate-300">mcp</code>.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-850 p-6 space-y-3">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
              <Zap className="h-4 w-4" />
              Rate Limits & Multi-Tenancy
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              All API keys are strictly tenant-isolated and bounded to configurable requests-per-minute limits (default 60 rpm).
            </p>
            <div className="text-xs space-y-1 text-slate-400">
              <div>• HTTP 429 returned on rate breach with <code className="text-slate-300 font-mono">Retry-After</code> headers.</div>
              <div>• SHA-256 key hashing prevents database credential leakage.</div>
            </div>
          </div>
        </div>

        {/* Endpoints */}
        <div className="space-y-8">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Layers className="h-5 w-5 text-emerald-400" />
            Core Distribution Endpoints
          </h2>

          <div className="space-y-6">
            {ENDPOINTS.map((ep, idx) => (
              <div
                key={ep.path}
                className="rounded-xl border border-slate-800 bg-slate-850 p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`font-mono text-xs font-bold px-2.5 py-1 rounded ${
                        ep.method === "GET"
                          ? "bg-sky-500/20 text-sky-400 border border-sky-500/30"
                          : "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      }`}
                    >
                      {ep.method}
                    </span>
                    <span className="font-mono text-sm font-semibold text-white">
                      {ep.path}
                    </span>
                  </div>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                    Scope: {ep.scope}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-200">{ep.title}</h3>
                  <p className="text-xs text-slate-400 mt-1">{ep.description}</p>
                </div>

                {/* cURL Example */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold text-slate-300">Request Example</span>
                    <button
                      onClick={() => handleCopy(ep.curlExample, idx * 2)}
                      className="inline-flex items-center gap-1 text-[11px] hover:text-emerald-400 text-slate-400 transition-colors cursor-pointer"
                    >
                      {copiedIndex === idx * 2 ? (
                        <>
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy cURL
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="rounded-lg bg-slate-950 p-4 font-mono text-xs text-slate-300 overflow-x-auto border border-slate-800">
                    {ep.curlExample}
                  </pre>
                </div>

                {/* Response Example */}
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-300">Response (200 OK)</span>
                  <pre className="rounded-lg bg-slate-950 p-4 font-mono text-xs text-emerald-400/90 overflow-x-auto border border-slate-800">
                    {ep.responseExample}
                  </pre>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
