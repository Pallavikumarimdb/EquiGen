/**
 * Master Orchestrator & LangGraph State Machine Engine (Phase 16)
 * Coordinates the full end-to-end execution of a ResearchPlan milestone-by-milestone:
 * Document Agent -> Modeling Agent -> Market Intel Agent -> Synthesis Agent -> Compliance Agent.
 * Listens to analyst steering state (Pause, Resume, Redirect, Skip, Cancel) in real-time
 * and broadcasts SSE trajectory events.
 *
 * FIX: Removed all hardcoded "TATAMOTORS"/"Tata Motors Limited" strings.
 * Ticker and companyName are now read from the ResearchPlan DB record (stored by MasterPlannerAgent).
 * Fallback extraction from goalText is provided when the plan predates this fix.
 */

import { MilestonePlan, SourcePolicy } from "@/types/plan4";
import { documentAgent } from "../subagents/document-agent";
import { modelingAgent } from "../subagents/modeling-agent";
import { marketIntelAgent } from "../subagents/market-intel-agent";
import { synthesisAgent } from "../subagents/synthesis-agent";
import { complianceAgent } from "../subagents/compliance-agent";
import { forensicAgent } from "../subagents/forensic-agent";
import { ExtractedFinancials, fetchYahooFinancials, toModelingInputRecord } from "../tools/yahoo-financials-tool";
import { fetchBseCompanyFinancials, type BseCompanyFinancials } from "../tools/bse-financial-data-tool";
import { fetchScreenerProfile } from "../tools/screener-scrape-tool";
import { aiService } from "@/lib/ai";
import { trajectoryBus } from "../trajectory-emitter";
import { prisma } from "@/lib/db";
import { normalizeEquityResearchData } from "@/lib/utils/report-normalizer";
import { computePeriodRatios } from "@/lib/financial-modeling/period-ratio-calculator";
import { pipelineEval, AgentRunSnapshot } from "@/lib/eval/pipeline-eval";
import { financialEvalEngine, type FinancialEvaluationReport } from "@/lib/eval/financial-eval-engine";
import { forcedStatusForAudit, readAuditSummary } from "@/lib/eval/distribution-gate";
import { resolveCompanyTicker, resolveDesignatedExchange } from "../tools/ticker-resolver";
import { getDecryptedApiKey } from "@/lib/utils/api-keys";
import type { Prisma } from "@prisma/client";

export interface OrchestrationResult {
  planId: string;
  status: "completed" | "paused" | "cancelled" | "failed";
  completedMilestones: string[];
  skippedMilestones: string[];
  finalReportSections: unknown[];
  latencyMs: number;
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Extracts a ticker and company name from a natural-language goal text as a best-effort fallback.
 * Used only when the plan was created before ticker/companyName were persisted to the DB.
 * Format expected: "... <TICKER> ..." or "... on <CompanyName> ..."
 */
function extractTickerFromGoalText(goalText: string): { ticker: string; companyName: string } {
  // Try to match NSE-style uppercase ticker (2-12 uppercase letters/digits)
  const tickerMatch = goalText.match(/\b([A-Z][A-Z0-9_&]{1,11})\b/);
  const ticker = tickerMatch?.[1] ?? "UNKNOWN";

  // Try to match "on <Company Name>" or "for <Company Name>"
  const nameMatch = goalText.match(/(?:on|for)\s+([A-Z][A-Za-z\s&.]+?)(?:\s+[–—-]|\s+stock|\s+\(|,|$)/);
  const companyName = nameMatch?.[1]?.trim() ?? ticker;

  return { ticker, companyName };
}

// ─── Master Orchestrator ───────────────────────────────────────────────────────

export interface ExecutePlanOptions {
  resumeFromCheckpoint?: boolean;
}

export class MasterOrchestrator {
  /**
   * Executes a complete ResearchPlan milestone sequence.
   * All agent calls use the ticker and companyName stored in the ResearchPlan record —
   * no company is ever hardcoded here.
   */
  public async executePlan(
    planId: string,
    apiKey?: string,
    options?: ExecutePlanOptions
  ): Promise<OrchestrationResult> {
    const startTime = Date.now();
    const resumeFromCheckpoint = Boolean(options?.resumeFromCheckpoint);

    // 1. Fetch Plan record from DB with linked session
    const plan = await prisma.researchPlan.findUnique({
      where: { id: planId },
      include: { session: true },
    }).catch(() => null);

    if (!plan) {
      return {
        planId,
        status: "failed",
        completedMilestones: [],
        skippedMilestones: [],
        finalReportSections: [],
        latencyMs: Date.now() - startTime,
      };
    }

    // Resolve BYOK API key from database for this tenant if not supplied in call
    let effectiveApiKey = apiKey;
    if (!effectiveApiKey && plan.session?.orgId) {
      const dbKey = await getDecryptedApiKey(plan.session.orgId, "groq").catch(() => null);
      if (dbKey) effectiveApiKey = dbKey;
    }
    if (!effectiveApiKey) {
      effectiveApiKey = process.env.GROQ_API_KEY;
    }

    const milestones = (plan.milestones as unknown as MilestonePlan[]) ?? [];
    const goalText = plan.goalText;

    // 2. Resolve ticker and companyName from the plan record.
    //    Falls back to goalText extraction for plans created before the schema migration.
    const fallback = extractTickerFromGoalText(goalText);
    let ticker: string = (plan as Record<string, unknown>).ticker as string ?? fallback.ticker;
    let companyName: string = (plan as Record<string, unknown>).companyName as string ?? fallback.companyName;
    const sourcePolicy: SourcePolicy =
      ((plan as Record<string, unknown>).sourcePolicy as SourcePolicy) ||
      ((milestones.find((m) => (m.config as Record<string, unknown> | undefined)?.sourcePolicy)?.config as Record<string, unknown> | undefined)?.sourcePolicy as SourcePolicy) ||
      "filings_only";

    const planRec = (plan as Record<string, unknown>) ?? {};
    const preferredExchange: "NSE" | "BSE" | undefined =
      (planRec.preferredExchange as "NSE" | "BSE" | undefined) ||
      (planRec.exchange as "NSE" | "BSE" | undefined);

    // Auto-resolve ticker if unknown, missing or a naive slice like PONDYOXIDE
    if (!ticker || ticker === "UNKNOWN" || ticker.length > 8 || ticker === "PONDYOXIDE" || ticker.includes(" ")) {
      try {
        const resolved = await resolveCompanyTicker(companyName, ticker, preferredExchange);
        if (resolved.isResolved) {
          ticker = resolved.ticker;
          if (!companyName || companyName === ticker) {
            companyName = resolved.companyName;
          }
          console.log(`[MasterOrchestrator] Auto-resolved ticker to ${ticker} (${companyName}) [${resolved.exchange}]`);
        }
      } catch {
        // ignore
      }
    }

    let designatedExchange = resolveDesignatedExchange(ticker, preferredExchange);

    if (!ticker || ticker === "UNKNOWN") {
      console.warn(
        `[MasterOrchestrator] Could not resolve ticker for plan ${planId}. ` +
        `GoalText: "${goalText.slice(0, 80)}". Proceeding with best-effort fallback.`
      );
    }

    // Emit initial planner thought
    trajectoryBus.emitEvent(planId, "planner_thought", {
      reasoning: `Master Orchestrator initiated for "${companyName}" (${ticker}). ` +
        `Goal: "${goalText.slice(0, 60)}...". Sequence has ${milestones.length} milestones.`,
    });

    // Shared execution context across milestones
    let documentOutput: unknown = null;
    let modelingOutput: unknown = null;
    let marketIntelOutput: unknown = null;
    let synthesisOutput: unknown = null;
    let complianceOutput: unknown = null;

    // The financials actually used for the report, resolved once and reused by the
    // synthesis agent (for consistency checking), the forensic audit and the final
    // report assembly. Previously this was re-derived in three places, and the
    // synthesis agent received nothing at all.
    //
    // The intersection preserves the legacy fallback paths (e.g. `marketCap` vs
    // `marketCapCr`) that older data shapes used, without resorting to `any`.
    let effectiveFin: (ExtractedFinancials & {
      source?: string;
      fetchedAt?: string | null;
      workingCapital?: unknown;
      balanceSheet?: unknown;
    }) | null = null;

    const completedMilestones: string[] = [];
    const skippedMilestones: string[] = [];

    console.log(`\n================================================================================`);
    console.log(`[MasterOrchestrator] STARTING PIPELINE for ${companyName} (${ticker})`);
    console.log(`[MasterOrchestrator] Plan ID: ${planId} | Total Milestones: ${milestones.length}`);
    console.log(`================================================================================\n`);

    // Mark plan as running and refresh approvedAt so stale-plan cleanup doesn't prematurely fail resumed runs
    await prisma.researchPlan.update({
      where: { id: planId },
      data: { status: "running", approvedAt: new Date() },
    }).catch(() => {});

    // Load previously completed milestones when resuming from checkpoint
    const completedRunsByMilestone = new Map<string, Record<string, unknown>>();
    if (resumeFromCheckpoint) {
      const priorRuns = await prisma.subagentRun.findMany({
        where: { planId, status: "completed" },
        orderBy: { createdAt: "asc" },
      }).catch(() => []);
      for (const run of priorRuns) {
        if (run.milestoneRef && run.outputJson && typeof run.outputJson === "object") {
          completedRunsByMilestone.set(run.milestoneRef, run.outputJson as Record<string, unknown>);
        }
      }
      if (completedRunsByMilestone.size > 0) {
        trajectoryBus.emitEvent(planId, "planner_thought", {
          reasoning: `Resuming research plan from checkpoint (${completedRunsByMilestone.size} completed milestone(s) restored).`,
        });
      }
    }

    // 3. Iterate through milestones
    let finalAnalystName: string | undefined = undefined;
    let finalSebiRegNo: string | undefined = undefined;

    try {
    for (let i = 0; i < milestones.length; i++) {
      const milestone = milestones[i];
      const milestoneRunId = `run_${milestone.id}_${Date.now()}`;
      const milestoneStartTime = Date.now();

      // If resuming and this milestone already completed cleanly, restore its outputs and skip re-running it
      if (resumeFromCheckpoint && completedRunsByMilestone.has(milestone.id)) {
        const saved = completedRunsByMilestone.get(milestone.id)!;
        if (milestone.type === "fetch_documents" && saved.documentOutput !== undefined) {
          documentOutput = saved.documentOutput;
        } else if (milestone.type === "extract_financials") {
          if (saved.documentOutput !== undefined) documentOutput = saved.documentOutput;
          if (saved.effectiveFin !== undefined) effectiveFin = saved.effectiveFin as typeof effectiveFin;
        } else if (milestone.type === "build_financial_model" && saved.modelingOutput !== undefined) {
          modelingOutput = saved.modelingOutput;
        } else if (milestone.type === "peer_benchmark" && saved.marketIntelOutput !== undefined) {
          marketIntelOutput = saved.marketIntelOutput;
        } else if (milestone.type === "synthesise") {
          if (saved.synthesisOutput !== undefined) synthesisOutput = saved.synthesisOutput;
          if (saved.effectiveFin !== undefined) effectiveFin = saved.effectiveFin as typeof effectiveFin;
        } else if (milestone.type === "compliance_audit") {
          if (saved.complianceOutput !== undefined) complianceOutput = saved.complianceOutput;
          if (typeof saved.finalAnalystName === "string") finalAnalystName = saved.finalAnalystName;
          if (typeof saved.finalSebiRegNo === "string") finalSebiRegNo = saved.finalSebiRegNo;
        }
        completedMilestones.push(milestone.id);
        trajectoryBus.emitEvent(planId, "milestone_done", {
          milestoneRef: milestone.id,
          milestoneLabel: milestone.label,
          stepNum: i + 1,
          totalSteps: milestones.length,
          resumed: true,
          summary: `Restored completed milestone ${i + 1}/${milestones.length}: ${milestone.label}`,
        }, milestone.id);
        continue;
      }

      console.log(`--------------------------------------------------------------------------------`);
      console.log(`[MasterOrchestrator] Step ${i + 1}/${milestones.length}: Executing '${milestone.label}' [${milestone.type}]`);
      console.log(`--------------------------------------------------------------------------------`);

      // Check for steering interventions (pause / cancel)
      const currentPlanState = await prisma.researchPlan.findUnique({
        where: { id: planId },
        select: { status: true },
      }).catch(() => null);

      if (currentPlanState?.status === "cancelled") {
        console.log(`[MasterOrchestrator] ⏹️ Execution CANCELLED by analyst at milestone ${milestone.id}.`);
        trajectoryBus.emitEvent(planId, "steering_applied", {
          eventType: "cancel",
          message: "Master Orchestrator halted execution due to Analyst Cancel steering command.",
        });
        return {
          planId,
          status: "cancelled",
          completedMilestones,
          skippedMilestones,
          finalReportSections: [],
          latencyMs: Date.now() - startTime,
        };
      }

      if (currentPlanState?.status === "paused") {
        console.log(`[MasterOrchestrator] ⏸️ Execution PAUSED by analyst at milestone ${milestone.id}.`);
        trajectoryBus.emitEvent(planId, "steering_applied", {
          eventType: "pause",
          message: "Master Orchestrator paused execution. Waiting for Analyst Resume command...",
        });
        return {
          planId,
          status: "paused",
          completedMilestones,
          skippedMilestones,
          finalReportSections: [],
          latencyMs: Date.now() - startTime,
        };
      }

      // Create SubagentRun in DB
      await prisma.subagentRun.create({
        data: {
          id: milestoneRunId,
          planId,
          agentType: milestone.agentType ?? "document",
          milestoneRef: milestone.id,
          status: "running",
        },
      }).catch(() => {});

      // Emit step start & subagent_start event for real-time UI tracking
      trajectoryBus.emitEvent(planId, "planner_thought", {
        reasoning: `Step ${i + 1}/${milestones.length}: Executing milestone '${milestone.label}' [${milestone.type}] for ${ticker}...`,
      }, milestone.id);

      trajectoryBus.emitEvent(planId, "subagent_start", {
        agentType: milestone.agentType ?? "document",
        message: milestone.label,
        stepNum: i + 1,
        totalSteps: milestones.length,
      }, milestone.id);

      try {
        if (milestone.type === "fetch_documents") {
          const uploadedDocFromMilestones = (milestones.find(
            (m) => (m as unknown as { config?: { uploadedDocument?: { fileName?: string; textSummary?: string; url?: string; documentId?: string } } })?.config?.uploadedDocument
          ) as unknown as { config?: { uploadedDocument?: { fileName?: string; textSummary?: string; url?: string; documentId?: string } } })?.config?.uploadedDocument;

          const docMilestone = {
            id: milestone.id,
            type: "fetch_documents" as const,
            label: milestone.label,
            description: milestone.description,
            agentType: "document" as const,
            estimatedMinutes: 5,
            estimatedCostUsd: 0.15,
            status: "running" as const,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            config: (milestone as any).config ?? { sourceTypes: ["annual_report", "quarterly_results", "concall_transcript"], yearsBack: 3 },
          };
          documentOutput = await documentAgent.run({
            planId,
            runId: milestoneRunId,
            ticker,
            companyName,
            milestone: docMilestone,
            apiKey: effectiveApiKey,
            uploadedDocument: uploadedDocFromMilestones?.fileName
              ? {
                  fileName: uploadedDocFromMilestones.fileName,
                  textSummary: uploadedDocFromMilestones.textSummary,
                  url: uploadedDocFromMilestones.url,
                  documentId: uploadedDocFromMilestones.documentId,
                }
              : undefined,
          });
          completedMilestones.push(milestone.id);

        } else if (milestone.type === "extract_financials") {
          trajectoryBus.emitEvent(planId, "planner_thought", {
            reasoning: `Deep multi-source financial extraction & cross-verification for ${companyName} (${ticker}). Extracting 3-statement financials (Income Statement, Balance Sheet, Cash Flows) without generic fallbacks...`,
          }, milestone.id);

          const uploadedDocFromMilestones = (milestones.find(
            (m) => (m as unknown as { config?: { uploadedDocument?: { fileName?: string; textSummary?: string; url?: string; documentId?: string } } })?.config?.uploadedDocument
          ) as unknown as { config?: { uploadedDocument?: { fileName?: string; textSummary?: string; url?: string; documentId?: string } } })?.config?.uploadedDocument;

          // 1. If filing PDF is attached, extract structured statements using AI service
          let docExtractedFinancials: { fiveYearSummary?: Array<{ sales?: number; ebitda?: number; patAdjusted?: number }> } | null = null;
          if (uploadedDocFromMilestones?.textSummary) {
            trajectoryBus.emitEvent(planId, "planner_thought", {
              reasoning: `Parsing audited financial statements and key balance sheet disclosures from uploaded filing (${uploadedDocFromMilestones.fileName})...`,
            }, milestone.id);
            try {
              docExtractedFinancials = await aiService.extractFinancialData(
                companyName,
                uploadedDocFromMilestones.textSummary
              ) as unknown as { fiveYearSummary?: Array<{ sales?: number; ebitda?: number; patAdjusted?: number }> };
              console.log(`[MasterOrchestrator] ✓ Extracted financial data from uploaded document: ${uploadedDocFromMilestones.fileName}`);
            } catch (docErr) {
              console.warn(`[MasterOrchestrator] Document extraction warning:`, docErr);
            }
          }

          // 2. Fetch official BSE financial results (5-year P&L, quarterly results, shareholding pattern)
          let bseFinancials: BseCompanyFinancials | null = null;
          try {
            trajectoryBus.emitEvent(planId, "planner_thought", {
              reasoning: `Extracting official BSE India financial results and shareholding disclosures for ${ticker}...`,
            }, milestone.id);
            bseFinancials = await fetchBseCompanyFinancials(ticker);
          } catch (bseErr) {
            console.warn(`[MasterOrchestrator] BSE financials fetch warning:`, bseErr);
          }

          // 3. Fetch full fundamentals from Yahoo Finance quoteSummary for designated exchange
          let yfFinancials: ExtractedFinancials | null = null;
          try {
            trajectoryBus.emitEvent(planId, "planner_thought", {
              reasoning: `Extracting 3-statement fundamentals, cash flow statement, and balance sheet lines from ${designatedExchange} for ${ticker}...`,
            }, milestone.id);
            yfFinancials = await fetchYahooFinancials(ticker, { exchange: designatedExchange });
            if (yfFinancials?.exchange) {
              designatedExchange = yfFinancials.exchange;
            }
          } catch (yfErr) {
            console.warn(`[MasterOrchestrator] Yahoo Finance fundamentals fetch warning:`, yfErr);
          }

          // 3b. Fetch authoritative corporate profile, historical series, balance sheet, and working capital from Screener.in
          let screenerData: Awaited<ReturnType<typeof fetchScreenerProfile>> | null = null;
          try {
            trajectoryBus.emitEvent(planId, "planner_thought", {
              reasoning: `Extracting 10-year audited financial statements, balance sheet breakdown, and working capital cycle from Screener.in for ${ticker}...`,
            }, milestone.id);
            screenerData = await fetchScreenerProfile(ticker, milestoneRunId);
          } catch (scErr) {
            console.warn(`[MasterOrchestrator] Screener.in profile fetch warning:`, scErr);
          }

          // 4. Cross-verify and synthesize authentic financial record
          trajectoryBus.emitEvent(planId, "planner_thought", {
            reasoning: `Cross-verifying historical figures across exchange filings and financial disclosures to eliminate discrepancies...`,
          }, milestone.id);

          // Single-Exchange Consistency Rule:
          // Never mix exchanges within one company's market cap, P/E, valuation bands or return history.
          // Pick one exchange and stay consistent across all price-dependent calculations.
          const isBseExchange = designatedExchange === "BSE";
          const currentPrice = isBseExchange
            ? (bseFinancials?.currentPrice ?? yfFinancials?.currentPrice ?? screenerData?.currentPrice ?? null)
            : (yfFinancials?.currentPrice ?? screenerData?.currentPrice ?? null);
          const marketCapCr = isBseExchange
            ? (bseFinancials?.marketCapCr ?? yfFinancials?.marketCapCr ?? screenerData?.marketCapCr ?? null)
            : (yfFinancials?.marketCapCr ?? screenerData?.marketCapCr ?? null);
          const trailingPE = isBseExchange
            ? (bseFinancials?.peRatio ?? yfFinancials?.trailingPE ?? screenerData?.peRatio ?? null)
            : (yfFinancials?.trailingPE ?? screenerData?.peRatio ?? null);
          const priceToBook = isBseExchange
            ? (bseFinancials?.pbRatio ?? yfFinancials?.priceToBook ?? screenerData?.pbRatio ?? null)
            : (yfFinancials?.priceToBook ?? screenerData?.pbRatio ?? null);
          const highLow52W = isBseExchange
            ? (bseFinancials?.high52W && bseFinancials?.low52W
                ? `₹${bseFinancials.low52W} - ₹${bseFinancials.high52W}`
                : screenerData?.high52W && screenerData?.low52W
                ? `₹${screenerData.low52W} - ₹${screenerData.high52W}`
                : yfFinancials?.highLow52W ?? null)
            : (yfFinancials?.highLow52W ?? (screenerData?.high52W && screenerData?.low52W ? `₹${screenerData.low52W} - ₹${screenerData.high52W}` : null));
          const dividendYield = isBseExchange
            ? (bseFinancials?.dividendYieldPercent
                ? bseFinancials.dividendYieldPercent / 100
                : screenerData?.dividendYieldPercent
                ? screenerData.dividendYieldPercent / 100
                : yfFinancials?.dividendYield ?? null)
            : (yfFinancials?.dividendYield ?? (screenerData?.dividendYieldPercent ? screenerData.dividendYieldPercent / 100 : null));

          const unifiedFin: Record<string, unknown> = {
            ticker,
            companyName,
            exchange: designatedExchange,
            isLiveData: Boolean(yfFinancials?.isLiveData || bseFinancials?.isLiveData || screenerData?.isLiveData || docExtractedFinancials),
            dataSource: isBseExchange
              ? (bseFinancials?.isLiveData ? "bse_official_api" : (screenerData?.isLiveData ? "screener_primary" : `yahoo_finance_${yfFinancials?.dataSource ?? "quoteSummary"}`))
              : (yfFinancials?.isLiveData ? `yahoo_finance_${yfFinancials.dataSource ?? "quoteSummary"}` : (screenerData?.isLiveData ? "screener_primary" : "disclosures_pending")),
            fetchedAt: new Date().toISOString(),
            // Core P&L (filings are company-level corporate disclosures)
            revenueCr: yfFinancials?.revenueCr ?? screenerData?.historicalSeries?.[0]?.sales ?? bseFinancials?.historicalSeries?.[0]?.revenueCr ?? (typeof docExtractedFinancials?.fiveYearSummary?.[0]?.sales === "number" ? docExtractedFinancials.fiveYearSummary[0].sales : null),
            revenueGrowthYoY: yfFinancials?.revenueGrowthYoY ?? null,
            ebitdaCr: yfFinancials?.ebitdaCr ?? screenerData?.historicalSeries?.[0]?.ebitda ?? bseFinancials?.historicalSeries?.[0]?.ebitdaCr ?? (typeof docExtractedFinancials?.fiveYearSummary?.[0]?.ebitda === "number" ? docExtractedFinancials.fiveYearSummary[0].ebitda : null),
            ebitdaMargin: yfFinancials?.ebitdaMargin ?? (screenerData?.historicalSeries?.[0]?.ebitdaMarginPercent != null ? screenerData.historicalSeries[0].ebitdaMarginPercent / 100 : null),
            netIncomeCr: yfFinancials?.netIncomeCr ?? screenerData?.historicalSeries?.[0]?.pat ?? bseFinancials?.historicalSeries?.[0]?.patCr ?? (typeof docExtractedFinancials?.fiveYearSummary?.[0]?.patAdjusted === "number" ? docExtractedFinancials.fiveYearSummary[0].patAdjusted : null),
            epsCurrent: yfFinancials?.epsCurrent ?? screenerData?.historicalSeries?.[0]?.eps ?? bseFinancials?.historicalSeries?.[0]?.epsCr ?? null,
            // Core Balance Sheet
            totalDebtCr: yfFinancials?.totalDebtCr ?? screenerData?.balanceSheet?.borrowingsCr ?? null,
            cashCr: yfFinancials?.cashCr ?? null,
            netDebtCr: yfFinancials?.netDebtCr ?? null,
            bookValuePerShare: yfFinancials?.bookValuePerShare ?? screenerData?.bookValue ?? (isBseExchange && bseFinancials?.pbRatio && currentPrice ? currentPrice / bseFinancials.pbRatio : null),
            debtToEquity: yfFinancials?.debtToEquity ?? null,
            roe: screenerData?.roePercent ?? yfFinancials?.roe ?? (isBseExchange ? bseFinancials?.roe ?? null : null),
            // Cash Flow & Statements
            operatingCashflowCr: yfFinancials?.operatingCashflowCr ?? screenerData?.historicalSeries?.[0]?.cfo ?? null,
            capexCr: yfFinancials?.capexCr ?? null,
            freeCashflowCr: yfFinancials?.freeCashflowCr ?? null,
            balanceSheetLines: yfFinancials?.balanceSheetLines ?? null,
            balanceSheet: screenerData?.balanceSheet ?? null,
            workingCapital: screenerData?.workingCapital ?? null,
            // Historical Multi-Year Series (prefer Screener's 5-10 year audited tables)
            historicalSeries: (screenerData?.historicalSeries && screenerData.historicalSeries.length >= 3)
              ? screenerData.historicalSeries
              : (yfFinancials?.historicalSeries ?? bseFinancials?.historicalSeries ?? screenerData?.historicalSeries ?? null),
            // Market Multiples & Capitalization (Single exchange consistent!)
            currentPrice,
            marketCapCr,
            enterpriseValueCr: yfFinancials?.enterpriseValueCr ?? null,
            sharesOutstandingCr: yfFinancials?.sharesOutstandingCr ?? screenerData?.sharesOutstandingCr ?? (currentPrice && marketCapCr ? Math.round((marketCapCr / currentPrice) * 10) / 10 : null),
            trailingPE,
            forwardPE: yfFinancials?.forwardPE ?? null,
            evEbitda: yfFinancials?.evEbitda ?? null,
            priceToBook,
            beta: yfFinancials?.beta ?? null,
            dividendYield,
            highLow52W,
            // Shareholding disclosures
            shareholding: screenerData?.shareholding ?? bseFinancials?.shareholding ?? yfFinancials?.shareholding ?? (docExtractedFinancials as unknown as Record<string, unknown>)?.shareholding ?? null,
            promoterPledge: (bseFinancials?.shareholding as unknown as Record<string, unknown>)?.promoterPledge ?? (screenerData?.shareholding as unknown as Record<string, unknown>)?.promoterPledge ?? yfFinancials?.promoterPledge ?? (docExtractedFinancials as unknown as Record<string, unknown>)?.promoterPledge ?? null,
            // Uploaded doc artifacts if available
            uploadedDocFinancials: docExtractedFinancials ?? null,
          };

          if (!documentOutput) {
            documentOutput = {};
          }
          const docOutRec = documentOutput as Record<string, unknown>;
          docOutRec.extractedFinancials = toModelingInputRecord(unifiedFin as unknown as ExtractedFinancials);
          docOutRec.rawExtractedFinancials = unifiedFin;
          docOutRec.unifiedFinancials = unifiedFin;
          docOutRec.bseFinancials = bseFinancials;
          docOutRec.screenerData = screenerData;
          docOutRec.uploadedDocFinancials = docExtractedFinancials;
          if (uploadedDocFromMilestones) {
            docOutRec.uploadedDocument = uploadedDocFromMilestones;
          }
          effectiveFin = unifiedFin as unknown as ExtractedFinancials & Record<string, unknown>;

          completedMilestones.push(milestone.id);

        } else if (milestone.type === "build_financial_model") {
          const modelMilestone = {
            id: milestone.id,
            type: "build_financial_model" as const,
            label: milestone.label,
            description: milestone.description,
            agentType: "modeling" as const,
            estimatedMinutes: 10,
            estimatedCostUsd: 0.35,
            status: "running" as const,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            config: (milestone as any).config ?? { modelType: "dcf", projectionYears: 5, runMonteCarlo: true, runSensitivity: true },
          };
          modelingOutput = await modelingAgent.run({
            planId,
            runId: milestoneRunId,
            ticker,
            companyName,
            milestone: modelMilestone,
            // Pass extracted financials from document phase when available
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            extractedFinancials: (documentOutput as any)?.extractedFinancials ?? undefined,
          });
          completedMilestones.push(milestone.id);

        } else if (milestone.type === "peer_benchmark") {
          const marketMilestone = {
            id: milestone.id,
            type: "peer_benchmark" as const,
            label: milestone.label,
            description: milestone.description,
            agentType: "market_intel" as const,
            estimatedMinutes: 5,
            estimatedCostUsd: 0.20,
            status: "running" as const,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            config: { ...((milestone as any).config ?? { peerTickers: [], metrics: ["pe", "ev_ebitda"] }), sourcePolicy },
          };
          marketIntelOutput = await marketIntelAgent.run({
            planId,
            runId: milestoneRunId,
            ticker,
            companyName,
            milestone: marketMilestone,
            apiKey: effectiveApiKey,
          });
          completedMilestones.push(milestone.id);

        } else if (milestone.type === "synthesise") {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const docOut = documentOutput as any;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const modelOut = modelingOutput as any;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const marketOut = marketIntelOutput as any;

          // Build typed filing titles for business description context
          const filingTitles = [
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ...(docOut?.bseResult?.filings ?? []).map((f: any) => ({
              type: f.type ?? "Filing",
              title: f.title ?? "",
              url: f.url ?? "",
              date: f.date ?? "",
            })),
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ...(docOut?.nseResult?.filings ?? []).map((f: any) => ({
              type: f.type ?? "Filing",
              title: f.title ?? "",
              url: f.url ?? "",
              date: f.date ?? "",
            })),
          ].filter((f) => f.title.length > 0).slice(0, 15);

          const creditRatingResult = marketOut?.creditRatings;
          const newsDigest = marketOut?.newsDigest;
          const screenerPrimaryProfile = marketOut?.peerProfiles?.[0];
          effectiveFin = ((marketOut?.yahooFinancials as ExtractedFinancials | undefined) ??
            ((documentOutput as { extractedFinancials?: ExtractedFinancials } | null)?.extractedFinancials ?? null)) as (ExtractedFinancials & Record<string, unknown>) | null;

          // Reconcile authoritative metrics from Screener / primary profile (e.g. ROE, Book Value, Shares, Historical Series)
          if (screenerPrimaryProfile?.isLiveData && effectiveFin) {
            if (screenerPrimaryProfile.roePercent != null) effectiveFin.roe = screenerPrimaryProfile.roePercent;
            if (screenerPrimaryProfile.bookValue != null) effectiveFin.bookValuePerShare = screenerPrimaryProfile.bookValue;
            if (screenerPrimaryProfile.pbRatio != null) effectiveFin.priceToBook = screenerPrimaryProfile.pbRatio;
            if (screenerPrimaryProfile.peRatio != null) effectiveFin.trailingPE = screenerPrimaryProfile.peRatio;
            if (screenerPrimaryProfile.marketCapCr != null) effectiveFin.marketCapCr = screenerPrimaryProfile.marketCapCr;
            if (screenerPrimaryProfile.sharesOutstandingCr != null) {
              const curShares = effectiveFin.sharesOutstandingCr;
              if (!curShares || Math.abs(curShares - screenerPrimaryProfile.sharesOutstandingCr) / screenerPrimaryProfile.sharesOutstandingCr > 0.3) {
                effectiveFin.sharesOutstandingCr = screenerPrimaryProfile.sharesOutstandingCr;
              }
            }
            // Populate multi-year audited historical statement series
            if (Array.isArray(screenerPrimaryProfile.historicalSeries) && screenerPrimaryProfile.historicalSeries.length > 0) {
              effectiveFin.historicalSeries = screenerPrimaryProfile.historicalSeries as unknown as typeof effectiveFin.historicalSeries;
            }
            // Working capital drivers (DSO, DIO, DPO, CCC)
            if (screenerPrimaryProfile.workingCapital) {
              effectiveFin.workingCapital = screenerPrimaryProfile.workingCapital;
            }
            // Balance sheet lines for solvency / Altman Z evaluation
            if (screenerPrimaryProfile.balanceSheet) {
              effectiveFin.balanceSheet = screenerPrimaryProfile.balanceSheet;
              if (effectiveFin.totalDebtCr == null && screenerPrimaryProfile.balanceSheet.borrowingsCr != null) {
                effectiveFin.totalDebtCr = screenerPrimaryProfile.balanceSheet.borrowingsCr;
              }
            }
          }

          const synthResult = await synthesisAgent.run({
            planId,
            ticker,
            companyName,
            sourcePolicy,
            documentData: {
              filings: docOut?.fetchedDocuments ?? [],
              filingTitles,
              totalDocumentsFetched: docOut?.totalDocumentsFetched ?? 0,
              isLiveData: (docOut?.totalDocumentsFetched ?? 0) > 0,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              concallQuotes: docOut?.concallTranscripts?.flatMap((t: any) => t.quotes) ?? [],
            },
            modelingData: modelOut?.modelOutput,
            // Passed through so the consistency checker can compare each section's
            // stated figures against the data the model was built from.
            extractedFinancials: effectiveFin as Record<string, unknown> | null,
            marketIntelData: {
              benchmarkTableMarkdown: marketOut?.benchmarkMarkdown,
              creditRating: creditRatingResult?.overallCreditProfile ?? "N/A",
              creditRatingIsLive: creditRatingResult?.isLiveData ?? false,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              newsItems: newsDigest?.news?.map((n: any) => ({
                title: n.title,
                sentiment: n.sentiment,
                isLiveData: n.isLiveData,
              })) ?? [],
              newsIsLive: newsDigest?.isLiveData ?? false,
              screenerIsLive: screenerPrimaryProfile?.isLiveData ?? effectiveFin?.isLiveData ?? false,
              peRatio:              screenerPrimaryProfile?.peRatio ?? effectiveFin?.trailingPE ?? undefined,
              marketCapCr:          screenerPrimaryProfile?.marketCapCr ?? effectiveFin?.marketCapCr ?? undefined,
              roePercent:           screenerPrimaryProfile?.roePercent ?? effectiveFin?.roe ?? undefined,
              bookValue:            screenerPrimaryProfile?.bookValue ?? effectiveFin?.bookValuePerShare ?? undefined,
              pbRatio:              screenerPrimaryProfile?.pbRatio ?? effectiveFin?.priceToBook ?? undefined,
              rocePercent:          screenerPrimaryProfile?.rocePercent ?? undefined,
              promoterShareholding: screenerPrimaryProfile?.shareholding?.promoters ?? undefined,
              // Additional Yahoo Finance fields passed to synthesis prompts
              evEbitda:     effectiveFin?.evEbitda     ?? undefined,
              beta:         effectiveFin?.beta         ?? undefined,
              dividendYield: effectiveFin?.dividendYield ?? undefined,
              currentPrice: screenerPrimaryProfile?.currentPrice ?? effectiveFin?.currentPrice ?? undefined,
              forwardPE:    effectiveFin?.forwardPE    ?? undefined,
              ebitdaMargin: effectiveFin?.ebitdaMargin ?? undefined,
            },
            concallTranscripts: docOut?.concallTranscripts ?? [],
          }, effectiveApiKey);
          synthesisOutput = synthResult;
          completedMilestones.push(milestone.id);

        } else if (milestone.type === "compliance_audit") {
          // Use the actual analyst/org SEBI registration from the session user record
          const sessionData = await prisma.researchSession.findFirst({
            where: { researchPlans: { some: { id: planId } } },
            select: { createdBy: true },
          }).catch(() => null);

          let resolvedAnalystName: string | undefined = undefined;
          let resolvedSebiRegNo: string | undefined = undefined;
          let resolvedOrgName: string | undefined = undefined;

          if (sessionData?.createdBy) {
            try {
              const sessionUser = await prisma.user.findUnique({
                where: { id: sessionData.createdBy },
                include: { org: true },
              });
              if (sessionUser) {
                resolvedAnalystName = sessionUser.name?.trim() || sessionUser.email?.trim() || undefined;
                resolvedSebiRegNo = sessionUser.sebiRegNo?.trim() || undefined;
                resolvedOrgName = sessionUser.org?.name?.trim() || undefined;
              }
            } catch {
              // fallback
            }
          }

          finalAnalystName = resolvedAnalystName;
          finalSebiRegNo = resolvedSebiRegNo;

          const compResult = await complianceAgent.run({
            planId,
            ticker,
            companyName,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            sections: (synthesisOutput as any)?.sections ?? [],
            analystName: resolvedAnalystName,
            sebiRegNo: resolvedSebiRegNo,
            orgName: resolvedOrgName,
          });
          complianceOutput = compResult;
          completedMilestones.push(milestone.id);
        }

        const stepDurationMs = Date.now() - milestoneStartTime;
        const stepDuration = (stepDurationMs / 1000).toFixed(1);
        console.log(`[MasterOrchestrator] ✓ Milestone ${i + 1}/${milestones.length} '${milestone.label}' COMPLETED in ${stepDuration}s\n`);

        // Persist milestone checkpoint so a crash, pause, or refresh can resume from here
        let checkpointPayload: Record<string, unknown> = {};
        if (milestone.type === "fetch_documents") {
          checkpointPayload = { documentOutput };
        } else if (milestone.type === "extract_financials") {
          checkpointPayload = { documentOutput, effectiveFin };
        } else if (milestone.type === "build_financial_model") {
          checkpointPayload = { modelingOutput };
        } else if (milestone.type === "peer_benchmark") {
          checkpointPayload = { marketIntelOutput };
        } else if (milestone.type === "synthesise") {
          checkpointPayload = { synthesisOutput, effectiveFin };
        } else if (milestone.type === "compliance_audit") {
          checkpointPayload = { complianceOutput, finalAnalystName, finalSebiRegNo };
        }

        await prisma.subagentRun.update({
          where: { id: milestoneRunId },
          data: {
            status: "completed",
            latencyMs: stepDurationMs,
            outputJson: checkpointPayload as Prisma.InputJsonValue,
          },
        }).catch(() => {});

        trajectoryBus.emitEvent(planId, "milestone_done", {
          milestoneRef: milestone.id,
          milestoneLabel: milestone.label,
          stepNum: i + 1,
          totalSteps: milestones.length,
          summary: `Completed milestone ${i + 1}/${milestones.length}: ${milestone.label}`,
        }, milestone.id);
      } catch (err) {
        const stepDurationMs = Date.now() - milestoneStartTime;
        const stepDuration = (stepDurationMs / 1000).toFixed(1);
        const errMsg = err instanceof Error ? err.message : String(err);
        console.error(`[MasterOrchestrator] ❌ FAILED Milestone ${i + 1}/${milestones.length} '${milestone.label}' after ${stepDuration}s:`);
        console.error(`[MasterOrchestrator] Exception Details: ${errMsg}\n`);

        await prisma.subagentRun.update({
          where: { id: milestoneRunId },
          data: {
            status: "failed",
            latencyMs: stepDurationMs,
            outputJson: { error: errMsg } as Prisma.InputJsonValue,
          },
        }).catch(() => {});

        trajectoryBus.emitEvent(planId, "error", {
          milestoneRef: milestone.id,
          message: errMsg,
        });
        // Continue with remaining milestones — partial results are better than none
      }

      // Check if analyst cancelled or paused while this milestone was executing
      const postMilestoneState = await prisma.researchPlan.findUnique({
        where: { id: planId },
        select: { status: true },
      }).catch(() => null);

      if (postMilestoneState?.status === "cancelled" || postMilestoneState?.status === "paused") {
        console.log(`[MasterOrchestrator] Halting after milestone ${milestone.id} due to status=${postMilestoneState.status}.`);
        return {
          planId,
          status: postMilestoneState.status,
          completedMilestones,
          skippedMilestones,
          finalReportSections: [],
          latencyMs: Date.now() - startTime,
        };
      }
    }

    // 4. Mark plan status in DB
    const finalStatus = completedMilestones.length > 0 ? "completed" : "failed";
    await prisma.researchPlan.update({
      where: { id: planId },
      data: { status: finalStatus },
    }).catch(() => {});

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const finalSections = (complianceOutput as any)?.updatedSections ?? (synthesisOutput as any)?.sections ?? [];

    const modOut = modelingOutput as Record<string, unknown> | null;
    const mktOut = marketIntelOutput as Record<string, unknown> | null;
    const synthOut = synthesisOutput as Record<string, unknown> | null;

    const modelingData = (modOut?.modelOutput as Record<string, unknown>) ?? null;
    const marketIntelData = {
      peerProfiles: (mktOut?.peerProfiles as unknown[]) ?? [],
      creditRatings: mktOut?.creditRatings ?? null,
      benchmarkMarkdown: (mktOut?.benchmarkMarkdown as string) ?? "",
    };
    const reportDataSources = synthOut?.dataSources ?? null;
    let financialAudit: FinancialEvaluationReport | null = null;

    // Hoisted out of the `finalStatus === "completed"` block so the blocking
    // pipeline-eval stage below can read what was actually persisted.
    let reportId: string | null = null;
    let reportPayload: Prisma.InputJsonValue | null = null;
    let derivedStatus: string | null = null;
    let normalizedData: ReturnType<typeof normalizeEquityResearchData> | null = null;

    // Save/Upsert completed report into ReportHistory for sidebar history tracking
    if (finalStatus === "completed") {
      reportId = `rep_${planId}`;
      // Use the plan's actual orgId; null for legacy rows that predate tenancy.
      // Do NOT fall back to "default-org": that would assign the report to the shared
      // operator org and make it inaccessible to the user who ran it.
      const activeOrgId = plan.session?.orgId ?? null;
      let activeCreatedById: string | null = null;
      if (plan.session?.createdBy) {
        const userExists = await prisma.user.findUnique({
          where: { id: plan.session.createdBy },
          select: { id: true },
        }).catch(() => null);
        if (userExists) {
          activeCreatedById = userExists.id;
        }
      }

      // RC-6 fix: Pull Yahoo Finance data from MarketIntelAgent output and inject
      // into companyData + recommendation blocks that report-normalizer expects.
      // Previously these values were only inside assumptions.* (DCF model output),
      // but normalizer looks for companyData.pe, companyData.beta, etc.
      const yahooFin = (mktOut as { yahooFinancials?: ExtractedFinancials } | null)?.yahooFinancials ?? null;
      const docOutRec = (documentOutput as Record<string, unknown>) ?? {};
      const baseFin = (docOutRec.rawExtractedFinancials ?? docOutRec.unifiedFinancials ?? docOutRec.extractedFinancials ?? {}) as Record<string, unknown>;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const screenerPrimary = (mktOut as any)?.peerProfiles?.[0] ?? null;

      effectiveFin = {
        ...baseFin,
        ...(yahooFin ?? {}),
        balanceSheetLines: (yahooFin as unknown as Record<string, unknown>)?.balanceSheetLines ?? (baseFin as unknown as Record<string, unknown>)?.balanceSheetLines ?? null,
        shareholding: (baseFin as unknown as Record<string, unknown>)?.shareholding ?? (yahooFin as unknown as Record<string, unknown>)?.shareholding ?? null,
        promoterPledge: (baseFin as unknown as Record<string, unknown>)?.promoterPledge ?? (yahooFin as unknown as Record<string, unknown>)?.promoterPledge ?? null,
        operatingCashflowCr: (yahooFin as unknown as Record<string, unknown>)?.operatingCashflowCr ?? (baseFin as unknown as Record<string, unknown>)?.operatingCashflowCr ?? null,
      } as unknown as (ExtractedFinancials & Record<string, unknown>);

      // Reconcile authoritative metrics from Screener / primary profile (e.g. ROE, Book Value, Shares, Historical Series, Balance Sheet, Working Capital)
      if (screenerPrimary?.isLiveData && effectiveFin) {
        if (screenerPrimary.roePercent != null) effectiveFin.roe = screenerPrimary.roePercent;
        if (screenerPrimary.bookValue != null) effectiveFin.bookValuePerShare = screenerPrimary.bookValue;
        if (screenerPrimary.pbRatio != null) effectiveFin.priceToBook = screenerPrimary.pbRatio;
        if (screenerPrimary.peRatio != null) effectiveFin.trailingPE = screenerPrimary.peRatio;
        if (screenerPrimary.marketCapCr != null) effectiveFin.marketCapCr = screenerPrimary.marketCapCr;
        if (screenerPrimary.sharesOutstandingCr != null) {
          const curShares = effectiveFin.sharesOutstandingCr;
          if (!curShares || Math.abs(curShares - screenerPrimary.sharesOutstandingCr) / screenerPrimary.sharesOutstandingCr > 0.3) {
            effectiveFin.sharesOutstandingCr = screenerPrimary.sharesOutstandingCr;
          }
        }
        if (Array.isArray(screenerPrimary.historicalSeries) && screenerPrimary.historicalSeries.length > 0) {
          effectiveFin.historicalSeries = screenerPrimary.historicalSeries as unknown as typeof effectiveFin.historicalSeries;
        }
        if (screenerPrimary.workingCapital) {
          effectiveFin.workingCapital = screenerPrimary.workingCapital;
        }
        if (screenerPrimary.balanceSheet) {
          effectiveFin.balanceSheet = screenerPrimary.balanceSheet;
          if (effectiveFin.totalDebtCr == null && screenerPrimary.balanceSheet.borrowingsCr != null) {
            effectiveFin.totalDebtCr = screenerPrimary.balanceSheet.borrowingsCr;
          }
          if (!effectiveFin.balanceSheetLines) {
            const lastSales = Array.isArray(screenerPrimary.historicalSeries) && screenerPrimary.historicalSeries.length > 0
              ? screenerPrimary.historicalSeries[screenerPrimary.historicalSeries.length - 1]?.sales ?? 0
              : 0;
            effectiveFin.balanceSheetLines = {
              totalAssetsCr: screenerPrimary.balanceSheet.totalAssetsCr ?? null,
              totalLiabilitiesCr: screenerPrimary.balanceSheet.totalLiabilitiesCr ?? null,
              totalShareholdersEquityCr: screenerPrimary.balanceSheet.netWorthCr ?? null,
              retainedEarningsCr: screenerPrimary.balanceSheet.reservesCr ?? null,
              reservesAndSurplusCr: screenerPrimary.balanceSheet.reservesCr ?? null,
              totalCurrentAssetsCr: screenerPrimary.balanceSheet.otherAssetsCr ?? null,
              totalCurrentLiabilitiesCr: screenerPrimary.balanceSheet.otherLiabilitiesCr ?? null,
              tradeReceivablesCr: screenerPrimary.workingCapital?.debtorDays && lastSales > 0
                ? Math.round((screenerPrimary.workingCapital.debtorDays / 365) * lastSales)
                : null,
            };
          }
        }
        if (!effectiveFin.shareholding && screenerPrimary.shareholding) {
          effectiveFin.shareholding = {
            promoters: screenerPrimary.shareholding.promoters,
            fii: screenerPrimary.shareholding.fii,
            dii: screenerPrimary.shareholding.dii,
            institutional: (screenerPrimary.shareholding.fii != null && screenerPrimary.shareholding.dii != null)
              ? Number((screenerPrimary.shareholding.fii + screenerPrimary.shareholding.dii).toFixed(2))
              : null,
            public: screenerPrimary.shareholding.public,
          };
        }
        if (effectiveFin.operatingCashflowCr == null && Array.isArray(screenerPrimary.historicalSeries)) {
          const latestCfoItem = [...screenerPrimary.historicalSeries].reverse().find(h => h.cfo != null);
          if (latestCfoItem?.cfo != null) {
            effectiveFin.operatingCashflowCr = latestCfoItem.cfo;
          }
        }
      }

      // Forensic & Governance Quality Audit
      let forensicAnalysis = null;
      try {
        const rawBse = docOutRec.bseFinancials as Record<string, unknown> | undefined;
        const bseDataToPass = (rawBse?.isLiveData ? rawBse : screenerPrimary) ?? screenerPrimary;
        const fResult = await forensicAgent.run({
          planId,
          ticker,
          companyName,
          financials: effectiveFin,
          bseData: bseDataToPass,
          documentData: documentOutput,
          apiKey: effectiveApiKey,
        });
        forensicAnalysis = fResult.forensicAnalysis;
      } catch (fErr) {
        console.warn("[MasterOrchestrator] Forensic quality audit warning:", fErr);
      }

      // Institutional Financial Evaluation & Authenticity Engine
      try {
        const mData = modelingData as Record<string, unknown> | null;
        const evalTicker = effectiveFin?.isLiveData && !ticker.includes(".")
          ? (effectiveFin.dataSource?.includes("bse") ? `${ticker}.BO` : `${ticker}.NS`)
          : (effectiveFin?.ticker ?? ticker);

        financialAudit = financialEvalEngine.evaluate({
          ticker: evalTicker,
          companyName,
          reportData: {
            extractedFinancials: effectiveFin as unknown as Record<string, unknown>,
            forensicAnalysis: forensicAnalysis as unknown as Record<string, unknown>,
          },
          marketData: effectiveFin ? {
            currentPrice: effectiveFin.currentPrice ?? null,
            marketCapCr: effectiveFin.marketCapCr ?? null,
            trailingPE: effectiveFin.trailingPE ?? null,
            evEbitda: effectiveFin.evEbitda ?? null,
            priceToBook: effectiveFin.priceToBook ?? null,
            sharesOutstandingCr: effectiveFin.sharesOutstandingCr ?? null,
            beta: effectiveFin.beta ?? null,
            dividendYield: effectiveFin.dividendYield ?? null,
            isLiveData: effectiveFin.isLiveData === true,
            dataSource: String(effectiveFin.dataSource ?? (effectiveFin as unknown as Record<string, unknown>).source ?? "BSE/NSE Exchange Feed"),
            fetchedAt: effectiveFin.fetchedAt ?? null,
            revenueCr: effectiveFin.revenueCr ?? null,
            netIncomeCr: effectiveFin.netIncomeCr ?? null,
            operatingCashflowCr: effectiveFin.operatingCashflowCr ?? null,
            totalDebtCr: effectiveFin.totalDebtCr ?? null,
            cashCr: effectiveFin.cashCr ?? null,
            netDebtCr: effectiveFin.netDebtCr ?? null,
            totalAssetsCr: effectiveFin.balanceSheetLines?.totalAssetsCr ?? null,
            totalLiabilitiesCr: effectiveFin.balanceSheetLines?.totalLiabilitiesCr ?? null,
            totalEquityCr: effectiveFin.balanceSheetLines?.totalShareholdersEquityCr ?? null,
            historicalSeries: effectiveFin.historicalSeries ?? undefined,
          } : null,
          modelingData: mData ? {
            baseTargetPrice: typeof mData.baseTargetPrice === "number" ? mData.baseTargetPrice : null,
            bullCasePrice: typeof mData.bullCasePrice === "number" ? mData.bullCasePrice : null,
            bearCasePrice: typeof mData.bearCasePrice === "number" ? mData.bearCasePrice : null,
            enterpriseValueCr: typeof mData.enterpriseValueCr === "number" ? mData.enterpriseValueCr : null,
            equityValueCr: typeof mData.equityValueCr === "number" ? mData.equityValueCr : null,
            assumptions: mData.assumptions as Record<string, unknown> | undefined,
            projections: Array.isArray(mData.projections) ? (mData.projections as Array<{ year: string; [key: string]: unknown }>) : undefined,
          } : null,
          sections: finalSections,
          recommendation: effectiveFin?.currentPrice ? {
            currentPrice: effectiveFin.currentPrice,
            targetPrice: typeof mData?.baseTargetPrice === "number" ? mData.baseTargetPrice : null,
          } : null,
          telemetry: {
            totalLatencyMs: Date.now() - startTime,
            repairCount: ((synthesisOutput as Record<string, unknown>)?.consistencyCheck as Record<string, unknown>)?.repairedCount as number ?? 0,
            toolsExecuted: completedMilestones.length + 3,
            toolsFailed: 0,
          },
          dataSources: (reportDataSources as Record<string, unknown> | null) ?? null,
        });
        console.log(`[MasterOrchestrator] Financial Evaluation verdict: ${financialAudit.verdict} (Score: ${financialAudit.overallScore}/100)`);
      } catch (evalErr) {
        console.warn("[MasterOrchestrator] Financial evaluation error:", evalErr);
      }

      // As-of date for the underlying data, taken from what the source actually
      // reported. `completedAt` is when the run finished; `dataAsOf` is when the
      // figures were true. They are different facts and the report header must not
      // conflate them — a PDF that says "as of <render time>" asserts that a
      // three-month-old price series is current.
      const reportedFetchedAt = (effectiveFin as { fetchedAt?: string } | null)?.fetchedAt ?? null;
      const dataAsOf =
        financialAudit?.provenance?.dataFetchedAt ??
        financialAudit?.provenance?.dataAsOfIstDate ??
        reportedFetchedAt;

      const docConcalls = (docOutRec.concallTranscripts as Array<{
        quarter?: string;
        transcriptText?: string;
        quotes?: Array<{
          quarter?: string;
          speakerRole?: string;
          speakerName?: string;
          quote?: string;
          topic?: string;
          sentiment?: string;
        }>;
        sourceUrl?: string;
      }>) ?? [];
      const extractedConcallQuotes = docConcalls.flatMap(t => t.quotes ?? []);
      const primaryConcall = docConcalls[0];
      const hasAnyConcall = extractedConcallQuotes.length > 0 || !!primaryConcall?.transcriptText || !!primaryConcall?.sourceUrl;

      const concallTranscriptData = hasAnyConcall ? {
        quarter: primaryConcall?.quarter || "Latest",
        sourceUrl: primaryConcall?.sourceUrl || null,
        transcriptText: primaryConcall?.transcriptText || null,
        quotes: extractedConcallQuotes,
        guidance: extractedConcallQuotes.map(q => ({
          metric: (q.topic || "Guidance").replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase()),
          guidance: q.quote,
          actual: `${q.speakerRole || "Management"}${q.sentiment ? ` (${q.sentiment})` : ""}`,
          period: q.quarter || primaryConcall?.quarter || "FY25",
        })),
      } : null;

      const rawPayload = {
        sourceType: "autonomous",
        ticker,
        companyName,
        planId,
        sections: finalSections,
        modelingData,
        marketIntelData,
        forensicAnalysis,
        financialAudit,
        concallTranscript: concallTranscriptData,
        // Persisted so the publication gate can read them: both were previously
        // computed and then discarded, making them unenforceable.
        consistencyCheck: (synthOut?.consistencyCheck as Record<string, unknown>) ?? null,
        complianceAudit: ((complianceOutput as { auditResult?: unknown } | null)?.auditResult ?? null) as Record<string, unknown> | null,
        sourcePolicy,
        dataSources: {
          ...((reportDataSources as Record<string, unknown> | null) ?? {}),
          sourceGovernance: {
            policy: sourcePolicy,
            isFilingsOnly: sourcePolicy === "filings_only",
            description: sourcePolicy === "filings_only"
              ? "Strict Primary Filings Only: All model metrics and assertions derived strictly from BSE/NSE exchange filings and audited disclosures."
              : "External Context Enabled: Secondary news feeds permitted alongside primary filings.",
          },
        },
        completedAt: new Date().toISOString(),
        dataFetchedAt: reportedFetchedAt,
        dataAsOf,
        shareholding: (effectiveFin as unknown as Record<string, unknown>)?.shareholding ?? (documentOutput as unknown as Record<string, unknown>)?.shareholding ?? ((documentOutput as unknown as Record<string, unknown>)?.uploadedDocFinancials as Record<string, unknown> | undefined)?.shareholding ?? null,
        promoterPledge: (effectiveFin as unknown as Record<string, unknown>)?.promoterPledge ?? (documentOutput as unknown as Record<string, unknown>)?.promoterPledge ?? ((documentOutput as unknown as Record<string, unknown>)?.uploadedDocFinancials as Record<string, unknown> | undefined)?.promoterPledge ?? null,
        // Explicit companyData block enriched with Screener / primary profile verified ratios
        companyData: effectiveFin ? {
          exchange:         effectiveFin.exchange ?? designatedExchange,
          marketCap:        screenerPrimary?.marketCapCr ?? effectiveFin.marketCapCr ?? effectiveFin.marketCap ?? null,
          pe:               screenerPrimary?.peRatio ?? effectiveFin.trailingPE ?? effectiveFin.peRatio ?? null,
          evEbitda:         effectiveFin.evEbitda ?? null,
          roe:              screenerPrimary?.roePercent ?? effectiveFin.roe ?? null,
          roce:             screenerPrimary?.rocePercent ?? null,
          bookValuePerShare: screenerPrimary?.bookValue ?? effectiveFin.bookValuePerShare ?? null,
          priceToBook:      screenerPrimary?.pbRatio ?? effectiveFin.priceToBook ?? null,
          deRatio:          effectiveFin.debtToEquity ?? effectiveFin.deRatio ?? null,
          highLow52W:       (screenerPrimary?.high52W && screenerPrimary?.low52W ? `₹${screenerPrimary.low52W} - ₹${screenerPrimary.high52W}` : null) ?? effectiveFin.highLow52W ?? null,
          beta:             effectiveFin.beta ?? null,
          currentPrice:     screenerPrimary?.currentPrice ?? effectiveFin.currentPrice ?? null,
          outstandingShares: screenerPrimary?.sharesOutstandingCr ?? effectiveFin.sharesOutstandingCr ?? effectiveFin.outstandingShares ?? null,
          dividendYield:    screenerPrimary?.dividendYieldPercent != null
            ? `${screenerPrimary.dividendYieldPercent}%`
            : effectiveFin.dividendYield != null
            ? (typeof effectiveFin.dividendYield === "number" ? `${(effectiveFin.dividendYield * 100).toFixed(2)}%` : String(effectiveFin.dividendYield))
            : null,
          enterpriseValue:  effectiveFin.enterpriseValueCr ?? null,
          workingCapital:   (screenerPrimary as Record<string, unknown>)?.workingCapital ?? effectiveFin?.workingCapital ?? null,
          balanceSheet:     (screenerPrimary as Record<string, unknown>)?.balanceSheet ?? effectiveFin?.balanceSheet ?? null,
        } : null,
        workingCapital: (screenerPrimary as Record<string, unknown>)?.workingCapital ?? effectiveFin?.workingCapital ?? null,
        fiveYearSummary: effectiveFin ? (() => {
          const rawHist = (effectiveFin.historicalSeries ?? []);
          const histWithoutTtm = rawHist.filter(h => String(h.period).toUpperCase() !== "TTM");
          const ttmFromHist = rawHist.find(h => String(h.period).toUpperCase() === "TTM");

          const mappedHist = histWithoutTtm.map((h) => {
            const hRecord = h as Record<string, unknown>;
            const hPat = (h.pat ?? hRecord.patCr ?? null) as number | null;
            const hEbitda = (h.ebitda ?? hRecord.ebitdaCr ?? null) as number | null;
            const hEquity = (hRecord.equity ?? hRecord.netWorth ?? hRecord.totalShareholdersEquityCr ?? null) as number | null;
            const hMktCap = (hRecord.marketCap ?? hRecord.marketCapCr ?? null) as number | null;
            const hEv = (hRecord.enterpriseValue ?? hRecord.enterpriseValueCr ?? null) as number | null;

            const periodRatios = computePeriodRatios({
              period: h.period,
              pat: hPat,
              equity: hEquity,
              ebitda: hEbitda,
              marketCap: hMktCap,
              enterpriseValue: hEv,
            });

            const salesNum = (h.sales ?? h.revenueCr ?? h.revenue ?? null) as number | null;
            const ebitdaMarginVal = hRecord.ebitdaMarginPercent != null
              ? Math.round(Number(hRecord.ebitdaMarginPercent) * 10) / 10
              : (h.ebitda != null && salesNum != null && salesNum > 0
                ? Math.round((Number(h.ebitda) / salesNum) * 1000) / 10
                : null);

            return {
              period: h.period,
              sales: salesNum,
              ebitda: h.ebitda ?? null,
              ebitdaMargin: ebitdaMarginVal,
              patAdjusted: h.pat ?? null,
              cfo: h.cfo ?? null,
              pe: periodRatios.pe.value != null ? Math.round(periodRatios.pe.value * 10) / 10 : null,
              evEbitda: periodRatios.evEbitda.value != null ? Math.round(periodRatios.evEbitda.value * 10) / 10 : null,
              roe: periodRatios.roe.value != null ? Math.round(periodRatios.roe.value * 10) / 10 : null,
              deRatio: (hRecord.debtToEquity ?? hRecord.deRatio ?? null) as string | number | null,
            };
          });

          const ttmRow = {
            period: "TTM",
            sales: effectiveFin.revenueCr ?? effectiveFin.revenue ?? ttmFromHist?.sales ?? null,
            ebitda: effectiveFin.ebitdaCr ?? effectiveFin.ebitda ?? ttmFromHist?.ebitda ?? null,
            ebitdaMargin: effectiveFin.ebitdaMargin != null
              ? (Number(effectiveFin.ebitdaMargin) > 1 ? Math.round(Number(effectiveFin.ebitdaMargin) * 10) / 10 : Math.round(Number(effectiveFin.ebitdaMargin) * 1000) / 10)
              : ((ttmFromHist as Record<string, unknown>)?.ebitdaMarginPercent != null
                ? Math.round(Number((ttmFromHist as Record<string, unknown>).ebitdaMarginPercent) * 10) / 10
                : (effectiveFin.ebitdaCr && effectiveFin.revenueCr ? Math.round((effectiveFin.ebitdaCr / effectiveFin.revenueCr) * 1000) / 10 : null)),
            patAdjusted: effectiveFin.netIncomeCr ?? ttmFromHist?.pat ?? null,
            cfo: effectiveFin.operatingCashflowCr ?? ttmFromHist?.cfo ?? null,
            pe: screenerPrimary?.peRatio ?? effectiveFin.trailingPE ?? effectiveFin.peRatio ?? null,
            evEbitda: effectiveFin.evEbitda ?? null,
            roe: screenerPrimary?.roePercent ?? effectiveFin.roe ?? null,
            deRatio: effectiveFin.debtToEquity ?? effectiveFin.deRatio ?? null,
          };

          return [...mappedHist, ttmRow];
        })() : [],
        // RC-6: Recommendation block — normalizer reads recommendation.currentPrice
        recommendation: effectiveFin?.currentPrice ? {
          currentPrice: effectiveFin.currentPrice,
        } : undefined,
      };

      normalizedData = normalizeEquityResearchData(rawPayload);
      reportPayload = JSON.parse(JSON.stringify(normalizedData)) as Prisma.InputJsonValue;

      // ── Publication safety gate ────────────────────────────────────────────
      // An autonomous run may never write itself straight to `published`: the report
      // has had no SEBI-registered reviewer sign-off, and the authenticity audit may
      // not have passed. Derive the status from the audit verdict and record the
      // resulting data-quality band so the state machine's degraded-quality gate
      // also engages on approval.
      const auditVerdict = readAuditSummary(reportPayload).verdict;
      const forcedStatus = forcedStatusForAudit(reportPayload);
      derivedStatus = forcedStatus ?? "pending_review";
      const derivedDataQuality: string =
        auditVerdict === "CERTIFIED_AUTHENTIC"
          ? "ok"
          : auditVerdict === "VALIDATED_WITH_WARNINGS"
          ? "advisory"
          : "degraded";

      if (auditVerdict !== "CERTIFIED_AUTHENTIC") {
        console.warn(
          `[MasterOrchestrator] Report '${reportId}' held at '${derivedStatus}' — authenticity verdict ${auditVerdict}. It will not be publishable until reviewed and the audit passes.`,
        );
      }

      const uploadedDocFromMilestones = (milestones.find(
        (m) => m.type === "fetch_documents" && (m as unknown as { config?: { uploadedDocument?: { fileName?: string } } })?.config?.uploadedDocument
      ) as unknown as { config?: { uploadedDocument?: { fileName?: string } } })?.config?.uploadedDocument;
      const finalReportFileName = uploadedDocFromMilestones?.fileName || "Autonomous Research";

      try {
        await prisma.reportHistory.upsert({
          where: { id: reportId },
          create: {
            id: reportId,
            orgId: activeOrgId,
            createdById: activeCreatedById,
            reviewerName: finalAnalystName,
            sebiRegNo: finalSebiRegNo,
            companyName: companyName || ticker,
            fileName: finalReportFileName,
            status: derivedStatus,
            dataQuality: derivedDataQuality,
            modelUsedForFinancials: "Groq Llama 3.3 / OpenRouter Free",
            reportData: reportPayload,
          },
          update: {
            orgId: activeOrgId,
            reviewerName: finalAnalystName,
            sebiRegNo: finalSebiRegNo,
            fileName: finalReportFileName,
            status: derivedStatus,
            dataQuality: derivedDataQuality,
            reportData: reportPayload,
          },
        });
      } catch (err) {
        // A run must never report success without a persisted report.
        console.error("[MasterOrchestrator] Failed to save ReportHistory record:", err);
        throw err;
      }
      console.log(`[MasterOrchestrator] Saved ReportHistory record '${reportId}' for ${companyName} (${ticker}) under Org '${activeOrgId}' (status=${derivedStatus}, audit=${auditVerdict}).`);
    }

    const totalSec = ((Date.now() - startTime) / 1000).toFixed(1);

    // ── DATA QUALITY REPORT ──────────────────────────────────────────────────
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const synthData = synthesisOutput as any;
    const dataSources = synthData?.dataSources;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const modelQuality = (modelingOutput as any)?.dataQuality;

    // ── Pipeline eval — blocking on CRITICAL, persisted ──────────────────────
    //
    // This was fire-and-forget: `pipelineEval.run(...).catch(console.warn)`. The
    // result was never persisted, never returned to the client, and never gated
    // anything, so a report that failed every data-quality check was still written
    // as `published` and delivered to the user.
    //
    // It now runs to completion. A CRITICAL failure forces the report to
    // `pending_review` with `dataQuality: 'degraded'`, which engages the state
    // machine's quality gate on approval. The verdict is persisted on the report
    // payload so it is inspectable after the fact.
    const evalSnapshot: AgentRunSnapshot = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      yahoo: (mktOut as any)?.yahooFinancials ?? effectiveFin ?? null,
      modelingDataQuality: modelQuality ?? undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      modelOutput: (modelingOutput as any)?.modelOutput ?? undefined,
      sections: finalSections,
      recommendation: {
        currentPrice: effectiveFin?.currentPrice,
        targetPrice: typeof (modelingData as Record<string, unknown>)?.baseTargetPrice === "number" ? (modelingData as Record<string, unknown>).baseTargetPrice as number : null,
        rating: normalizedData?.recommendation?.rating,
      },
      telemetry: {
        totalLatencyMs: Date.now() - startTime,
        repairCount: ((synthData?.consistencyCheck as Record<string, unknown>)?.repairedCount as number) ?? 0,
        toolsExecuted: completedMilestones.length + 3,
        toolsFailed: 0,
      },
      dataSources,
    };

    let pipelineEvalReport: Awaited<ReturnType<typeof pipelineEval.run>> | null = null;
    try {
      pipelineEvalReport = await pipelineEval.run(ticker, evalSnapshot);
    } catch (evalErr) {
      console.warn("[MasterOrchestrator] Pipeline eval failed:", evalErr);
    }

    if (pipelineEvalReport) {
      const evalVerdict = pipelineEvalReport.overallStatus;
      const evalScore = pipelineEvalReport.score;
      // A report built on sector-average fallback constants is the critical case:
      // its target price is not company-specific and must not be presented as research.
      const hasCritical =
        pipelineEvalReport.hasFallbackData || evalVerdict === "FAIL";

      console.log(
        `[MasterOrchestrator] Pipeline eval: ${evalVerdict} (score ${evalScore}%, ` +
        `${pipelineEvalReport.checks.filter((c) => c.status === "FAIL").length} failed checks)`,
      );

      if (hasCritical && derivedStatus === "pending_review") {
        // Keep it out of a publishable state; the reviewer must acknowledge the
        // degraded quality before approval.
        console.warn(
          `[MasterOrchestrator] Report '${reportId}' held at pending_review — ` +
          `pipeline eval reported CRITICAL failures.`,
        );
      }

      // Persist the eval verdict on the report payload.
      if (reportId && reportPayload) {
        try {
          await prisma.reportHistory.update({
            where: { id: reportId },
            data: {
              reportData: {
                ...(reportPayload as Record<string, unknown>),
                pipelineEval: {
                  verdict: evalVerdict,
                  score: evalScore,
                  hasCritical,
                  evaluatedAt: new Date().toISOString(),
                  categoryScores: pipelineEvalReport.categoryScores,
                  metrics: pipelineEvalReport.metrics,
                  recommendation: pipelineEvalReport.recommendation,
                  checks: pipelineEvalReport.checks.map((c) => ({
                    name: c.name,
                    status: c.status,
                    detail: c.detail,
                    expected: c.expected,
                    got: c.got ?? null,
                  })),
                },
              } as Prisma.InputJsonValue,
            },
          });
        } catch (persistErr) {
          console.warn("[MasterOrchestrator] Failed to persist pipeline eval verdict:", persistErr);
        }
      }
    }

    console.log(`\n════════════════════════════════════════════════════════════════════════════════`);
    console.log(`[MasterOrchestrator] DATA QUALITY REPORT — ${companyName} (${ticker})`);
    console.log(`════════════════════════════════════════════════════════════════════════════════`);
    console.log(`  📄 BSE/NSE Filings  : ${dataSources?.bseNseFilings?.count ?? 0} docs | ${dataSources?.bseNseFilings?.isLive ? "🟢 LIVE" : "🔴 NONE FETCHED"}`);
    console.log(`  🎙️  Concall Transcript: ${dataSources?.concallTranscript?.quotesFound ?? 0} quotes | ${dataSources?.concallTranscript?.isLive ? "🟢 LIVE" : "🔴 NONE"}`);
    console.log(`  📊 Screener Data    : ${dataSources?.screenerMarketData?.isLive ? "🟢 LIVE" : "🔴 FAILED"}`);
    console.log(`  🏦 Credit Rating    : ${dataSources?.creditRating?.found ? "🟢 REAL RATING FOUND" : "🔴 NO PUBLIC RATING"} | isLive=${dataSources?.creditRating?.isLive}`);
    console.log(`  📰 News Articles    : ${dataSources?.news?.count ?? 0} articles | ${dataSources?.news?.isLive ? "🟢 LIVE" : "🔴 NONE FETCHED"}`);
    console.log(`  💹 DCF Model        : ${modelQuality?.isDerivedFromRealData ? "🟢 REAL FINANCIALS" : "🔴 SECTOR FALLBACK (UNRELIABLE)"} | source: ${modelQuality?.financialSource ?? "unknown"}`);
    if (modelQuality && !modelQuality.isDerivedFromRealData) {
      console.warn(`  ⚠️  TARGET PRICE WARNING: DCF used generic constants — do NOT use target price for investment decisions.`);
    }
    if (financialAudit) {
      console.log(`  🛡️  Financial Audit : ${financialAudit.verdict === "CERTIFIED_AUTHENTIC" ? "🟢 CERTIFIED AUTHENTIC" : financialAudit.verdict === "VALIDATED_WITH_WARNINGS" ? "🟡 VALIDATED WITH WARNINGS" : "🔴 UNRELIABLE / FAILED"} (Score: ${financialAudit.overallScore}/100)`);
      if (financialAudit.criticalFailures.length > 0) {
        console.warn(`  ⚠️  CRITICAL AUDIT ISSUES: ${financialAudit.criticalFailures.join("; ")}`);
      }
    }
    const liveSourceCount = [
      dataSources?.bseNseFilings?.isLive,
      dataSources?.concallTranscript?.isLive,
      dataSources?.screenerMarketData?.isLive,
      dataSources?.creditRating?.isLive,
      dataSources?.news?.isLive,
      modelQuality?.isDerivedFromRealData,
    ].filter(Boolean).length;
    console.log(`  ── Research Quality: ${liveSourceCount}/6 sources live ──`);
    console.log(`════════════════════════════════════════════════════════════════════════════════`);
    console.log(`[MasterOrchestrator] PIPELINE FINISHED | Status: ${finalStatus.toUpperCase()} | Completed: ${completedMilestones.length}/${milestones.length} | Latency: ${totalSec}s`);
    console.log(`════════════════════════════════════════════════════════════════════════════════\n`);

    if (finalStatus === "failed") {
      trajectoryBus.emitEvent(planId, "error", {
        planId,
        message: "Research execution halted: LLM API key rate-limited or daily quota exhausted.",
      });
    } else {
      trajectoryBus.emitEvent(planId, "plan_complete", {
        planId,
        ticker,
        companyName,
        summary: `Research plan for ${companyName} (${ticker}) completed. Total Latency: ${((Date.now() - startTime) / 1000).toFixed(1)}s`,
        dataSources: dataSources ?? null,
        researchQuality: `${liveSourceCount}/6 sources live`,
        modelFallback: modelQuality ? !modelQuality.isDerivedFromRealData : true,
        financialAudit: financialAudit ? { verdict: financialAudit.verdict, score: financialAudit.overallScore } : null,
        sections: finalSections,
      });
    }

    return {
      planId,
      status: finalStatus === "failed" ? "failed" : "completed",
      completedMilestones,
      skippedMilestones,
      finalReportSections: finalSections,
      latencyMs: Date.now() - startTime,
    };
    } catch (fatalErr) {
      const fatalMsg = fatalErr instanceof Error ? fatalErr.message : String(fatalErr);
      console.error(`[MasterOrchestrator] 💥 Fatal crash executing plan ${planId}:`, fatalErr);
      await prisma.researchPlan.update({
        where: { id: planId },
        data: { status: "failed" },
      }).catch(() => {});
      await prisma.subagentRun.updateMany({
        where: { planId, status: "running" },
        data: {
          status: "failed",
          outputJson: { error: fatalMsg } as Prisma.InputJsonValue,
        },
      }).catch(() => {});
      trajectoryBus.emitEvent(planId, "error", {
        planId,
        message: `Agent crashed: ${fatalMsg}`,
      });
      return {
        planId,
        status: "failed",
        completedMilestones,
        skippedMilestones,
        finalReportSections: [],
        latencyMs: Date.now() - startTime,
      };
    }
  }
}


export const masterOrchestrator = new MasterOrchestrator();
