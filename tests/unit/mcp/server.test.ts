import { describe, it, expect, beforeEach } from "vitest";
import { handleMcpRequest } from "@/lib/mcp/server";
import { resetWorkspaceStores } from "@/lib/workspace/workspaceManager";

describe("Model Context Protocol (MCP) Server (Week 10: W10-2)", () => {
  beforeEach(() => {
    resetWorkspaceStores();
  });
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

  it("lists institutional tools manifest including core modeling and complete workspace features", async () => {
    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "req-tools",
      method: "tools/list",
    });

    expect(res.jsonrpc).toBe("2.0");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools = (res.result as any).tools;
    expect(tools).toHaveLength(21);
    const toolNames = tools.map((t: { name: string }) => t.name);
    expect(toolNames).toContain("valuation_engine");
    expect(toolNames).toContain("report_update_section");
    expect(toolNames).toContain("workspace_propose_changes");
    expect(toolNames).toContain("variance_check");
    expect(toolNames).toContain("compliance_check");
    expect(toolNames).toContain("workspace_list_versions");
    expect(toolNames).toContain("workspace_read_model");
    expect(toolNames).toContain("workspace_update_cell");
    expect(toolNames).toContain("workspace_create_version");
    expect(toolNames).toContain("workspace_compare_versions");
    expect(toolNames).toContain("workspace_accept_version");
    expect(toolNames).toContain("workspace_reject_version");
    expect(toolNames).toContain("workspace_get_changelog");
    expect(toolNames).toContain("workspace_query_audit_trail");
    expect(toolNames).toContain("report_get_data");
    expect(toolNames).toContain("workspace_get_overview");
    expect(toolNames).toContain("workspace_get_evidence_pack");
    expect(toolNames).toContain("workspace_list_files");
    expect(toolNames).toContain("workspace_manage_notes");
    expect(toolNames).toContain("workspace_list_tickers");
    expect(toolNames).toContain("market_get_quote");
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

  // ─── Workspace Features MCP Tests ─────────────────────────────────────────

  it("lists workspace model versions via workspace_list_versions", async () => {
    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-list-1",
      method: "tools/call",
      params: {
        name: "workspace_list_versions",
        arguments: { ticker: "RELIANCE" },
      },
    });

    expect(res.error).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parsed = JSON.parse((res.result as any).content[0].text);
    expect(parsed.ticker).toBe("RELIANCE");
    expect(parsed.totalVersions).toBeGreaterThanOrEqual(1);
    expect(parsed.versions[0].versionTag).toBe("v1");
  });

  it("reads financial model sheets and cell coordinates via workspace_read_model", async () => {
    // 1. Read sheet summaries
    const resSummary = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-read-summary",
      method: "tools/call",
      params: {
        name: "workspace_read_model",
        arguments: { ticker: "RELIANCE" },
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const summary = JSON.parse((resSummary.result as any).content[0].text);
    expect(summary.availableSheets).toContain("Assumptions");
    expect(summary.availableSheets).toContain("DCF Valuation");

    // 2. Read specific cell B2 in Assumptions
    const resCell = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-read-cell",
      method: "tools/call",
      params: {
        name: "workspace_read_model",
        arguments: {
          ticker: "RELIANCE",
          sheetName: "Assumptions",
          cellRange: "B2",
        },
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cellData = JSON.parse((resCell.result as any).content[0].text);
    expect(cellData.sheet).toBe("Assumptions");
    expect(cellData.cellAddress).toBe("B2");
    expect(cellData.cellData.value).toBeDefined();
  });

  it("mutates model cell with audit provenance via workspace_update_cell", async () => {
    const res = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-update-cell",
      method: "tools/call",
      params: {
        name: "workspace_update_cell",
        arguments: {
          ticker: "RELIANCE",
          sheetName: "Assumptions",
          cellAddress: "B2",
          value: "₹205.00",
          formula: "=Base_ARPU*1.128",
          reason: "Post-IPO uncapped 5G monetization ramp",
          citation: {
            document: "Jio_DRHP_Section4.pdf",
            page: 12,
            quote: "ARPU escalation trajectory",
          },
        },
      },
    });

    expect(res.error).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parsed = JSON.parse((res.result as any).content[0].text);
    expect(parsed.success).toBe(true);
    expect(parsed.cell).toBe("B2");
    expect(parsed.newValue).toBe("₹205.00");
    expect(parsed.isAiModified).toBe(true);
  });

  it("creates, compares, accepts, and rejects model versions via workspace MCP tools", async () => {
    // 1. Create v3 version
    const resCreate = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-create-v3",
      method: "tools/call",
      params: {
        name: "workspace_create_version",
        arguments: {
          ticker: "RELIANCE",
          versionTag: "v3",
          title: "Jio Post-IPO 5G Monetization & Deleveraging",
          summary: "Net debt paydown funded by Jio public offering proceeds.",
          author: "Claude 3.7 Sonnet (via EquiGen MCP)",
          targetPrice: 1243,
          priorTargetPrice: 1077,
          wacc: 10.8,
          filingRef: "BSE-500325-JIO-IPO-SOTP",
          triggerSource: "BSE Filing / DRHP Prospectus",
          changes: [
            {
              cellId: "Assumptions!B2",
              metric: "Jio ARPU (₹/subscriber/month)",
              sheet: "Assumptions",
              oldValue: "₹195.10",
              newValue: "₹208.50",
              delta: "+6.87%",
              isNegative: false,
              reason: "Post-IPO 5G uncapped tier tariff hike realization.",
              citation: "Jio DRHP, Page 14",
            },
            {
              cellId: "DCF Valuation!B8",
              metric: "Blended Cost of Capital (WACC)",
              sheet: "DCF Valuation",
              oldValue: "11.2%",
              newValue: "10.8%",
              delta: "-40 bps",
              isNegative: false,
              reason: "Deleveraging reducing parent net debt and interest coverage spread.",
              citation: "Consolidated Balance Sheet Post-OFS",
            },
          ],
        },
      },
    });

    expect(resCreate.error).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const created = JSON.parse((resCreate.result as any).content[0].text);
    expect(created.success).toBe(true);
    expect(created.createdVersion.versionTag).toBe("v3");
    expect(created.createdVersion.targetPrice).toBe(1243);
    expect(created.changelogEvent.recordHash).toBeDefined();

    // 2. Compare versions v2 vs v3
    const resCompare = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-compare",
      method: "tools/call",
      params: {
        name: "workspace_compare_versions",
        arguments: {
          ticker: "RELIANCE",
          baseVersion: "v2",
          targetVersion: "v3",
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const compared = JSON.parse((resCompare.result as any).content[0].text);
    expect(compared.comparison.targetPrice.updated).toBe(1243);
    expect(compared.comparison.sheets.Assumptions.modifiedCount).toBeGreaterThanOrEqual(1);

    // 3. Accept v3 model version
    const resAccept = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-accept",
      method: "tools/call",
      params: {
        name: "workspace_accept_version",
        arguments: {
          ticker: "RELIANCE",
          versionTag: "v3",
          author: "Vikram Malhotra (SEBI RA)",
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const accepted = JSON.parse((resAccept.result as any).content[0].text);
    expect(accepted.status).toBe("accepted");
    expect(accepted.acceptedVersion.status).toBe("accepted");

    // 4. Reject and rollback to prior baseline
    const resReject = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-reject",
      method: "tools/call",
      params: {
        name: "workspace_reject_version",
        arguments: {
          ticker: "RELIANCE",
          versionTag: "v3",
          reason: "Conservative risk adjustment declining aggressive subscriber monetization",
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rejected = JSON.parse((resReject.result as any).content[0].text);
    expect(rejected.status).toBe("rejected");
    expect(rejected.revertedToVersion.versionTag).toBe("v1");
  });

  it("retrieves immutable changelog and evidence pack via workspace MCP tools", async () => {
    // 0. Create a real version so changelog has an authentic event
    await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-seed-commit",
      method: "tools/call",
      params: {
        name: "workspace_create_version",
        arguments: {
          ticker: "RELIANCE",
          versionTag: "v2",
          title: "Q3 Model Calibration",
          author: "Test Analyst",
          targetPrice: 1320,
          priorTargetPrice: 1246,
          changes: [
            {
              cellId: "Assumptions!B2",
              metric: "Revenue Growth",
              sheet: "Assumptions",
              oldValue: "10%",
              newValue: "12%",
              delta: "+200 bps",
              reason: "Live exchange filing calibration",
              citation: "BSE Filing",
            },
          ],
        },
      },
    });

    // 1. Get Changelog
    const resLog = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-log",
      method: "tools/call",
      params: {
        name: "workspace_get_changelog",
        arguments: { ticker: "RELIANCE" },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const logData = JSON.parse((resLog.result as any).content[0].text);
    expect(logData.totalEvents).toBeGreaterThanOrEqual(1);
    expect(logData.isChainVerified).toBe(true);
    expect(logData.events5W).toBeDefined();
    expect(logData.events5W.length).toBeGreaterThanOrEqual(1);
    expect(logData.events5W[0].who.name).toBe("Test Analyst");
    expect(logData.auditMarkdown).toContain("Immutable SEBI RA Audit Ledger & 5W Model Change Log");

    // 2. Query Audit Trail for pinpoint cell coordinate (Assumptions!B2)
    const resAuditQuery = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-query",
      method: "tools/call",
      params: {
        name: "workspace_query_audit_trail",
        arguments: {
          ticker: "RELIANCE",
          metricOrCell: "Assumptions!B2",
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const queryData = JSON.parse((resAuditQuery.result as any).content[0].text);
    expect(queryData.matchCount).toBeGreaterThanOrEqual(1);
    expect(queryData.matches[0].fiveW.who).toContain("Test Analyst");
    expect(queryData.matches[0].fiveW.where).toBe("Assumptions!B2");
    expect(queryData.matches[0].fiveW.what).toContain("Revenue Growth");

    // 3. Get Complete Institutional Report Data
    const resReport = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-report",
      method: "tools/call",
      params: {
        name: "report_get_data",
        arguments: {
          ticker: "RELIANCE",
          section: "all",
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const reportRes = JSON.parse((resReport.result as any).content[0].text);
    expect(reportRes.ticker).toBe("RELIANCE");
    expect(reportRes.reportData.recommendation.rating).toBe("BUY");
    expect(reportRes.reportMarkdown).toContain("Reliance Industries");

    // 4. Get 360-Degree Company Workspace Overview
    const resOverview = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-overview",
      method: "tools/call",
      params: {
        name: "workspace_get_overview",
        arguments: {
          ticker: "RELIANCE",
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const overviewRes = JSON.parse((resOverview.result as any).content[0].text);
    expect(overviewRes.ticker).toBe("RELIANCE");
    expect(overviewRes.totalVersions).toBeGreaterThanOrEqual(2);
    expect(overviewRes.sheets["P&L"]).toBeDefined();
    expect(overviewRes.isAuditChainVerified).toBe(true);

    // 5. Get Evidence Pack
    const resEvidence = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-evidence",
      method: "tools/call",
      params: {
        name: "workspace_get_evidence_pack",
        arguments: {
          ticker: "RELIANCE",
          cellId: "Assumptions!B2",
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const evidenceData = JSON.parse((resEvidence.result as any).content[0].text);
    expect(evidenceData.statutoryDocument).toBeTruthy();
    expect(evidenceData.exchangeFilingRef).toBeTruthy();
    expect(evidenceData.verbatimExcerpt).not.toContain("Jio ARPU");
  });

  it("lists workspace files and manages researcher notes via workspace MCP tools", async () => {
    // 1. List workspace files
    const resFiles = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-files",
      method: "tools/call",
      params: {
        name: "workspace_list_files",
        arguments: { ticker: "RELIANCE" },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filesData = JSON.parse((resFiles.result as any).content[0].text);
    expect(filesData.files.map((f: { name: string }) => f.name)).toEqual([
      "Models",
      "Filings",
      "Research Docs",
      "Notes",
    ]);

    // 2. Manage notes: list
    const resNotesList = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-notes-list",
      method: "tools/call",
      params: {
        name: "workspace_manage_notes",
        arguments: { ticker: "RELIANCE", action: "list" },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const notesList = JSON.parse((resNotesList.result as any).content[0].text);
    expect(notesList.totalNotes).toBe(0);

    // 3. Manage notes: create
    const resNotesCreate = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-notes-create",
      method: "tools/call",
      params: {
        name: "workspace_manage_notes",
        arguments: {
          ticker: "RELIANCE",
          action: "create",
          title: "ChatGPT Note: Jio 5G FWA Momentum",
          content: "JioAirFiber installations reaching 1.2M run rate. Positive readthrough for broadband ARPU. #jio #broadband",
          tags: ["#jio", "#broadband"],
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const createdNote = JSON.parse((resNotesCreate.result as any).content[0].text);
    expect(createdNote.success).toBe(true);
    expect(createdNote.createdNote.title).toBe("ChatGPT Note: Jio 5G FWA Momentum");
    const createdNoteId = createdNote.createdNote.id;

    // 4. Manage notes: delete
    const resNotesDelete = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ws-notes-del",
      method: "tools/call",
      params: {
        name: "workspace_manage_notes",
        arguments: {
          ticker: "RELIANCE",
          action: "delete",
          noteId: createdNoteId,
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const deleteRes = JSON.parse((resNotesDelete.result as any).content[0].text);
    expect(deleteRes.success).toBe(true);
  });

  it("handles MCP lifecycle notifications, ping, resources/list, and prompts/list cleanly", async () => {
    const pingRes = await handleMcpRequest({ jsonrpc: "2.0", id: "p1", method: "ping" });
    expect(pingRes.error).toBeUndefined();
    expect(pingRes.result).toEqual({});

    const notifRes = await handleMcpRequest({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notifRes.error).toBeUndefined();

    const resourcesRes = await handleMcpRequest({ jsonrpc: "2.0", id: "r1", method: "resources/list" });
    expect(resourcesRes.error).toBeUndefined();
    expect(resourcesRes.result).toEqual({ resources: [] });

    const promptsRes = await handleMcpRequest({ jsonrpc: "2.0", id: "pr1", method: "prompts/list" });
    expect(promptsRes.error).toBeUndefined();
    expect(promptsRes.result).toEqual({ prompts: [] });
  });

  it("reports consistent activeVersion in workspace_get_overview when only v1 exists", async () => {
    const overviewRes = await handleMcpRequest({
      jsonrpc: "2.0",
      id: "ov-1",
      method: "tools/call",
      params: {
        name: "workspace_get_overview",
        arguments: { ticker: "RELIANCE" },
      },
    });

    expect(overviewRes.error).toBeUndefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parsed = JSON.parse((overviewRes.result as any).content[0].text);
    expect(parsed.activeVersion).toBe("v1");
  });
});
