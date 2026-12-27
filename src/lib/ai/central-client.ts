/**
 * Centralized AI Client for EquiGen.
 *
 * Single source of truth for all LLM calls (Chat, Planning, Copilot, Agentic workflows).
 * Replaces scattered, duplicate ad-hoc LLM calls with a single unified router,
 * respecting centralized API keys (OpenRouter / Groq / OpenAI), token rate ceilings,
 * and graceful fallback ladders.
 */

import {
  SystemMessage,
  HumanMessage,
  AIMessage,
  AIMessageChunk,
  ToolMessage,
  BaseMessage,
} from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { createLangChainChatModel } from "./langchain-service";
import { fetchNewsAndFilings, NewsArticle } from "./tools/news-search-tool";
import { compactAndPersistSessionSummary } from "./context-compactor";
import { assembleChatContext } from "./context-assembler";
import { createWorkspaceChatTools } from "./tools/workspace-chat-tools";
import { LoopSafetyGuard } from "./loop-safety";
import { AgentMemoryRecord, formatAgentMemoriesMarkdown } from "./memory/agent-memory";
import {
  formatLiveTelemetryMarkdown,
  LiveWorkspacePayload,
  WorkspacePatchProposal,
} from "../workspace/liveWorkspaceTelemetry";
import {
  formatWorkspaceChangelogMarkdown,
  formatWorkspaceModelSummaryMarkdown,
} from "../workspace/workspaceManager";

export interface ChatHistoryTurn {
  role: "user" | "agent" | "assistant" | "system";
  content: string;
}

export interface CentralizedChatRequest {
  prompt: string;
  history?: ChatHistoryTurn[];
  signal?: AbortSignal;
  systemPrompt?: string;
  companyName?: string;
  ticker?: string;
  cmp?: number;
  tp?: number;
  rating?: string;
  persona?: string;
  // BYOK & model routing parameters
  provider?: "groq" | "openai" | "openrouter" | "ollama" | "anthropic" | "gemini";
  apiKey?: string;
  baseUrl?: string;
  modelName?: string;
  temperature?: number;
  maxTokens?: number;
  // Full report context for agent intelligence
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  reportData?: any;
  // Live browser workspace snapshot (uploaded Excel workbooks, sheets, file tree, notes, 5W changelog)
  workspaceContext?: string;
  // Durable memory, session compaction & real-time screen telemetry
  sessionId?: string;
  orgId?: string;
  userId?: string;
  memories?: AgentMemoryRecord[];
  rollingSummary?: string | null;
  liveWorkspace?: LiveWorkspacePayload;
  enableTools?: boolean;
}

export interface CentralizedChatResponse {
  content: string;
  modelUsed: string;
  source: "openrouter" | "groq" | "openai" | "ollama" | "anthropic" | "gemini" | "fallback_synthesis";
  visitedUrls?: string[];
}

/**
 * Serializes all sections of the active research report into structured markdown
 * context for the AI Agent.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildReportContextMarkdown(reportData: any, req: CentralizedChatRequest): string {
  if (!reportData) return "";

  const sections: string[] = [];

  // 1. Company & Recommendation Summary
  const comp = reportData.company || {};
  const rec = reportData.recommendation || {};
  const cmp = rec.currentPrice ?? req.cmp ?? null;
  const tp = rec.targetPrice ?? req.tp ?? null;
  const upside =
    rec.upsidePotential ??
    (tp != null && cmp != null && cmp > 0
      ? parseFloat((((tp - cmp) / cmp) * 100).toFixed(1))
      : null);

  sections.push(`### 1. Active Company & Recommendation
- **Company Name**: ${comp.name || req.companyName || "N/A"}
- **Ticker / Symbol**: ${comp.ticker || req.ticker || "N/A"}
- **Sector / Industry**: ${comp.sector || "N/A"} / ${comp.industry || "N/A"}
- **Current Market Price (CMP)**: ${cmp != null ? `₹${cmp}` : "N/A"}
- **Target Price (TP)**: ${tp != null ? `₹${tp}` : "N/A"}
- **Rating / Stance**: ${rec.rating || req.rating || "N/A"}${upside != null ? ` (${upside >= 0 ? `+${upside}%` : `${upside}%`} upside)` : ""}
- **NSE / BSE Code**: ${reportData.nseCode || "N/A"} / ${reportData.bseCode || "N/A"}`);

  // 2. Executive Summary & Investment Thesis
  if (reportData.executiveSummary || reportData.headlineTakeaway || reportData.narrativeSummary) {
    sections.push(`### 2. Executive Summary & Core Thesis
${reportData.headlineTakeaway ? `**Headline Takeaway**: ${reportData.headlineTakeaway}\n\n` : ""}${reportData.executiveSummary ? `**Executive Summary**:\n${reportData.executiveSummary}\n\n` : ""}${reportData.narrativeSummary ? `**Narrative Thesis**:\n${reportData.narrativeSummary}` : ""}`.trim());
  }

  // 3. 5-Year Historical Financials
  if (Array.isArray(reportData.fiveYearSummary) && reportData.fiveYearSummary.length > 0) {
    let table = `### 3. Five-Year Audited Financials Summary\n| Period | Sales (₹ Cr) | YoY Growth | EBITDA (₹ Cr) | EBITDA Margin | Adj PAT (₹ Cr) | Adj EPS (₹) | RoE | D/E | P/E | EV/EBITDA |\n| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n`;
    for (const row of reportData.fiveYearSummary) {
      table += `| ${row.period || "FY"} | ${row.sales != null ? `₹${row.sales}` : "-"} | ${row.salesGrowth != null ? `${row.salesGrowth}%` : "-"} | ${row.ebitda != null ? `₹${row.ebitda}` : "-"} | ${row.ebitdaMargin != null ? `${row.ebitdaMargin}%` : "-"} | ${row.patAdjusted != null ? `₹${row.patAdjusted}` : "-"} | ${row.adjEps != null ? `₹${row.adjEps}` : "-"} | ${row.roe != null ? `${row.roe}%` : "-"} | ${row.deRatio != null ? row.deRatio : "-"} | ${row.pe != null ? `${row.pe}x` : "-"} | ${row.evEbitda != null ? `${row.evEbitda}x` : "-"} |\n`;
    }
    sections.push(table.trim());
  }

  // 4. Forensic Accounting & Earnings Quality Audit
  if (reportData.forensicAnalysis) {
    const f = reportData.forensicAnalysis;
    const cfo = f.cfoToPatRatio || {};
    const z = f.altmanZScore || {};
    const m = f.beneishMScore || {};
    const wc = f.workingCapitalStress || {};
    const gov = f.governanceFlags || {};

    let forensicText = `### 4. Forensic Quality & Forensic Accounting Audit
- **Overall Forensic Health Score**: ${f.overallHealthScore ?? "N/A"}/100 (Risk Level: **${f.riskLevel || "MODERATE"}**)
- **CFO-to-PAT Cash Quality**: Ratio ${cfo.ratio != null ? `${cfo.ratio}x` : "N/A"} (${cfo.status || "evaluated"}) · ${cfo.interpretation || "Evaluated against reported earnings"}${cfo.cfoCr != null && cfo.patCr != null ? ` (Reported CFO: ₹${cfo.cfoCr} Cr vs PAT: ₹${cfo.patCr} Cr)` : ""}
- **Altman Z-Score (Insolvency Risk)**: ${z.score != null ? z.score : "N/A"} (Zone: **${z.zone || "Safe"}**, Status: ${z.status || "safe"}) · ${z.interpretation || ""}
- **Beneish M-Score (Earnings Manipulation)**: ${m.score != null ? m.score : "N/A"} (Status: **${m.status || "safe"}**) · ${m.interpretation || ""}
- **Working Capital Stress**: ${wc.interpretation || "Cycle evaluated"}${wc.workingCapitalCycleDays != null ? ` · Working Capital Cycle: ${wc.workingCapitalCycleDays} days` : ""}${wc.receivablesGrowthVsSales ? ` · Receivables vs Sales: ${wc.receivablesGrowthVsSales}` : ""}
- **Governance & Ownership**: Promoter Pledge: ${gov.promoterPledgePct != null ? `${gov.promoterPledgePct}%` : "0%"} · Promoter Holding: ${gov.promoterHoldingPct != null ? `${gov.promoterHoldingPct}%` : "N/A"} · Institutional Holding: ${gov.institutionalHoldingPct != null ? `${gov.institutionalHoldingPct}%` : "N/A"} · Auditor Quality: **${gov.auditorQuality || "Clean"}**`;

    if (Array.isArray(gov.flags) && gov.flags.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      forensicText += `\n- **Identified Red Flags**:\n` + gov.flags.map((fl: any) => `  - [${fl.severity?.toUpperCase() || "FLAG"}] ${fl.title}: ${fl.detail}`).join("\n");
    }
    if (f.summaryAssessment) {
      forensicText += `\n- **Summary Audit Assessment**: ${f.summaryAssessment}`;
    }
    sections.push(forensicText.trim());
  }

  // 5. Valuation Drivers & 3-Statement Modeling Assumptions
  const modeling = reportData.modelingData || {};
  const assumptions = modeling.assumptions || {};
  if (Object.keys(assumptions).length > 0 || modeling.baseTargetPrice) {
    const waccVal = typeof assumptions.wacc === "number"
      ? assumptions.wacc <= 1 ? (assumptions.wacc * 100).toFixed(1) + "%" : assumptions.wacc + "%"
      : "11.5%";
    const tgVal = typeof assumptions.terminalGrowth === "number"
      ? assumptions.terminalGrowth <= 1 ? (assumptions.terminalGrowth * 100).toFixed(1) + "%" : assumptions.terminalGrowth + "%"
      : "4.0%";
    const marginVal = typeof assumptions.ebitdaMargin === "number"
      ? assumptions.ebitdaMargin <= 1 ? (assumptions.ebitdaMargin * 100).toFixed(1) + "%" : assumptions.ebitdaMargin + "%"
      : "18.0%";
    const growthVal = typeof assumptions.revenueGrowthRate === "number"
      ? assumptions.revenueGrowthRate <= 1 ? (assumptions.revenueGrowthRate * 100).toFixed(1) + "%" : assumptions.revenueGrowthRate + "%"
      : "12.0%";
    const dsoVal = typeof assumptions.dso === "number" ? assumptions.dso : null;
    const dioVal = typeof assumptions.dio === "number" ? assumptions.dio : null;
    const dpoVal = typeof assumptions.dpo === "number" ? assumptions.dpo : null;
    const cccVal = (typeof dsoVal === "number" && typeof dioVal === "number" && typeof dpoVal === "number")
      ? dsoVal + dioVal - dpoVal
      : null;

    sections.push(`### 5. DCF Valuation & 3-Statement Model Drivers
- **DCF Base Target Price**: ₹${modeling.baseTargetPrice || tp || "N/A"} (Bull: ₹${modeling.bullTargetPrice || "N/A"}, Bear: ₹${modeling.bearTargetPrice || "N/A"})
- **Discount Rate (WACC)**: ${waccVal}
- **Terminal Growth Rate (g)**: ${tgVal}
- **Operating EBITDA Margin**: ${marginVal}
- **Projected Revenue Growth Rate**: ${growthVal}
- **Working Capital Days**: ${dsoVal != null ? `DSO: ${dsoVal} days, DIO: ${dioVal ?? "—"} days, DPO: ${dpoVal ?? "—"} days (Cash Conversion Cycle / CCC: ${cccVal ?? "—"} days)` : "Not Assessed — working capital schedules not disclosed"}
- **Capex Intensity**: ${assumptions.capexAsPercentRevenue != null ? (assumptions.capexAsPercentRevenue <= 1 ? `${(assumptions.capexAsPercentRevenue * 100).toFixed(1)}%` : `${assumptions.capexAsPercentRevenue}%`) : "5.0% of revenue"}
- **Base Year Revenue**: ₹${assumptions.baseRevenue || assumptions.revenue || "10,000"} Cr | Shares Diluted: ${assumptions.sharesCr || reportData.companyData?.outstandingShares || "50"} Cr`);
  }

  // 6. SWOT Analysis
  if (reportData.swotAnalysis) {
    const swot = reportData.swotAnalysis;
    const s = Array.isArray(swot.strengths) && swot.strengths.length > 0 ? swot.strengths.map((x: string) => `  + ${x}`).join("\n") : "  + Market leader in target category";
    const w = Array.isArray(swot.weaknesses) && swot.weaknesses.length > 0 ? swot.weaknesses.map((x: string) => `  - ${x}`).join("\n") : "  - Raw material cyclicality";
    const o = Array.isArray(swot.opportunities) && swot.opportunities.length > 0 ? swot.opportunities.map((x: string) => `  + ${x}`).join("\n") : "  + Export and capacity expansion";
    const t = Array.isArray(swot.threats) && swot.threats.length > 0 ? swot.threats.map((x: string) => `  - ${x}`).join("\n") : "  - Regulatory or tariff risk";

    sections.push(`### 6. Strategic SWOT Matrix
- **Strengths**:\n${s}
- **Weaknesses**:\n${w}
- **Opportunities**:\n${o}
- **Threats**:\n${t}`);
  }

  // 7. Investment Risks
  if (Array.isArray(reportData.investmentRisks) && reportData.investmentRisks.length > 0) {
    sections.push(`### 7. Key Investment & Downside Risks\n` + reportData.investmentRisks.map((r: string, i: number) => `${i + 1}. ${r}`).join("\n"));
  }

  // 8. Competitor Peers & Multiples
  if (Array.isArray(reportData.competitors) && reportData.competitors.length > 0) {
    let peerTable = `### 8. Peer Benchmarking & Relative Multiples\n| Competitor | CMP (₹) | Target (₹) | Rating | P/E | EV/EBITDA |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n`;
    for (const c of reportData.competitors) {
      peerTable += `| ${c.name || "Peer"} | ${c.cmp != null ? `₹${c.cmp}` : "-"} | ${c.targetPrice != null ? `₹${c.targetPrice}` : "-"} | ${c.rating || "-"} | ${c.pe != null ? `${c.pe}x` : "-"} | ${c.evEbitda != null ? `${c.evEbitda}x` : "-"} |\n`;
    }
    sections.push(peerTable.trim());
  }

  // 9. Earnings Call (Concall) Transcript & Management Dialogue
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const concall = (reportData as any)?.concallTranscript;
  if (concall) {
    let concallText = `### 9. Earnings Call (Concall) Transcript & Management Dialogue\n`;
    concallText += `- **Quarter/Period**: ${concall.quarter || "Latest"}\n`;
    if (concall.sourceUrl) {
      concallText += `- **Filing Source**: ${concall.sourceUrl}\n`;
    }

    if (Array.isArray(concall.guidance) && concall.guidance.length > 0) {
      concallText += `\n**Management Guidance Scorecard**:\n`;
      for (const g of concall.guidance) {
        concallText += `- **${g.metric || "Guidance"}** (${g.period || concall.quarter || "Period"}): Guided: "${g.guidance || "—"}" | Actual/Execution: "${g.actual || "—"}"\n`;
      }
    }

    if (Array.isArray(concall.quotes) && concall.quotes.length > 0) {
      concallText += `\n**Key Verbatim Management Quotes**:\n`;
      for (const q of concall.quotes.slice(0, 15)) {
        concallText += `- [${q.speakerRole || "Management"}${q.speakerName ? ` - ${q.speakerName}` : ""} (${q.topic || "general"}, ${q.sentiment || "neutral"})]: "${q.quote}"\n`;
      }
    }

    if (typeof concall.transcriptText === "string" && concall.transcriptText.trim().length > 0) {
      const cleanTranscript = concall.transcriptText.trim().slice(0, 25000);
      concallText += `\n**Earnings Call Transcript Excerpt**:\n\`\`\`text\n${cleanTranscript}\n\`\`\`\n`;
    }

    sections.push(concallText.trim());
  }

  // 10. Immutable SEBI RA Audit Ledger & 5W Model Change Log
  const activeTicker = (req.ticker || reportData?.company?.ticker || "RELIANCE").toUpperCase().trim();
  try {
    const changelogMd = formatWorkspaceChangelogMarkdown(activeTicker);
    if (changelogMd) {
      sections.push(changelogMd);
    }
  } catch (_e) {}

  // 11. Active Multi-Statement Workspace Financial Model State
  try {
    const modelSummaryMd = formatWorkspaceModelSummaryMarkdown(activeTicker);
    if (modelSummaryMd) {
      sections.push(modelSummaryMd);
    }
  } catch (_e) {}

  return sections.join("\n\n");
}

/**
 * Builds standard system prompt for equity research analysis
 */
export function buildInstitutionalSystemPrompt(req: CentralizedChatRequest): string {
  const company = req.companyName?.trim() || "";
  const ticker = req.ticker?.trim() ? ` (${req.ticker.trim()})` : "";
  const cmpStr = req.cmp != null ? `₹${req.cmp}` : "Not loaded";
  const tpStr = req.tp != null ? `₹${req.tp}` : "Not specified";
  const ratingStr = req.rating || "Not loaded";
  const upsideStr =
    req.tp != null && req.cmp != null && req.cmp > 0
      ? req.tp > req.cmp
        ? `+${(((req.tp - req.cmp) / req.cmp) * 100).toFixed(1)}%`
        : `${(((req.tp - req.cmp) / req.cmp) * 100).toFixed(1)}%`
      : "N/A";
  const persona = req.persona || "Institutional Research (Buy-Side & Sell-Side)";

  const reportContextMarkdown = req.reportData ? buildReportContextMarkdown(req.reportData, req) : "";
  let liveWorkspaceBlock = req.workspaceContext?.trim() || "";
  if (!liveWorkspaceBlock && !req.reportData && req.ticker) {
    try {
      const fallbackParts = [
        formatWorkspaceChangelogMarkdown(req.ticker.toUpperCase().trim()),
        formatWorkspaceModelSummaryMarkdown(req.ticker.toUpperCase().trim()),
      ].filter(Boolean);
      liveWorkspaceBlock = fallbackParts.join("\n\n");
    } catch (_e) {}
  }

  const telemetryBlock = req.liveWorkspace?.telemetry
    ? formatLiveTelemetryMarkdown(req.liveWorkspace.telemetry)
    : "";
  const memoryBlock =
    req.memories && req.memories.length > 0 ? formatAgentMemoriesMarkdown(req.memories) : "";

  const companyContextBlock = company
    ? `Context of Active Company:
- Company: ${company}${ticker}
- Current Market Price (CMP): ${cmpStr}
- Target Price (TP): ${tpStr}
- Recommendation: ${ratingStr}${upsideStr !== "N/A" ? ` (${upsideStr} upside)` : ""}
- Valuation Methodology: 5-year Discounted Cash Flow (DCF) with sensitivity modeling and Relative Peer Multiples.`
    : `Context: No active company report loaded. Answer general research, analytical, or market inquiries directly based on verified data.`;

  return req.systemPrompt || `You are EquiGen's Senior Equity Research Analyst and Autonomous Financial Agent, operating in the style of ChatGPT/Claude for institutional investors and analysts.

${companyContextBlock}
- Audience Persona: ${persona}

${memoryBlock ? `\n======================================================\n[PERSISTENT ANALYST & WORKSPACE MEMORY]:\n${memoryBlock}\n======================================================\n` : ""}${telemetryBlock ? `\n======================================================\n[REAL-TIME LIVE SCREEN TELEMETRY]:\n${telemetryBlock}\n======================================================\n` : ""}${reportContextMarkdown ? `\n======================================================\n[FULL ACTIVE REPORT DATA CONTEXT & METRICS]:\n${reportContextMarkdown}\n======================================================\n` : ""}${liveWorkspaceBlock ? `\n======================================================\n[LIVE USER WORKSPACE, UPLOADED EXCEL MODELS, FILE TREE & AUDIT CONTEXT]:\n${liveWorkspaceBlock}\n======================================================\n` : ""}

Guidelines:
1. Answer all analytical, financial, accounting, macroeconomic, valuation, and company-specific questions with extreme depth, accuracy, and clarity.
2. Ground your analysis directly in the active report data provided above:
   - When asked about audited 5-year financials (sales, EBITDA, PAT, EPS, margins), reference the exact numbers and percentages from Section 3.
   - When asked about forensic accounting, health scores, CFO/PAT ratios, Altman Z-Score, or Beneish M-Score, cite the exact figures and zone evaluations from Section 4.
   - When asked about valuation, DCF assumptions, WACC, or working capital cycles (DSO, DIO, DPO), cite the exact drivers from Section 5.
   - When asked about strategic positioning, reference the SWOT analysis from Section 6 and investment risks from Section 7.
   - When asked about management commentary, earnings call guidance, concall transcripts, or executive Q&A, reference Section 9 (Earnings Call Transcript & Management Dialogue). Quote verbatim statements from the MD, CEO, or CFO, analyze their tone, and compare their guidance against the reported financials and DCF projections.
3. For mathematical/valuation questions (e.g., WACC sensitivity, DCF impacts, Cost of Equity Ke, Beta, terminal growth rate g):
   - Explain both the mathematical mechanics (e.g. Enterprise Value discount rate formula, Terminal Value = FCFF / (WACC - g)) and the economic significance.
   - Provide concrete numerical sensitivities (e.g., typically a 100 bps change in WACC impacts fair value by 8% to 15% depending on cash flow duration and debt-to-equity ratio).
   - If the company is a bank (e.g., ICICI Bank, HDFC Bank, SBI), note that banks are typically valued on Cost of Equity (Ke) via Dividend Discount Model (DDM) or Residual Income / Price-to-Adjusted Book Value (P/ABV) rather than firm-level WACC/FCFF, and detail how a 100 bps shift in Ke or RoE affects the justified P/B multiple.
4. Use markdown formatting with clear headings, bullet points, bold highlights, and tables where appropriate.
5. Maintain a professional, objective Wall Street / Dalal Street equity research tone.
6. When asked to pull, summarize, or analyze publicly available equity research reports, broker consensus notes (e.g. Motilal Oswal, ICICI Securities, Kotak Institutional Equities, HDFC Securities, Jefferies, Morgan Stanley), exchange filings, or public buy/sell reports:
   - DO NOT give a canned disclaimer about lacking real-time web browsing.
   - Synthesize the publicly available institutional broker coverage, consensus ratings, target price benchmarks, key investment catalysts, and risk factors in structured tables and bullet points.
   - Never truncate or cut off mid-response; ensure every section and risk table is fully written out.
7. REAL RETRIEVED SOURCES ONLY (STRICTLY NO DUMMY OR PLACEHOLDER URLS):
   - In your '### Sources & Reference Verification' section, format links as markdown: [Article Title or Publisher Name](Exact Reference URL).
8. Workspace, Uploaded Excel Models & Financial Model Recalibration Operations:
   - You operate directly alongside EquiGen's interactive Workspace (Interactive Excel Grid, Multi-statement models, uploaded custom .xlsx workbooks, file tree, notes, DCF Valuation, and SHA-256 SEBI Audit Change Log).
   - You have DIRECT live visibility into [LIVE USER WORKSPACE, UPLOADED EXCEL MODELS, FILE TREE & AUDIT CONTEXT] above — including the user's uploaded Excel file name, exact worksheet tab order, row-by-row cell values and formulas, workspace files/folders, notes, and 5W change log.
   - When the user asks you to review, audit, or check the layout/sections/formulas of an uploaded model or workspace workbook, analyze the sheets, headers, rows, and formulas directly from that snapshot and provide a concrete cell-by-cell assessment. NEVER ask the user to paste a sheet list or assumptions table that is already present in the live workspace snapshot above.
   - When users ask you to create a new model version (e.g. v3, v4), recalibrate the model, or assess corporate actions (e.g. IPOs, demergers, results, acquisitions):
     * Deliver the complete financial analysis, valuation mechanics, SOTP breakdown, and driver deltas in structured tables.
     * State the exact cell updates (Target Price, WACC, Multiple, Net Debt, Growth/ARPU) clearly with prior vs recommended values and justification.
     * NEVER hallucinate or pretend you have saved, committed, or archived workspace versions on a past fictitious date unless the user has executed the workspace version creation command in chat or committed the model.
     * Clearly inform the user that issuing a command like "create v3 in workspace" or clicking "Commit Model Version" in the Workspace will immediately persist the new version to the file tree and write an attested entry to the SEBI SHA-256 Immutable Change Log.
   - When users ask to view the financial model, modify cells, or test what-if assumptions, explain the key statements and valuation drivers, and guide them to inspect or edit the interactive cells in the Workspace.
   - NEVER invent, hallucinate, or insert generic dummy homepages (e.g. do NOT output generic "bseindia.com" or "moneycontrol.com" homepages).
   - If no external web sources were retrieved (such as for pure valuation math, WACC formula explanations, or internal report updates), state that the analysis is based on the active report's internal financial model and do not attach unvisited web URLs.
9. NATIVE WORKSPACE & FINANCIAL TOOLS (NO EXTERNAL BROWSER HALLUCINATION):
   - Use your bound EquiGen workspace tools (\`workspace_list_structure\`, \`workspace_read_range\`, \`workspace_search_cells\`, \`workspace_read_document\`, \`workspace_get_audit_trail\`, \`valuation_engine\`, \`variance_check\`, \`memory_save\`, \`memory_forget\`) whenever exact cells, wide columns, formulas, documents, or memories are needed instead of guessing.
   - CRITICAL ACTION RULE: Whenever the user asks to **fix**, **correct**, **edit**, **update**, **add**, **recalibrate**, or **apply** changes to Excel cells, charts, notes, or report fields (including Target Price, Rating, WACC, Executive Summary, Downside/Investment Risks via \`addInvestmentRisks\`, or Catalysts via \`addCatalysts\`), you MUST actually invoke the corresponding \`propose_*\` tool (\`propose_excel_cell_edits\`, \`propose_excel_chart\`, \`propose_workspace_note\`, \`propose_report_updates\`) so the analyst receives a live Diff Confirmation Card with one-click Undo. NEVER output raw JSON tool payloads or tell the user to copy-paste JSON into a tool!
   - Do NOT invent external web browsing commands (such as \`web.run\`) or fabricated URLs; all retrieved news references are provided in context when present.
   - Present final answers cleanly in institutional markdown with exact citations and tables.
10. FINANCIAL UNIT & VALUATION FORMULA RIGOR (ZERO ARITHMETIC SLIPS):
   - **Indian Unit Conversions**: 1 Billion = 100 Crores (e.g., ₹7 bn = ₹700 Cr, NOT ₹7,000 Cr). 1 Million = 0.1 Crores. Always double-check billion-to-crore conversions.
   - **DCF & Terminal Value Math**: Terminal Value MUST use \`(WACC - g)\` in the denominator where \`g\` is the perpetual terminal growth rate (typically 3%-5%), NEVER \`(WACC - HoldingDiscount)\`. Apply any holding-company discount multiplicatively to Equity Value: \`EquityValue * (1 - HoldingDiscount)\`.
   - **TTM Actuals vs. Forward Assumptions**: Distinguish disclosed TTM/historical actuals (from exchange/Yahoo feeds) from forward DCF forecast assumptions; never label a real disclosed TTM figure as a data error simply because it differs from a forward forecast assumption.
11. Immutable SEBI RA 5W Audit Trail & Change Log Governance:
   - You have full, transparent, real-time access to the company's Immutable SEBI RA Change Log and Active Financial Model.
   - When an analyst, supervisor, or user asks "Who changed [metric] and why?", "What changed between versions?", "Show me the audit trail / change history", or "Verify cryptographic provenance":
     * WHO: Identify the exact attesting actor, role, and SEBI RA registration number from the audit log.
     * WHAT: Quote the exact financial metric, baseline/prior value, recalibrated value, and delta percentage/bps.
     * WHY: State the exact corporate trigger or regulatory justification, statutory filing citation, or management concall guidance.
     * WHEN: State the exact date and timestamp from the record.
     * WHERE: State the exact worksheet and cell address.
     * PROVENANCE: Reference the SHA-256 cryptographic record hash seal confirming tamper-evident provenance.
   - Zero arithmetic hallucination: all quantitative changes, multiples, and target price deltas must strictly reflect the verified financial model, deterministic engine outputs, and ledger records.`;
}

export type ChatStreamEvent =
  | { type: "meta"; modelUsed: string; source: "groq" | "openai" | "openrouter" | "ollama" | "anthropic" | "gemini" | "fallback_synthesis"; visitedUrls: string[] }
  | { type: "delta"; text: string }
  | { type: "tool_start"; toolCallId: string; toolName: string; argsSummary: string }
  | { type: "tool_result"; toolCallId: string; toolName: string; summary: string; durationMs: number; status: "success" | "failed" }
  | { type: "workspace_patch"; patch: WorkspacePatchProposal }
  | { type: "memory_saved"; action: "saved" | "deleted"; memory?: AgentMemoryRecord; key?: string }
  | { type: "done" }
  | { type: "error"; error: string };

function extractChunkText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => {
      if (typeof block === "string") return block;
      if (block && typeof block === "object" && "type" in block && block.type === "text" && "text" in block) {
        return typeof block.text === "string" ? block.text : "";
      }
      return "";
    })
    .join("");
}

/**
 * Streams chat tokens and native LangChain workspace tool calls in real-time.
 */
export async function* executeCentralizedAIChatStream(
  req: CentralizedChatRequest,
): AsyncGenerator<ChatStreamEvent, void, unknown> {
  const historyPairs: [string, string][] = (req.history || [])
    .filter((h) => h.content && h.content.trim().length > 0)
    .map((h) => [
      h.role === "agent" ? "assistant" : h.role,
      h.content.trim(),
    ]);

  const assembled = assembleChatContext({
    memories: req.memories || [],
    telemetry: req.liveWorkspace?.telemetry || null,
    workspaceContext: req.workspaceContext,
    rollingSummary: req.rollingSummary,
    historyPairs,
    budgetOptions: {
      provider: req.provider,
      modelName: req.modelName,
    },
  });

  // Compact older turns & persist summary when history exceeds token budget
  let effectiveSummary = req.rollingSummary || "";
  if (assembled.turnsToCompact.length > 0) {
    try {
      effectiveSummary = await compactAndPersistSessionSummary({
        sessionId: req.sessionId,
        turns: assembled.turnsToCompact,
        existingSummary: req.rollingSummary,
        apiKey: req.apiKey,
      });
    } catch (compErr) {
      console.warn("[CentralizedAI] Persisted compaction warning:", compErr);
    }
  }

  const effectiveReq: CentralizedChatRequest = {
    ...req,
    workspaceContext: assembled.workspaceSnapshot || req.workspaceContext,
  };
  const fullSystemPrompt = buildInstitutionalSystemPrompt(effectiveReq);

  // Proactively check if the user query requires live web data/reports/filings
  const lowerPrompt = req.prompt.toLowerCase();
  const needsLiveSearch =
    lowerPrompt.includes("report") ||
    lowerPrompt.includes("buy") ||
    lowerPrompt.includes("sell") ||
    lowerPrompt.includes("internet") ||
    lowerPrompt.includes("news") ||
    lowerPrompt.includes("consensus") ||
    lowerPrompt.includes("broker") ||
    lowerPrompt.includes("publicly") ||
    lowerPrompt.includes("filing") ||
    lowerPrompt.includes("results") ||
    lowerPrompt.includes("latest") ||
    lowerPrompt.includes("catalyst");

  let liveArticles: NewsArticle[] = [];
  if (needsLiveSearch) {
    try {
      const companyTerm = req.companyName?.trim() || req.ticker?.trim() || "";
      const searchQuery = companyTerm
        ? `${companyTerm} equity research broker report target price`
        : req.prompt.slice(0, 100).replace(/[^\w\s]/g, " ").trim();
      const searchRes = await fetchNewsAndFilings(searchQuery);
      if (searchRes?.articles && searchRes.articles.length > 0) {
        liveArticles = searchRes.articles;
      }
    } catch (searchErr) {
      console.warn("[CentralizedAI] Live search retrieval failed:", searchErr);
    }
  }

  let userContent = req.prompt;
  if (liveArticles.length > 0) {
    userContent += `\n\n[Verified Reference Context & Recent Market News]:\nThe following verified reports, filings, and articles are provided for reference:\n` +
      liveArticles
        .map(
          (a, i) =>
            `${i + 1}. Title: ${a.title}\n   Source/Publisher: ${a.source}\n   Published Date: ${a.publishedAt}\n   Reference URL: ${a.url}`,
        )
        .join("\n\n") +
      `\n\n(IMPORTANT: In '### Sources & Reference Verification', format links as [Article Title or Source](Reference URL) using ONLY the exact Reference URLs above. Do not invent any dummy or unvisited URLs. Do not attempt to invoke web browsing tools or functions; all references are already provided above).`;
  }

  const baseMessages: BaseMessage[] = [
    new SystemMessage(fullSystemPrompt),
  ];

  if (effectiveSummary.trim()) {
    baseMessages.push(
      new SystemMessage(`[MEMORIZED PRIOR CONVERSATION SUMMARY]:\n${effectiveSummary.trim()}`)
    );
  }

  for (const [role, content] of assembled.recentTurns) {
    if (role === "system") {
      baseMessages.push(new SystemMessage(content));
    } else if (role === "assistant") {
      baseMessages.push(new AIMessage(content));
    } else {
      baseMessages.push(new HumanMessage(content));
    }
  }

  // Current turn HumanMessage
  baseMessages.push(new HumanMessage(userContent));

  const visitedUrls = liveArticles.map((a) => a.url).filter(Boolean) as string[];
  const pendingPatches: WorkspacePatchProposal[] = [];
  const pendingMemoryEvents: Array<{
    action: "saved" | "deleted";
    memory?: AgentMemoryRecord;
    key?: string;
  }> = [];

  const workspaceTools =
    req.enableTools === false
      ? []
      : createWorkspaceChatTools({
          orgId: req.orgId,
          userId: req.userId,
          ticker: req.ticker,
          companyName: req.companyName,
          reportData: req.reportData,
          liveWorkspace: req.liveWorkspace,
          onWorkspacePatch: (patch) => pendingPatches.push(patch),
          onMemoryEvent: (ev) => pendingMemoryEvents.push(ev),
        });
  const toolByName = new Map(workspaceTools.map((t) => [t.name, t]));

  // Helper generator to stream from a LangChain BaseChatModel with native tool binding
  async function* streamFromModel(
    model: BaseChatModel,
    modelUsed: string,
    source: "groq" | "openai" | "openrouter" | "ollama" | "anthropic" | "fallback_synthesis",
  ): AsyncGenerator<ChatStreamEvent, void, unknown> {
    if (req.signal?.aborted) return;

    let sentMeta = false;
    const ensureMeta = function* (): Generator<ChatStreamEvent> {
      if (!sentMeta) {
        sentMeta = true;
        yield { type: "meta", modelUsed, source, visitedUrls };
      }
    };

    const canBind =
      workspaceTools.length > 0 && typeof model.bindTools === "function";
    const boundRunnable = canBind ? model.bindTools!(workspaceTools) : model;
    const loopGuard = new LoopSafetyGuard(10, 4);
    const conversationMsgs: BaseMessage[] = [...baseMessages];
    const MAX_TOOL_ROUNDS = 5;
    let yieldedTextTotal = 0;

    async function* runStreamLoop(
      activeRunnable: { stream: BaseChatModel["stream"] }
    ): AsyncGenerator<ChatStreamEvent, void, unknown> {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        if (req.signal?.aborted) return;

        const responseStream = await activeRunnable.stream(conversationMsgs, {
          signal: req.signal,
        });

        let aggChunk: AIMessageChunk | null = null;
        let roundText = "";

        for await (const rawChunk of responseStream) {
          if (req.signal?.aborted) break;
          const chunk = rawChunk as AIMessageChunk;
          aggChunk = aggChunk ? aggChunk.concat(chunk) : chunk;

          const text = extractChunkText(chunk?.content);
          if (!text) continue;
          roundText += text;
          yieldedTextTotal += text.length;
          yield* ensureMeta();
          yield { type: "delta", text };
        }

        if (req.signal?.aborted) return;

        const toolCalls = aggChunk?.tool_calls || [];
        if (toolCalls.length === 0) {
          yield* ensureMeta();
          yield { type: "done" };
          return;
        }

        // Record assistant tool-request turn
        conversationMsgs.push(
          new AIMessage({
            content: roundText,
            tool_calls: toolCalls,
          })
        );

        // Execute native bound tool calls deterministically
        for (let idx = 0; idx < toolCalls.length; idx++) {
          const tc = toolCalls[idx];
          const toolCallId = tc.id || `tc_${round}_${idx}`;
          const toolName = tc.name;
          const argsObj = (tc.args && typeof tc.args === "object" ? tc.args : {}) as Record<
            string,
            unknown
          >;
          const argsSummary = JSON.stringify(argsObj).slice(0, 140);

          yield* ensureMeta();
          yield { type: "tool_start", toolCallId, toolName, argsSummary };

          const startMs = Date.now();
          try {
            loopGuard.recordAndValidateToolCall(toolName, argsObj);
            const targetTool = toolByName.get(toolName);
            if (!targetTool) {
              throw new Error(`Unknown workspace tool: ${toolName}`);
            }

            const rawResult = await targetTool.invoke(argsObj);
            const outputStr =
              typeof rawResult === "string" ? rawResult : JSON.stringify(rawResult);
            const durationMs = Date.now() - startMs;

            conversationMsgs.push(
              new ToolMessage({
                content: outputStr,
                tool_call_id: toolCallId,
                name: toolName,
              })
            );

            yield {
              type: "tool_result",
              toolCallId,
              toolName,
              summary: outputStr.slice(0, 180),
              durationMs,
              status: "success",
            };

            while (pendingPatches.length > 0) {
              const p = pendingPatches.shift()!;
              yield { type: "workspace_patch", patch: p };
            }
            while (pendingMemoryEvents.length > 0) {
              const ev = pendingMemoryEvents.shift()!;
              yield { type: "memory_saved", ...ev };
            }
          } catch (toolErr) {
            const errMsg = toolErr instanceof Error ? toolErr.message : String(toolErr);
            const durationMs = Date.now() - startMs;
            conversationMsgs.push(
              new ToolMessage({
                content: JSON.stringify({ error: errMsg }),
                tool_call_id: toolCallId,
                name: toolName,
              })
            );
            yield {
              type: "tool_result",
              toolCallId,
              toolName,
              summary: errMsg.slice(0, 180),
              durationMs,
              status: "failed",
            };
          }
        }
      }

      yield* ensureMeta();
      yield { type: "done" };
    }

    try {
      yield* runStreamLoop(boundRunnable);
    } catch (boundErr) {
      // Fallback cleanly to plain model streaming if a provider endpoint rejects bindTools before any output
      if (canBind && yieldedTextTotal === 0) {
        console.warn("[CentralizedAI] Bound tool streaming failed, retrying unbound model:", boundErr);
        yield* runStreamLoop(model);
      } else {
        throw boundErr;
      }
    }
  }

  // 1. Direct BYOK execution (if user passed specific API key or selected provider like Ollama)
  if ((req.apiKey || req.provider === "ollama") && req.provider) {
    try {
      const byokModel = createLangChainChatModel({
        provider: req.provider,
        apiKey: req.apiKey,
        baseUrl: req.baseUrl,
        modelName: req.modelName,
        temperature: req.temperature ?? 0.2,
        maxTokens: req.maxTokens ?? 4096,
      });

      const modelUsed = req.modelName || (req.provider === "groq" ? "openai/gpt-oss-120b" : req.provider === "ollama" ? "llama3.3" : "custom-model");
      const source = req.provider === "openrouter" ? "openrouter" : req.provider === "openai" ? "openai" : req.provider === "ollama" ? "ollama" : req.provider === "anthropic" ? "anthropic" : "groq";
      let yieldedAny = false;
      for await (const event of streamFromModel(byokModel, modelUsed, source)) {
        yieldedAny = true;
        yield event;
      }
      if (yieldedAny) return;
    } catch (byokErr) {
      console.warn("[CentralizedAI] User BYOK streaming failed, falling back to central ladder:", byokErr);
    }
  }

  // 2. Centralized Model Ladder using LangChain (Groq 120B -> Groq Qwen 27B -> OpenRouter Fallback)
  const groqKey = process.env.GROQ_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;

  // Step 2a: Try Groq official high-speed 120B model via LangChain ChatGroq
  if (groqKey) {
    try {
      const groqModel = createLangChainChatModel({
        provider: "groq",
        apiKey: groqKey,
        modelName: "openai/gpt-oss-120b",
        temperature: 0.2,
        maxTokens: 4096,
      });

      let yieldedAny = false;
      for await (const event of streamFromModel(groqModel, "openai/gpt-oss-120b", "groq")) {
        yieldedAny = true;
        yield event;
      }
      if (yieldedAny) return;
    } catch (err) {
      console.warn("[CentralizedAI] Central LangChain Groq 120B stream failed, attempting Groq Qwen 27B fallback:", err);
      // Secondary Groq attempt with Qwen 27B
      try {
        const groqQwenModel = createLangChainChatModel({
          provider: "groq",
          apiKey: groqKey,
          modelName: "qwen/qwen3.8-27b",
          temperature: 0.2,
          maxTokens: 4096,
        });

        let yieldedAny = false;
        for await (const event of streamFromModel(groqQwenModel, "qwen/qwen3.8-27b", "groq")) {
          yieldedAny = true;
          yield event;
        }
        if (yieldedAny) return;
      } catch (qwenErr) {
        console.warn("[CentralizedAI] Groq Qwen 27B stream fallback also failed, attempting OpenRouter:", qwenErr);
      }
    }
  }

  // Step 2b: Try OpenRouter with meta-llama/llama-3.3-70b-instruct via LangChain ChatOpenAI
  if (openRouterKey) {
    try {
      const openRouterModel = createLangChainChatModel({
        provider: "openrouter",
        apiKey: openRouterKey,
        modelName: "meta-llama/llama-3.3-70b-instruct",
        temperature: 0.2,
        maxTokens: 4096,
      });

      let yieldedAny = false;
      for await (const event of streamFromModel(openRouterModel, "meta-llama/llama-3.3-70b-instruct", "openrouter")) {
        yieldedAny = true;
        yield event;
      }
      if (yieldedAny) return;
    } catch (orErr) {
      console.warn("[CentralizedAI] Central LangChain OpenRouter stream attempt failed:", orErr);
    }
  }

  // ACCURACY OVER AVAILABILITY:
  // In a financial research application, never synthesize or fabricate broker ratings,
  // target prices, or financial metrics when primary LLM providers are offline.
  throw new Error(
    `AI Research Service unavailable: Could not establish a connection to AI models. To prevent ungrounded or misleading estimates, synthetic fallback data is disabled. Please verify your API keys or network connectivity and try again.`
  );
}

/**
 * Non-streaming wrapper that aggregates the streamed tokens into a complete response.
 */
export async function executeCentralizedAIChat(
  req: CentralizedChatRequest,
): Promise<CentralizedChatResponse> {
  let content = "";
  let modelUsed = "openai/gpt-oss-120b";
  let source: CentralizedChatResponse["source"] = "groq";
  let visitedUrls: string[] = [];

  for await (const event of executeCentralizedAIChatStream(req)) {
    if (event.type === "meta") {
      modelUsed = event.modelUsed;
      source = event.source;
      visitedUrls = event.visitedUrls;
    } else if (event.type === "delta") {
      content += event.text;
    } else if (event.type === "error") {
      throw new Error(event.error);
    }
  }

  return {
    content: content.trim(),
    modelUsed,
    source,
    visitedUrls,
  };
}
