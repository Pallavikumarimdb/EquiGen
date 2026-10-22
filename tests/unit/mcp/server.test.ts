import { describe, it, expect } from "vitest";
import { handleMcpRequest } from "@/lib/mcp/server";

describe("Model Context Protocol (MCP) Server (Week 10: W10-2)", () => {
  it("initializes and reports protocol version and tool capabilities", async () => {
    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
    });

    expect(res.jsonrpc).toBe("2.0");
    expect(res.id).toBe(1);
    expect(res.result).toBeDefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = res.result as any;
    expect(r.serverInfo.name).toBe("equigen-mcp-server");
    expect(r.protocolVersion).toBe("2024-11-05");
  });

  it("lists institutional tools manifest: valuation_engine, variance_check, compliance_check", async () => {
    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "req-tools",
      method: "tools/list",
    });

    expect(res.jsonrpc).toBe("2.0");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools = (res.result as any).tools;
    expect(tools).toHaveLength(3);
    expect(tools.map((t: { name: string }) => t.name)).toEqual([
      "valuation_engine",
      "variance_check",
      "compliance_check",
    ]);
  });

  it("executes valuation_engine tool deterministically for industrial 3-statement DCF", async () => {
    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "val-1",
      method: "tools/call",
      params: {
        name: "valuation_engine",
        arguments: {
          sector: "industrial",
          baseRevenue: 10000,
          volumeGrowthRate: 0.10,
          pricingGrowthRate: 0.05,
          ebitdaMargin: 0.20,
          taxRate: 0.25,
          wacc: 0.115,
          terminalGrowth: 0.04,
          sharesOutstandingCr: 100,
        },
      },
    });

    expect(res.error).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const text = (res.result as any).content[0].text;
    const parsed = JSON.parse(text);

    expect(parsed.engine).toBe("three_statement_dcf");
    expect(parsed.targetPrice).toBeGreaterThan(0);
    expect(parsed.projectedYears).toHaveLength(5);
  });

  it("executes valuation_engine tool for banking sector (P/BV-RoE and Residual Income)", async () => {
    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "val-bank",
      method: "tools/call",
      params: {
        name: "valuation_engine",
        arguments: {
          sector: "banking",
          bookValuePerShare: 240,
          targetRoe: 0.165,
          costOfEquity: 0.12,
          terminalGrowth: 0.05,
          nim: 0.039,
          creditCost: 0.007,
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const text = (res.result as any).content[0].text;
    const parsed = JSON.parse(text);

    expect(parsed.engine).toBe("banking_valuation");
    expect(parsed.synthesis.targetPrice).toBeGreaterThan(parsed.driversUsed.bookValuePerShare);
  });

  it("executes variance_check tool returning beat/miss arithmetic and significance", async () => {
    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "var-1",
      method: "tools/call",
      params: {
        name: "variance_check",
        arguments: {
          symbol: "TATASTEEL",
          fiscalQuarter: "Q2 FY25",
          actuals: { revenue: 53904.7, ebitda: 6245.2, pat: 833.4 },
          estimates: { revenue: 52100.0, ebitda: 5900.0, pat: 750.0 },
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const text = (res.result as any).content[0].text;
    const parsed = JSON.parse(text);

    expect(parsed.symbol).toBe("TATASTEEL");
    expect(parsed.overallVerdict).toBe("beat");
    expect(parsed.revenue.actual).toBe(53904.7);
    expect(parsed.revenue.delta).toBeCloseTo(1804.7, 1);
  });

  it("executes compliance_check tool auditing SEBI Research Analyst rules", async () => {
    const noteMarkdown = `# TATA STEEL Q2 FY25 RESULTS UPDATE
Price Target: ₹175 (CMP: ₹155)
Recommendation: BUY

## Regulatory Disclosures & Conflicts
The research analyst certifies that all views expressed accurately reflect personal views.
Registration No: INH000012345
Financial Interest: Neither the analyst nor associates hold >1% securities of the subject company.
Past 12 months compensation: None from merchant banking or investment banking activities.`;

    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "comp-1",
      method: "tools/call",
      params: {
        name: "compliance_check",
        arguments: {
          reportText: noteMarkdown,
          authorName: "Anand Sharma",
          sebiRegNo: "INH000012345",
          targetPrice: 175,
          currentPrice: 155,
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const text = (res.result as any).content[0].text;
    const parsed = JSON.parse(text);

    expect(parsed.passed).toBe(true);
    expect(parsed.score).toBeGreaterThanOrEqual(90);
  });

  it("returns appropriate JSON-RPC errors for unknown methods and unknown tools", async () => {
    const resMethod = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 99,
      method: "unknown/method",
    });
    expect(resMethod.error?.code).toBe(-32601);

    const resTool = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 100,
      method: "tools/call",
      params: { name: "non_existent_tool" },
    });
    expect(resTool.error?.code).toBe(-32000);
    expect(resTool.error?.message).toContain("Tool not found");
  });
});
