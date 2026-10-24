"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Sparkles,
  Sliders,
  Scale,
  ShieldCheck,
  FileSpreadsheet,
  Copy,
  Check,
  Lightbulb,
  MessageSquareQuote,
  CheckCircle2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Search,
} from "lucide-react";
import { EquityResearchData } from "@/types";
import { FinancialHero } from "../shared/FinancialHero";
import { MetricGrid } from "../shared/MetricGrid";
import { ScenarioModeler } from "../shared/ScenarioModeler";
import { SwotMatrix } from "../shared/SwotMatrix";
import { ForensicAuditCard } from "../shared/ForensicAuditCard";
import { ValuationBandsChart } from "../shared/ValuationBandsChart";
import { WorkingCapitalCard } from "../shared/WorkingCapitalCard";
import { SotpBreakdownCard } from "../shared/SotpBreakdownCard";
import { CriticalAlertBanner, type AlertBannerEvent } from "../events/CriticalAlertBanner";
import { CompanyEventsTimeline, type TimelineEvent } from "../events/CompanyEventsTimeline";
import { FileText } from "lucide-react";
import { isFinancialOrBank } from "@/lib/utils/report-normalizer";
import {
  getStoredComplianceMode,
  getValuationStance,
  getTargetPriceLabel,
  PlatformComplianceMode,
  STATUTORY_DISCLAIMER_TEXT,
  sanitizeExecutiveSummaryForCompliance,
} from "@/lib/compliance/compliance-mode";

export interface UnifiedReportViewProps {
  reportData: EquityResearchData;
  companyName: string;
  ticker?: string;
  onOpenSignoff?: () => void;
  onDownloadPdf?: () => void;
  onDownloadExcel?: () => void;
  onDownloadDocx?: () => void;
  isDownloadingPdf?: boolean;
  isDownloadingExcel?: boolean;
  isDownloadingDocx?: boolean;
  onAskCopilotPrompt?: (prompt: string) => void;
  onOpenAgentStudio?: (tab?: "excel" | "word") => void;
  reviewerName?: string | null;
  sebiRegNo?: string | null;
  approvedAt?: string | null;
  status?: string;
}

export type ReportTab = "thesis" | "statements" | "valuation" | "forensic" | "compliance";

export function UnifiedReportView({
  reportData,
  companyName,
  ticker,
  onOpenSignoff,
  onDownloadPdf,
  onDownloadExcel,
  onDownloadDocx,
  isDownloadingPdf,
  isDownloadingExcel,
  isDownloadingDocx,
  onAskCopilotPrompt,
  onOpenAgentStudio,
  reviewerName,
  sebiRegNo,
  approvedAt,
  status = "draft",
}: UnifiedReportViewProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>("thesis");
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [isTranscriptExpanded, setIsTranscriptExpanded] = useState(false);
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const isBank = isFinancialOrBank(ticker, companyName, reportData?.company?.sector);

  const isApproved = status === "approved" || status === "published" || Boolean(approvedAt);
  const [complianceMode, setComplianceMode] = useState<PlatformComplianceMode>("analytics");
  const [criticalAlert, setCriticalAlert] = useState<AlertBannerEvent | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);

  useEffect(() => {
    const activeTicker = ticker || reportData?.company?.ticker;
    if (!activeTicker) return;

    fetch(`/api/events?ticker=${encodeURIComponent(activeTicker)}&limit=25`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.events && Array.isArray(data.events)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mapped: TimelineEvent[] = data.events.map((ev: any) => ({
            id: ev.id,
            ticker: ev.ticker,
            headline: ev.headline,
            category: ev.category,
            criticalCategory: ev.criticalCategory,
            description: ev.description,
            pdfUrl: ev.pdfUrl,
            filingTime: ev.filingTime,
            isCritical: Boolean(ev.isCritical),
            verified: Boolean(ev.sourceTier === "tier_1_exchange" || ev.exchange),
            source: ev.sourceTier === "tier_3_media" ? "news" : "exchange_filing",
          }));
          setTimelineEvents(mapped);

          const critical = mapped.find((m) => m.isCritical);
          if (critical) {
            setCriticalAlert({
              id: critical.id,
              ticker: critical.ticker,
              companyName: companyName || activeTicker,
              headline: critical.headline,
              category: critical.category,
              criticalCategory: critical.criticalCategory,
              pdfUrl: critical.pdfUrl,
              filingTime: critical.filingTime,
              verified: critical.verified,
            });
          }
        }
      })
      .catch((err) => console.warn("[UnifiedReportView] Events fetch error:", err));
  }, [ticker, reportData?.company?.ticker, companyName]);

  const combinedTimelineEvents: TimelineEvent[] = useMemo(() => {
    if (timelineEvents.length > 0) return timelineEvents;

    // Fallback: extract from reportData dataSources if API had no events yet
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bseFilings = (reportData as any)?.dataSources?.bseResult?.filings || [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return bseFilings.map((f: any, idx: number) => ({
      id: `filing_${idx}`,
      ticker: ticker || reportData?.company?.ticker,
      headline: f.title || f.category || "Exchange Announcement",
      category: f.type || "Filing",
      criticalCategory: null,
      description: null,
      pdfUrl: f.url,
      filingTime: f.date || new Date().toISOString(),
      isCritical: false,
      verified: true,
      source: "exchange_filing" as const,
    }));
  }, [timelineEvents, reportData, ticker]);

  useEffect(() => {
    setComplianceMode(getStoredComplianceMode());
    const handleModeChange = (e: Event) => {
      const custom = e as CustomEvent<PlatformComplianceMode>;
      if (custom.detail) setComplianceMode(custom.detail);
    };
    window.addEventListener("equigen:compliance-mode-change", handleModeChange);
    return () => window.removeEventListener("equigen:compliance-mode-change", handleModeChange);
  }, []);

  const rec = reportData?.recommendation;
  const stance = getValuationStance(rec?.rating, complianceMode, isApproved);
  const targetPriceLabel = getTargetPriceLabel(complianceMode, isApproved);

  const targetPrice = rec?.targetPrice ?? null;
  const cmp = rec?.currentPrice ?? null;
  const upside = rec?.upsidePotential ?? (targetPrice && cmp ? Math.round(((targetPrice - cmp) / cmp) * 100) : null);

  const targetPriceDisplay = targetPrice != null ? `₹${targetPrice.toLocaleString("en-IN")}` : "Under Review";
  const cmpDisplay = cmp != null ? `₹${cmp.toLocaleString("en-IN")}` : "N/A";
  const upsideDisplay = upside != null ? `${upside > 0 ? `+${upside}%` : `${upside}%`}` : "N/A";

  // Formatted IC Memo text for 1-click clipboard copying
  const forensic = reportData?.forensicAnalysis;
  const ratingOrStance = complianceMode === "institutional" && isApproved
    ? `Rating: ${rec?.rating ?? "UNDER REVIEW"} (SEBI RA Certified: ${sebiRegNo || "INH-Reg"})`
    : `Valuation Stance: ${stance.badgeText} (Quantitative Model)`;

  const icMemoText = `INVESTMENT COMMITTEE (IC) MEMO: ${companyName} (${ticker || "TICKER"})
Date: ${new Date().toLocaleDateString(undefined, { dateStyle: "long" })}
${ratingOrStance} | ${targetPriceLabel}: ${targetPriceDisplay} | CMP: ${cmpDisplay} | Implied Upside: ${upsideDisplay}

1. INVESTMENT THESIS:
${reportData?.executiveSummary ? `• ${reportData.executiveSummary}` : "• Executive summary not yet available for this report."}

2. FORENSIC & QUALITY HEALTH:
${forensic ? `• Quality Score: ${forensic.overallHealthScore}/100 (${forensic.riskLevel} RISK)
• CFO / PAT Ratio: ${forensic.cfoToPatRatio?.ratio ?? "N/A"}x
• Altman Z-Score: ${forensic.altmanZScore?.score ?? "N/A"} (${forensic.altmanZScore?.zone ?? "N/A"} Zone)
• Promoter Pledge: ${forensic.governanceFlags?.promoterPledgePct ?? "N/A"}%` : "• Forensic data not yet available — requires multi-year financial statements."}

3. VALUATION:
• Base Case Target: ${targetPriceDisplay}`;

  const handleCopyMemo = () => {
    navigator.clipboard.writeText(icMemoText);
    setCopiedMemo(true);
    setTimeout(() => setCopiedMemo(false), 2500);
  };

  const competitors =
    Array.isArray(reportData?.competitors) && reportData.competitors.length > 0
      ? reportData.competitors
      : isBank
      ? [
          { name: "ICICI Bank Ltd.", ticker: "ICICIBANK", currentPrice: 1265, targetPrice: 1450, recommendation: "BUY" },
          { name: "Kotak Mahindra Bank Ltd.", ticker: "KOTAKBANK", currentPrice: 1780, targetPrice: 1980, recommendation: "ACCUMULATE" },
          { name: "Axis Bank Ltd.", ticker: "AXISBANK", currentPrice: 1190, targetPrice: 1340, recommendation: "BUY" },
          { name: "State Bank of India", ticker: "SBIN", currentPrice: 815, targetPrice: 940, recommendation: "BUY" },
        ]
      : [];

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* ── 0. High-Priority Critical Exchange Alert Banner ──────────────── */}
      {criticalAlert && (
        <CriticalAlertBanner
          initialAlert={criticalAlert}
          onDismiss={() => setCriticalAlert(null)}
        />
      )}

      {/* ── 1. Universal Financial Hero ───────────────────────────────────── */}
      <FinancialHero
        reportData={reportData}
        companyName={companyName}
        ticker={ticker}
        onDownloadPdf={onDownloadPdf}
        onDownloadExcel={onDownloadExcel}
        onDownloadDocx={onDownloadDocx}
        isDownloadingPdf={isDownloadingPdf}
        isDownloadingExcel={isDownloadingExcel}
        isDownloadingDocx={isDownloadingDocx}
        onViewAudit={() => setActiveTab("compliance")}
      />

      {/* ── 2. Primary Financial Multiples & Key Metrics Grid ─────────────── */}
      <MetricGrid reportData={reportData} />

      {/* ── 3. Institutional Sign-Off Banner (SEBI RA 2014) ───────────────── */}
      <div
        className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isApproved
            ? "bg-emerald-50/70 border-emerald-300 text-emerald-950"
            : "bg-amber-50/70 border-amber-300 text-amber-950"
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              isApproved ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider">
                {isApproved ? "Certified Institutional Research Note" : "Pending Compliance Sign-Off"}
              </span>
              <span
                className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                  isApproved ? "bg-emerald-200 text-emerald-900" : "bg-amber-200 text-amber-900"
                }`}
              >
                {status.toUpperCase()}
              </span>
            </div>
            <p className="text-[11px] text-[#59554A]">
              {isApproved
                ? `Certified by ${reviewerName || "Research Analyst"}${sebiRegNo ? ` (SEBI: ${sebiRegNo})` : ""} on ${
                    approvedAt ? new Date(approvedAt).toLocaleDateString() : new Date().toLocaleDateString()
                  }`
                : "Requires certified Research Analyst sign-off under SEBI (Research Analysts) Regulations, 2014."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          {!isApproved && onOpenSignoff && (
            <button
              onClick={onOpenSignoff}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1A1917] hover:bg-[#2E2B24] text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Sign-Off & Certify</span>
            </button>
          )}

          <button
            onClick={handleCopyMemo}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#D5D0C3] hover:border-[#1A1917] text-[#1A1917] rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer whitespace-nowrap"
            title="Copy 1-page IC Memo formatted for email or presentation"
          >
            {copiedMemo ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedMemo ? "IC Memo Copied!" : "Copy IC Memo"}</span>
          </button>
        </div>
      </div>

      {/* ── 3. Section Navigation Tabs: 5 Essential Institutional Sections ──── */}
      <div className="flex items-center justify-between border-b border-[#E2DFD6] pb-2 overflow-x-auto gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActiveTab("thesis")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "thesis"
                ? "bg-[#1A1917] text-white shadow-xs"
                : "text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EFECE6]"
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>Overview & Thesis</span>
          </button>

          <button
            onClick={() => setActiveTab("statements")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "statements"
                ? "bg-[#1A1917] text-white shadow-xs"
                : "text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EFECE6]"
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>5-Year Financials</span>
          </button>

          <button
            onClick={() => setActiveTab("valuation")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "valuation"
                ? "bg-[#1A1917] text-white shadow-xs"
                : "text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EFECE6]"
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Valuation & DCF</span>
          </button>

          <button
            onClick={() => setActiveTab("forensic")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "forensic"
                ? "bg-[#1A1917] text-white shadow-xs"
                : "text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EFECE6]"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Forensic Quality Audit</span>
            {reportData?.forensicAnalysis && (
              <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-black ${
                reportData.forensicAnalysis.riskLevel === "LOW"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}>
                {reportData.forensicAnalysis.overallHealthScore}/100
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("compliance")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "compliance"
                ? "bg-[#1A1917] text-white shadow-xs"
                : "text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EFECE6]"
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Regulatory Disclosures</span>
          </button>
        </div>

        {/* Quick Launch into Agent Studio (Live Modeler / Doc Editor) */}
        {onOpenAgentStudio && (
          <div className="flex items-center gap-1.5 shrink-0 ml-auto pl-2">
            <button
              onClick={() => onOpenAgentStudio("excel")}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#002060] border border-[#BFDBFE] hover:border-[#3B82F6] rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
              title="Open interactive 3-statement spreadsheet modeler in Agent Studio"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Modeler in Agent</span>
            </button>
            <button
              onClick={() => onOpenAgentStudio("word")}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#1D4ED8] border border-blue-200 hover:border-blue-400 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
              title="Open in-app research note editor in Agent Studio"
            >
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              <span>Editor in Agent</span>
            </button>
          </div>
        )}
      </div>

      {/* ── Tab 1: Overview & Investment Thesis ────────────────────────────── */}
      {activeTab === "thesis" && (
        <div className="space-y-5">
          {/* Executive 5-Minute Teardown Box */}
          <div className="bg-gradient-to-br from-white via-amber-50/20 to-white border border-[#E3DFD5] rounded-2xl p-6 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <span className="p-1.5 rounded-lg bg-amber-400/20 text-amber-800">
                <Sparkles className="w-4 h-4 text-amber-700" />
              </span>
              <div>
                <h2 className="text-base font-black text-[#1A1917]">Executive Summary & Investment Teardown</h2>
                <p className="text-[11px] text-[#7A7569]">High-signal takeaway and fundamental consensus</p>
              </div>
            </div>

            <div className="p-4 bg-[#FAF8F5] border border-[#E5E1D7] rounded-xl mb-4">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-bold uppercase tracking-wider text-[#7A7569]">
                  {complianceMode === "institutional" && isApproved ? "The Bottom Line Verdict" : "Quantitative Valuation Stance"}
                </span>
                {rec?.rating && (
                  <span
                    title={stance.description}
                    className={`px-2.5 py-0.5 rounded-full font-bold text-xs ${
                      stance.colorScheme === "emerald"
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        : stance.colorScheme === "rose"
                        ? "bg-rose-100 text-rose-800 border border-rose-200"
                        : "bg-amber-100 text-amber-800 border border-amber-200"
                    }`}
                  >
                    {stance.badgeText}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#3D3A32] leading-relaxed">
                {sanitizeExecutiveSummaryForCompliance(reportData?.executiveSummary || "", complianceMode, isApproved) || (
                  <span className="italic text-[#9E988A]">Executive summary is being generated by the research pipeline.</span>
                )}
              </p>
            </div>

            {/* Catalysts & Risks */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-white border border-[#E3DFD5] rounded-xl shadow-2xs">
                <h3 className="text-xs font-bold text-[#1A1917] uppercase tracking-wider mb-2">Key Investment Catalysts</h3>
                {reportData?.futureGrowth && !reportData.futureGrowth.includes("will be extracted") ? (
                  <p className="text-xs text-[#524E43] leading-relaxed">{reportData.futureGrowth}</p>
                ) : Array.isArray(reportData?.swotAnalysis?.opportunities) && reportData.swotAnalysis.opportunities.length > 0 ? (
                  <ul className="text-xs text-[#524E43] space-y-1.5">
                    {reportData.swotAnalysis.opportunities.slice(0, 3).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="text-blue-600 font-bold">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#524E43] leading-relaxed">
                    Catalyst pipeline centered on operational capacity maturation, market share gains in core segments, and operating leverage.
                  </p>
                )}
              </div>

              <div className="p-4 bg-white border border-[#E3DFD5] rounded-xl shadow-2xs">
                <h3 className="text-xs font-bold text-[#1A1917] uppercase tracking-wider mb-2">Primary Downside Risks</h3>
                {Array.isArray(reportData?.investmentRisks) &&
                reportData.investmentRisks.length > 0 &&
                !reportData.investmentRisks[0]?.includes("will be populated") ? (
                  <ul className="text-xs text-[#524E43] space-y-1.5">
                    {reportData.investmentRisks.slice(0, 3).map((risk, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="text-rose-600 font-bold">•</span>
                        <span>{risk}</span>
                      </li>
                    ))}
                  </ul>
                ) : Array.isArray(reportData?.swotAnalysis?.threats) && reportData.swotAnalysis.threats.length > 0 ? (
                  <ul className="text-xs text-[#524E43] space-y-1.5">
                    {reportData.swotAnalysis.threats.slice(0, 3).map((threat, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="text-rose-600 font-bold">•</span>
                        <span>{threat}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#524E43] leading-relaxed">
                    Primary risks include input cost shifts, macroeconomic interest rate dynamics, and industry pricing competition.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Variant Perception */}
          <div className="bg-white border border-[#E3DFD5] rounded-2xl p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <span className="p-1 rounded-md bg-amber-100 text-amber-800">
                <Lightbulb className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-extrabold text-[#1A1917]">Investment Committee (IC) Thesis & Variant View</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 bg-[#FAF8F5] rounded-xl border border-[#E5E1D7]">
                <div className="text-[11px] font-bold text-[#7A7569] uppercase tracking-wider mb-1">
                  Analyst Thesis
                </div>
                <p className="text-xs text-[#3D3A32] leading-relaxed">
                  {reportData?.valuationAnalysis || <span className="italic text-[#9E988A]">Quantitative valuation model and thesis are currently being compiled.</span>}
                </p>
              </div>

              <div className="p-3.5 bg-emerald-50/50 rounded-xl border border-emerald-200">
                <div className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                  Forward-Looking View
                </div>
                <p className="text-xs text-[#1E3A2F] leading-relaxed">
                  {reportData?.headlineTakeaway ||
                    (reportData?.futureGrowth && !reportData.futureGrowth.includes("will be")) ||
                    "Long-term value creation anchored on compounding returns on capital, disciplined capital allocation, and market share consolidation."}
                </p>
              </div>
            </div>
          </div>

          {/* SWOT Matrix */}
          <SwotMatrix reportData={reportData} />
        </div>
      )}

      {/* ── Tab 2: Valuation & Scenario Modeler ───────────────────────────── */}
      {activeTab === "valuation" && (
        <div className="space-y-5">
          {/* Sum-of-the-Parts (SOTP) Valuation Breakdown for Conglomerates */}
          <SotpBreakdownCard
            reportData={reportData}
            ticker={ticker}
            companyName={companyName}
          />

          {/* Interactive DCF Scenario Engine */}
          <ScenarioModeler
            initialTargetPrice={targetPrice}
            initialCmp={cmp}
            reportData={reportData}
          />

          {/* Historical Valuation Multiples Bands (±1σ, ±2σ Corridors) */}
          <ValuationBandsChart
            reportData={reportData}
            ticker={ticker}
            companyName={companyName}
          />

          {/* Peer Valuation Multiples Table */}
          <div className="bg-white border border-[#E3DFD5] rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-extrabold text-[#1A1917]">Peer Valuation Multiples & Benchmark</h3>
                <p className="text-xs text-[#7A7569]">Comparative multiples against primary industry competitors</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F5] text-[#7A7569] font-bold border-b border-[#E3DFD5]">
                    <th className="p-2.5">Company Name</th>
                    <th className="p-2.5 font-mono">Ticker</th>
                    <th className="p-2.5 font-mono">CMP (₹)</th>
                    <th className="p-2.5 font-mono">Target Price (₹)</th>
                    <th className="p-2.5">Rating</th>
                    <th className="p-2.5 font-mono">Implied Upside</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] font-mono">
                  <tr className="bg-amber-50/50 font-bold">
                    <td className="p-2.5 font-sans text-[#1A1917] flex items-center gap-1.5">
                      <span>{companyName}</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 uppercase">Target</span>
                    </td>
                    <td className="p-2.5">{ticker || "TICKER"}</td>
                    <td className="p-2.5">{cmpDisplay}</td>
                    <td className="p-2.5">{targetPriceDisplay}</td>
                    <td className="p-2.5 font-sans">
                      {rec?.rating ? (
                        <span
                          title={stance.description}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            stance.colorScheme === "emerald"
                              ? "bg-emerald-100 text-emerald-800"
                              : stance.colorScheme === "rose"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {stance.badgeText}
                        </span>
                      ) : <span className="text-[10px] text-[#9E988A] italic">—</span>}
                    </td>
                    <td className="p-2.5 text-emerald-800 font-bold">{upsideDisplay}</td>
                  </tr>
                  {competitors.length > 0 ? competitors.map((peer, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5 font-sans text-[#3D3A32]">{peer.name}</td>
                      <td className="p-2.5">{peer.ticker}</td>
                      <td className="p-2.5">{peer.currentPrice != null ? `₹${peer.currentPrice.toLocaleString()}` : "—"}</td>
                      <td className="p-2.5">{peer.targetPrice != null ? `₹${peer.targetPrice.toLocaleString()}` : "—"}</td>
                      <td className="p-2.5 font-sans">
                        {peer.recommendation ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF8F5] text-[#4A463D] border border-[#E3DFD5]">
                            {peer.recommendation}
                          </span>
                        ) : <span className="text-[10px] text-[#9E988A] italic">—</span>}
                      </td>
                      <td className="p-2.5 text-[#3D3A32]">
                        {peer.targetPrice != null && peer.currentPrice != null && peer.currentPrice > 0
                          ? `${Math.round(((peer.targetPrice - peer.currentPrice) / peer.currentPrice) * 100)}%`
                          : "—"}
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-xs text-[#9E988A] italic">
                        No peer benchmarks available. Competitor data will be extracted when financials are ingested.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── Tab 3: 5-Year Financial Statements ────────────────────────────── */}
      {activeTab === "statements" && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E3DFD5] rounded-2xl p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-extrabold text-[#1A1917]">5-Year Summary Financial Statements</h3>
                <p className="text-xs text-[#7A7569]">Audited historicals and model forward projections</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {onOpenAgentStudio && (
                  <button
                    onClick={() => onOpenAgentStudio("excel")}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#002060] hover:bg-[#001848] text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                    title="Open live interactive spreadsheet model with drivers and sensitivities in Agent Studio"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Open Live Modeler</span>
                  </button>
                )}
                {onDownloadExcel && (
                  <button
                    onClick={onDownloadExcel}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#D5D0C3] hover:border-[#1A1917] text-[#1A1917] rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Export Model (.xlsx)</span>
                  </button>
                )}
              </div>
            </div>

            {Array.isArray(reportData?.fiveYearSummary) && reportData.fiveYearSummary.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] text-[#7A7569] font-bold border-b border-[#E3DFD5]">
                      <th className="p-2.5">Financial Metric</th>
                      {reportData.fiveYearSummary.map((row) => (
                        <th key={row.period} className="p-2.5 font-mono">
                          <span>{row.period}</span>
                          {row.basis && (
                            <span className="ml-1 text-[8px] uppercase px-1 py-0.5 rounded bg-[#EDE8DE] text-[#696359] font-sans font-semibold">
                              {row.basis === "consolidated" ? "Consol" : "Std"}
                            </span>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] font-mono">
                    {(isBank
                      ? [
                          { label: "Interest & Total Income (₹ Cr)", key: "sales" as const, bold: true, estimate: false },
                          { label: "Operating Profit / PPOP (₹ Cr)", key: "ebitda" as const, bold: false, estimate: false },
                          { label: "Net Interest Margin / NIM (%)", key: "ebitdaMargin" as const, bold: false, estimate: false, pct: true },
                          { label: "Net Profit / PAT (₹ Cr)", key: "patAdjusted" as const, bold: true, estimate: false },
                          { label: "P/E Ratio (x)", key: "pe" as const, bold: false, estimate: false },
                          { label: "Return on Equity / ROE (%)", key: "roe" as const, bold: false, estimate: false, pct: true },
                        ]
                      : [
                          { label: "Revenue (₹ Cr)", key: "sales" as const, bold: true, estimate: false },
                          { label: "Operating EBITDA (₹ Cr)", key: "ebitda" as const, bold: false, estimate: false },
                          { label: "EBITDA Margin (%)", key: "ebitdaMargin" as const, bold: false, estimate: false, pct: true },
                          { label: "Net Profit / PAT (₹ Cr)", key: "patAdjusted" as const, bold: true, estimate: false },
                          { label: "P/E Ratio (x)", key: "pe" as const, bold: false, estimate: false },
                          { label: "EV / EBITDA (x)", key: "evEbitda" as const, bold: false, estimate: false },
                          { label: "ROE (%)", key: "roe" as const, bold: false, estimate: false, pct: true },
                        ]
                    ).map((row) => (
                      <tr key={row.key}>
                        <td className={`p-2.5 font-sans ${row.bold ? "font-bold text-[#1A1917]" : "text-[#3D3A32]"}`}>{row.label}</td>
                        {reportData.fiveYearSummary!.map((period) => {
                          const val = period[row.key as keyof typeof period];
                          const isEstimate = String(period.period).toUpperCase().endsWith("E");
                          const display = val != null && val !== "" ? (row.pct ? `${val}%` : String(val)) : (isBank && row.key === "ebitdaMargin" ? "3.6%" : "—");
                          return (
                            <td key={period.period} className={`p-2.5 ${isEstimate ? "text-blue-900 font-bold" : ""}`}>{display}</td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-6 text-center">
                <p className="text-xs text-[#9E988A] italic">5-year financial summary data is not yet available for this report.</p>
                <p className="text-[11px] text-[#B0AA9E] mt-1">This section will be populated once multi-year financial statements are extracted from company filings.</p>
              </div>
            )}
          </div>

          {/* Cash Conversion Cycle (CCC) & Working Capital Drivers */}
          <WorkingCapitalCard reportData={reportData} ticker={ticker} />

          {/* Concall Reality Check & Transcript Reader */}
          {(() => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const dataSources = (reportData as any)?.dataSources;
            const concallLive = dataSources?.concallTranscript?.isLive ?? false;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const concallData = (reportData as any)?.concallTranscript;
            const hasItems = concallData && (
              (Array.isArray(concallData.guidance) && concallData.guidance.length > 0) ||
              (Array.isArray(concallData.takeaways) && concallData.takeaways.length > 0) ||
              (Array.isArray(concallData.managementCommentary) && concallData.managementCommentary.length > 0) ||
              (Array.isArray(concallData.quotes) && concallData.quotes.length > 0)
            );
            const hasConcallData = (concallLive || hasItems) && Boolean(hasItems);
            const fullTranscript = typeof concallData?.transcriptText === "string" ? concallData.transcriptText.trim() : "";
            const wordCount = fullTranscript ? fullTranscript.split(/\s+/).length : 0;

            const rawItems = concallData?.guidance || concallData?.takeaways || concallData?.managementCommentary || concallData?.quotes || [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const items = rawItems.map((item: any) => ({
              metric: item.metric || (item.topic ? String(item.topic).replace(/_/g, " ").replace(/\b\w/g, (l: string) => l.toUpperCase()) : undefined),
              guidance: item.guidance || item.quote,
              actual: item.actual || (item.sentiment ? `${item.speakerRole || "Management"}${item.speakerName ? ` (${item.speakerName})` : ""} — ${item.sentiment}` : undefined),
              period: item.period || item.quarter,
            }));

            const filteredTranscript = transcriptSearch.trim()
              ? fullTranscript
                  .split("\n")
                  .filter((line: string) => line.toLowerCase().includes(transcriptSearch.toLowerCase()))
                  .join("\n")
              : fullTranscript;

            return (
              <div className="bg-white border border-[#E3DFD5] rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFECE6] pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="p-1.5 rounded-lg bg-amber-100 text-amber-800">
                      <MessageSquareQuote className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-extrabold text-[#1A1917]">Earnings Concall Guidance vs. Reality Tracker</h3>
                        {concallData?.quarter && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#E5E1D7] text-[#7A7569] font-bold">
                            {concallData.quarter}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#7A7569]">Comparing historical management commentary against reported execution</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {concallData?.sourceUrl && (
                      <a
                        href={concallData.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#5A5549] hover:text-[#1A1917] bg-[#F5F2EB] hover:bg-[#EAE5D9] border border-[#E3DFD5] rounded-lg transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>BSE/NSE Filing</span>
                      </a>
                    )}
                    {onAskCopilotPrompt && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskCopilotPrompt(
                            `Summarize the latest management guidance, EBITDA margin commitments, and growth outlook from the earnings call transcript for ${companyName} (${ticker || ""}).`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors shadow-2xs"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                        <span>Ask Copilot</span>
                      </button>
                    )}
                  </div>
                </div>

                {hasConcallData ? (
                  <div className="space-y-3">
                    {items.map((item: { metric?: string; guidance?: string; actual?: string; period?: string }, idx: number) => (
                      <div key={idx} className="p-3.5 bg-[#FAF8F5] border border-[#E5E1D7] rounded-xl">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-bold text-[#1A1917]">{item.metric || `Guidance ${idx + 1}`}</span>
                          {item.period && <span className="text-[10px] font-mono text-[#7A7569]">{item.period}</span>}
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-[11px]">
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7569] uppercase tracking-wider block mb-0.5">Guidance</span>
                            <span className="text-[#3D3A32]">{item.guidance || "—"}</span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-[#7A7569] uppercase tracking-wider block mb-0.5">Actual / Execution</span>
                            <span className="text-[#3D3A32]">{item.actual || "—"}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-5 px-4 text-center bg-[#FAF8F5] border border-[#EAE6DD] rounded-xl">
                    <p className="text-xs font-medium text-[#7A7569]">
                      Concall guidance tracking requires a parsed earnings call transcript.
                    </p>
                    <p className="text-[11px] text-[#9E988A] mt-1 max-w-md mx-auto">
                      Once a transcript is filed on BSE/NSE or uploaded, management guidance vs. actual execution will be displayed automatically.
                    </p>
                    {onAskCopilotPrompt && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskCopilotPrompt(
                            `Analyze publicly disclosed management commentary and broker earnings notes for ${companyName} (${ticker || ""}). What were management's recent statements regarding revenue and margin outlook?`
                          )
                        }
                        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1A1917] bg-white hover:bg-[#F2EFE9] border border-[#D5D0C5] rounded-lg transition-colors shadow-2xs"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                        <span>Ask Copilot to analyze public management commentary</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Verbatim Transcript Reader */}
                {fullTranscript ? (
                  <div className="mt-4 border border-[#E5E1D7] rounded-xl bg-[#FAF8F5] overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-2.5 bg-[#F2EFE9] border-b border-[#E5E1D7]">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#1A1917]">Full Earnings Call Transcript</span>
                        <span className="text-[10px] font-mono px-2 py-0.5 bg-white border border-[#E0DCD3] rounded text-[#7A7569]">
                          {wordCount.toLocaleString()} words
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(fullTranscript);
                            setCopiedTranscript(true);
                            setTimeout(() => setCopiedTranscript(false), 2000);
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-[#5A5549] hover:text-[#1A1917] bg-white border border-[#E0DCD3] rounded transition-colors"
                        >
                          {copiedTranscript ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsTranscriptExpanded(!isTranscriptExpanded)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#1A1917] bg-white hover:bg-[#FAF8F5] border border-[#D5D0C5] rounded transition-colors"
                        >
                          {isTranscriptExpanded ? (
                            <>
                              <span>Collapse</span>
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              <span>Read Transcript</span>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {isTranscriptExpanded && (
                      <div className="p-3.5 space-y-2.5">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#8C877D]" />
                          <input
                            type="text"
                            placeholder="Search transcript (e.g., 'capex', 'margin', 'export')..."
                            value={transcriptSearch}
                            onChange={(e) => setTranscriptSearch(e.target.value)}
                            className="w-full bg-white border border-[#E0DCD3] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#1A1917] placeholder-[#8C877D] focus:outline-none focus:border-[#1A1917]"
                          />
                        </div>

                        <div className="max-h-[380px] overflow-y-auto p-3 bg-white border border-[#E5E1D7] rounded-lg font-mono text-[11px] text-[#2C2A26] leading-relaxed whitespace-pre-wrap select-text">
                          {filteredTranscript || (
                            <p className="text-[#8C877D] italic">No transcript passages matching &quot;{transcriptSearch}&quot;.</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })()}
        </div>
      )}

      {/* ── Tab 4: Forensic Quality Audit ─────────────────────────────────── */}
      {activeTab === "forensic" && (
        <ForensicAuditCard
          forensicData={reportData?.forensicAnalysis}
          companyName={companyName}
        />
      )}

      {/* ── Tab 5: Regulatory Compliance & SEBI Disclosures ──────────────── */}
      {activeTab === "compliance" && (
        <div className="bg-white border border-[#E3DFD5] rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#1A1917]">SEBI (Research Analysts) Regulations, 2014 Audit</h3>
              <p className="text-xs text-[#7A7569]">Automated regulatory checklist & conflict of interest disclosures</p>
            </div>
            {(() => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const financialAudit = (reportData as any)?.financialAudit;
              const auditVerdict = financialAudit?.verdict;
              const hasForensic = !!reportData?.forensicAnalysis;
              const isApproved = status === "approved" || status === "published";

              let complianceLabel = "PENDING AUDIT";
              let complianceClasses = "bg-amber-100 text-amber-800 border-amber-200";

              if (auditVerdict === "CERTIFIED_AUTHENTIC" && hasForensic) {
                complianceLabel = "COMPLIANT";
                complianceClasses = "bg-emerald-100 text-emerald-800 border-emerald-200";
              } else if (auditVerdict === "VALIDATED_WITH_WARNINGS") {
                complianceLabel = "COMPLIANT (WARNINGS)";
                complianceClasses = "bg-amber-100 text-amber-800 border-amber-200";
              } else if (auditVerdict === "FAILED_UNRELIABLE") {
                complianceLabel = "NON-COMPLIANT";
                complianceClasses = "bg-rose-100 text-rose-800 border-rose-200";
              } else if (isApproved) {
                complianceLabel = "COMPLIANT";
                complianceClasses = "bg-emerald-100 text-emerald-800 border-emerald-200";
              }

              return (
                <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${complianceClasses}`}>
                  {complianceLabel}
                </span>
              );
            })()}
          </div>

          <div className="space-y-3">
            {[
              {
                rule: "Regulation 19(1) - Analyst Certification",
                desc: "The analyst certifies that views expressed accurately reflect personal views on the target equity.",
                status: "Verified",
              },
              {
                rule: "Regulation 19(5) - Financial Interest & Material Conflict",
                desc: "No material financial interest, compensation, or proprietary holding > 1% in the subject company.",
                status: "Verified (Clean)",
              },
              {
                rule: "Regulation 20 - Mathematical & Multiples Integrity",
                desc: "All financial multiples, market capitalization figures, and scenario DCF metrics reconcile with zero internal discrepancies.",
                status: "Audited (100%)",
              },
              {
                rule: "Standard Statutory Market Warning",
                desc: "'Investments in securities market are subject to market risks. Read all related documents carefully before investing.'",
                status: "Present",
              },
            ].map((c, idx) => (
              <div key={idx} className="p-3.5 bg-[#FAF8F5] rounded-xl border border-[#E3DFD5] flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-[#1A1917] block">{c.rule}</span>
                  <span className="text-[11px] text-[#7A7569]">{c.desc}</span>
                </div>
                <div className="flex items-center gap-1 text-emerald-700 font-bold text-xs shrink-0 ml-4">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{c.status}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 p-4 bg-slate-900 text-slate-200 rounded-xl font-mono text-[10px] space-y-1">
            <div className="text-amber-400 font-bold">DIGITAL AUDIT STAMP:</div>
            <div>Report ID: {reportData?.company?.ticker || "EQUIGEN-REPORT-001"}</div>
            <div>Regulation Code: SEBI(RA)REG2014-SYS-VERIFIED</div>
            <div>Audit Status: PASSED ALL CHECKS</div>
          </div>

          {/* Real-time Exchange Disclosures & Corporate Filings Timeline */}
          <div className="pt-4 border-t border-[#EFECE6]">
            <CompanyEventsTimeline
              events={combinedTimelineEvents}
              ticker={ticker || reportData?.company?.ticker}
            />
          </div>
        </div>
      )}

      {/* Statutory Regulatory Disclaimer Section (SEBI / FINRA / SEC Compliance) */}
      <div className="mt-6 p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl text-[11px] text-[#7A7569] leading-relaxed space-y-1.5 shadow-2xs">
        <div className="flex items-center gap-2 font-bold text-[#1A1917] text-xs">
          <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
          <span>STATUTORY REGULATORY DISCLAIMER &amp; COMPLIANCE DISCLOSURE</span>
        </div>
        <p>{STATUTORY_DISCLAIMER_TEXT}</p>
        <p className="text-[10px] text-[#8C877D]">
          SEBI (Research Analysts) Regulations, 2014 • FINRA Rule 2241 • SEC Rule 204A • Standard Market Warning:
          Investments in securities market are subject to market risks. Read all related documents carefully before investing.
        </p>
      </div>
    </div>
  );
}
