"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import { assessMarketFreshness } from "@/lib/market/india-trading-calendar";
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  ChevronDown,
  AlertTriangle,
  AlertCircle,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { EquityResearchData } from "@/types";
import {
  getStoredComplianceMode,
  setStoredComplianceMode,
  getValuationStance,
  getTargetPriceLabel,
  PlatformComplianceMode,
} from "@/lib/compliance/compliance-mode";

interface FinancialHeroProps {
  reportData: EquityResearchData;
  companyName: string;
  ticker?: string;
  onDownloadPdf?: () => void;
  onDownloadExcel?: () => void;
  onDownloadDocx?: () => void;
  isDownloadingPdf?: boolean;
  isDownloadingExcel?: boolean;
  isDownloadingDocx?: boolean;
  onViewAudit?: () => void;
}

// Module-level client-side quote cache for instant zero-latency report hydration
interface ClientQuoteData {
  currentPrice?: number | null;
  change1D?: number | null;
  marketCapCr?: number | null;
  trailingPE?: number | null;
  fetchedAt?: string | null;
  exchange?: string;
}

interface ClientQuoteCacheEntry {
  data: ClientQuoteData;
  cachedAt: number;
}

const clientQuoteCache = new Map<string, ClientQuoteCacheEntry>();

export function FinancialHero({
  reportData,
  companyName,
  ticker,
  onDownloadPdf,
  onDownloadExcel,
  onDownloadDocx,
  isDownloadingPdf,
  isDownloadingExcel,
  isDownloadingDocx,
  onViewAudit,
}: FinancialHeroProps) {
  const [isDownloadOpen, setIsDownloadOpen] = useState(false);
  const downloadRef = useRef<HTMLDivElement>(null);

  // Live Market Quote Hydration (refreshes live on report load with SWR)
  const [liveQuote, setLiveQuote] = useState<ClientQuoteData | null>(null);
  const [isLiveHydrated, setIsLiveHydrated] = useState(false);
  const [isRefreshingQuote, setIsRefreshingQuote] = useState(false);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (downloadRef.current && !downloadRef.current.contains(event.target as Node)) {
        setIsDownloadOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const meta = reportData?.company;
  const rec = reportData?.recommendation;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const modelingData = (reportData as any)?.modelingData;

  const displayTicker = ticker || meta?.ticker || "TICKER";
  const displayRating = rec?.rating || null;
  const cmp = rec?.currentPrice ?? null;
  const targetPrice = rec?.targetPrice;

  // Regulatory Compliance Mode (Institutional SEBI RA vs Quantitative Analytics)
  const [complianceMode, setComplianceMode] = useState<PlatformComplianceMode>("analytics");

  useEffect(() => {
    setComplianceMode(getStoredComplianceMode());
    const handleModeChange = (e: Event) => {
      const custom = e as CustomEvent<PlatformComplianceMode>;
      if (custom.detail) setComplianceMode(custom.detail);
    };
    window.addEventListener("equigen:compliance-mode-change", handleModeChange);
    return () => window.removeEventListener("equigen:compliance-mode-change", handleModeChange);
  }, []);

  const rawReportRecord = reportData as unknown as Record<string, unknown> | null;
  const isApproved =
    rawReportRecord?.status === "approved" ||
    rawReportRecord?.status === "published" ||
    Boolean(rawReportRecord?.approvedAt);

  const stance = getValuationStance(displayRating, complianceMode, isApproved);
  const targetPriceLabel = getTargetPriceLabel(complianceMode, isApproved);

  // Hydrate live quote from exchange on load with client SWR caching
  const fetchLiveQuote = React.useCallback(async (forceRefresh = false) => {
    const activeTicker = ticker || meta?.ticker;
    if (!activeTicker || activeTicker === "TICKER") return;

    const rawAny = reportData as unknown as Record<string, unknown> | null;
    const exchange =
      (meta as unknown as Record<string, unknown> | undefined)?.exchange ||
      (rawAny?.companyData && (rawAny.companyData as Record<string, unknown>).exchange) ||
      "NSE";
    const cacheKey = `${activeTicker}:${exchange}`;
    const now = Date.now();

    // 1. Instant in-memory cache check
    const memCached = clientQuoteCache.get(cacheKey);
    const isFresh = memCached && now - memCached.cachedAt < 30_000;

    if (memCached && !forceRefresh) {
      setLiveQuote(memCached.data);
      setIsLiveHydrated(true);
      if (isFresh) return; // completely fresh, skip network hop
    }

    // 2. Persistent sessionStorage check for zero-flicker reloads
    if (!memCached && !forceRefresh && typeof window !== "undefined") {
      try {
        const stored = sessionStorage.getItem(`equigen_quote_${cacheKey}`);
        if (stored) {
          const parsed: ClientQuoteCacheEntry = JSON.parse(stored);
          if (parsed && parsed.data && now - parsed.cachedAt < 60_000) {
            setLiveQuote(parsed.data);
            setIsLiveHydrated(true);
            clientQuoteCache.set(cacheKey, parsed);
            if (now - parsed.cachedAt < 30_000) return;
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    if (forceRefresh) setIsRefreshingQuote(true);

    try {
      const url = `/api/market/quote?ticker=${encodeURIComponent(activeTicker)}&exchange=${encodeURIComponent(String(exchange))}${forceRefresh ? "&refresh=true" : ""}`;
      const res = await fetch(url);
      if (res.ok) {
        const data: ClientQuoteData = await res.json();
        if (data && typeof data.currentPrice === "number" && data.currentPrice > 0) {
          setLiveQuote(data);
          setIsLiveHydrated(true);
          const entry = { data, cachedAt: Date.now() };
          clientQuoteCache.set(cacheKey, entry);
          if (typeof window !== "undefined") {
            try {
              sessionStorage.setItem(`equigen_quote_${cacheKey}`, JSON.stringify(entry));
            } catch {
              // ignore
            }
          }
        }
      }
    } catch {
      // graceful offline fallback: keep static report numbers
    } finally {
      setIsRefreshingQuote(false);
    }
  }, [ticker, meta, reportData]);

  useEffect(() => {
    fetchLiveQuote(false);
  }, [fetchLiveQuote]);

  // Compute live-hydrated price and recalculate implied upside
  const effectiveCmp = liveQuote?.currentPrice ?? cmp;
  const effectiveChange1D = liveQuote?.change1D !== undefined ? liveQuote?.change1D : null;
  const effectiveUpside = targetPrice && effectiveCmp && effectiveCmp > 0
    ? Math.round(((targetPrice - effectiveCmp) / effectiveCmp) * 100)
    : rec?.upsidePotential;

  const isPositiveUpside = (effectiveUpside ?? 0) >= 0;

  // 1-Day Price Change (if available from market feeds or performance history)
  const rawRecord = reportData as unknown as Record<string, unknown> | null;
  const recRecord = rec as unknown as Record<string, unknown> | null;
  const companyRecord = (reportData?.companyData as Record<string, unknown> | null) ?? null;
  const change1D =
    effectiveChange1D !== null
      ? effectiveChange1D
      : typeof rawRecord?.change1D === "number"
      ? (rawRecord.change1D as number)
      : typeof recRecord?.change1D === "number"
      ? (recRecord.change1D as number)
      : typeof companyRecord?.change1D === "number"
      ? (companyRecord.change1D as number)
      : null;

  const marketRecord = (rawRecord?.marketData as Record<string, unknown> | null) ?? null;
  const provenanceRecord = (rawRecord?.provenance as Record<string, unknown> | null) ?? null;
  const rawDataSource =
    (typeof marketRecord?.dataSource === "string" ? marketRecord.dataSource : null) ??
    (typeof provenanceRecord?.primarySource === "string" ? provenanceRecord.primarySource : null) ??
    "Exchange Feed";
  const displayPriceSource =
    rawDataSource.includes("Yahoo") || rawDataSource.includes("quoteSummary")
      ? "Yahoo (Unverified)"
      : rawDataSource;

  // RC-8: Data quality indicators
  // targetPrice === 0 or null means sector fallback was used (baseTargetPrice sentinel)
  const isFallbackData = !targetPrice || targetPrice === 0;
  const financialSource = modelingData?.dataQuality?.financialSource ?? modelingData?.assumptions?.isDerivedFromExtractedData;
  const isSectorFallback = financialSource === "sector_fallback" || (isFallbackData && !cmp);

  // Count live data sources from dataSources block
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dataSources = (reportData as any)?.dataSources;
  const liveSourceCount = dataSources ? [
    dataSources.bseNseFilings?.isLive,
    dataSources.concallTranscript?.isLive,
    dataSources.screenerMarketData?.isLive,
    dataSources.creditRating?.isLive,
    dataSources.news?.isLive,
    dataSources.dcfModel?.isDerivedFromRealData,
  ].filter(Boolean).length : null;

  // Institutional financial audit evaluation data
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const financialAudit = (reportData as any)?.financialAudit;
  const auditVerdict = financialAudit?.verdict;
  const auditScore = financialAudit?.overallScore;
  const auditFailures = Array.isArray(financialAudit?.criticalFailures) ? financialAudit.criticalFailures : [];

// Recompute freshness in the UI from the recorded fetch timestamp, so the badge
// reflects how old the data is *now* rather than how old it was at audit time.
const auditFreshness = useMemo(
  () =>
    assessMarketFreshness(
      financialAudit?.provenance?.dataFetchedAt ?? financialAudit?.provenance?.evaluatedAt ?? null,
    ),
  [financialAudit],
);

  return (
    <div className="space-y-3 mb-4">
      {/* RC-8: Data Quality Banner — shown when fallback data detected */}
      {isSectorFallback && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl border border-amber-300 bg-amber-50">
          <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-amber-900">Financial Model Used Estimated Data</p>
            <p className="text-amber-800 mt-0.5">
              Live financial data (revenue, EBITDA, debt) could not be fetched for {displayTicker}.
              The DCF model used sector-average estimates. This report requires manual validation
              before use in investment decisions. Target price is not displayed.
            </p>
          </div>
        </div>
      )}

      {/* Critical Financial Audit Failure Banner */}
      {auditVerdict === "FAILED_UNRELIABLE" && !isSectorFallback && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl border border-rose-300 bg-rose-50 text-rose-900">
          <AlertTriangle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-rose-950">Financial Data Authenticity Verification Alert</p>
            <p className="text-rose-800 mt-0.5">
              Automated financial verification engine flagged data discrepancies:{" "}
              {auditFailures.length > 0 ? auditFailures.join("; ") : "Unverified or fallback constants detected."}
            </p>
          </div>
        </div>
      )}

      {/* Main hero card */}
      <div className="bg-[#FFFFFF] border border-[#E3DFD5] rounded-2xl p-5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Company Identity & Core Badges */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#F0EDE6] text-[#3D3A32] border border-[#E2DFD6]">
              {displayTicker}
            </span>
            {/* Financial Authenticity & Audit Certification Badge */}
            {financialAudit && (
              <span
                onClick={onViewAudit}
                role={onViewAudit ? "button" : undefined}
                tabIndex={onViewAudit ? 0 : undefined}
                title={
                  auditVerdict === "CERTIFIED_AUTHENTIC"
                    ? `Institutional Audit Score: ${auditScore}/100. Click to view detailed correctness evaluation scorecard.`
                    : auditVerdict === "VALIDATED_WITH_WARNINGS"
                    ? `Validated with Warnings: ${auditScore}/100. Click to view evaluation scorecard.`
                    : `Audit Failed: Click to inspect discrepancies.`
                }
                className={`flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full border transition-all ${
                  onViewAudit ? "cursor-pointer hover:shadow-xs hover:scale-[1.02]" : ""
                } ${
                  auditVerdict === "CERTIFIED_AUTHENTIC"
                    ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                    : auditVerdict === "VALIDATED_WITH_WARNINGS"
                    ? "bg-amber-50 text-amber-800 border-amber-300"
                    : "bg-rose-50 text-rose-800 border-rose-300"
                }`}
              >
                {auditVerdict === "CERTIFIED_AUTHENTIC" ? (
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                ) : auditVerdict === "VALIDATED_WITH_WARNINGS" ? (
                  <AlertCircle className="w-3 h-3 text-amber-600" />
                ) : (
                  <AlertTriangle className="w-3 h-3 text-rose-600" />
                )}
                <span>
                  {auditVerdict === "CERTIFIED_AUTHENTIC" && (liveSourceCount === null || liveSourceCount >= 6)
                    ? `AUTHENTICATED (${auditScore}/100)`
                    : auditVerdict === "VALIDATED_WITH_WARNINGS" || (liveSourceCount !== null && liveSourceCount < 6)
                    ? `VALIDATED (${auditScore}/100)`
                    : "AUDIT FAILED"}
                </span>
              </span>
            )}
            {/* Data freshness badge — only surfaced if figures are genuinely stale (>1 session old) */}
            {auditFreshness && !auditFreshness.isCurrentSession && ((auditFreshness.sessionsElapsed ?? 0) > 1 || !auditFreshness.timestampKnown) && (
              <span
                title={auditFreshness.summary}
                className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-300"
              >
                <Clock className="w-3 h-3 text-amber-600" />
                <span>
                  {auditFreshness.timestampKnown
                    ? `DATA ${auditFreshness.sessionsElapsed}D OLD`
                    : "DATA AGE UNKNOWN"}
                </span>
              </span>
            )}
            {/* Live source count badge — only displayed if live sources are low/compromised (<4) to avoid cluttering verified reports */}
            {liveSourceCount !== null && liveSourceCount < 4 && (
              <span
                className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-300"
                title={`${liveSourceCount}/6 live exchange and fundamental data sources connected`}
              >
                <AlertCircle className="w-3 h-3 text-amber-600" />
                {liveSourceCount}/6 sources live
              </span>
            )}
            {meta?.sector && (
              <span className="text-[11px] font-semibold text-[#7A7569] bg-[#FAF8F5] px-2 py-0.5 rounded-md border border-[#ECE8DF]">
                {meta.sector}
              </span>
            )}
            {displayRating && (
              <div className="flex items-center gap-1.5">
                <span
                  title={stance.description}
                  className={`text-xs font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                    stance.colorScheme === "emerald"
                      ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                      : stance.colorScheme === "rose"
                      ? "bg-rose-100 text-rose-800 border border-rose-200"
                      : "bg-amber-100 text-amber-800 border border-amber-200"
                  }`}
                >
                  {stance.badgeText}
                </span>

                {/* Regulatory View Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    const nextMode: PlatformComplianceMode =
                      complianceMode === "analytics" ? "institutional" : "analytics";
                    setStoredComplianceMode(nextMode);
                    setComplianceMode(nextMode);
                  }}
                  title={
                    complianceMode === "analytics"
                      ? "Currently in Self-Directed Analytics Mode (Quantitative Intrinsic Stance). Click to switch to Institutional SEBI RA Mode."
                      : "Currently in Institutional SEBI RA Mode. Click to switch to Self-Directed Analytics Mode."
                  }
                  className="text-[9px] font-bold px-1.5 py-0.5 rounded border bg-white hover:bg-[#F2EEE4] text-[#6E695E] hover:text-[#1A1917] transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                >
                  <ShieldCheck className={`w-3 h-3 ${complianceMode === "institutional" ? "text-blue-600" : "text-emerald-600"}`} />
                  <span>{complianceMode === "institutional" ? "SEBI RA" : "Analytics"}</span>
                </button>
              </div>
            )}
            <span suppressHydrationWarning className="text-[11px] text-[#7A7569] flex items-center gap-1 font-medium">
              <Calendar className="w-3 h-3 text-[#9C978B]" />
              {meta?.reportDate || new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-black text-[#1A1917] tracking-tight">
            {companyName.replace(/^Initiation of coverage on\s*/i, "")}
          </h1>
        </div>

        {/* Right: Target Price, CMP, Implied Upside & Action Buttons */}
        <div className="flex items-center gap-4 flex-wrap sm:flex-nowrap">
          {/* Target Price Block */}
          {targetPrice !== undefined && targetPrice !== null && (
            <div className="flex items-center gap-3 px-4 py-2 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#7A7569] font-bold">{targetPriceLabel}</div>
                <div suppressHydrationWarning className="text-lg font-black text-[#1A1917] font-mono leading-none mt-0.5">
                  ₹{typeof targetPrice === "number" ? targetPrice.toLocaleString("en-IN") : targetPrice}
                </div>
              </div>

              {effectiveUpside !== undefined && effectiveUpside !== null && (
                <div
                  className={`flex items-center gap-0.5 px-2 py-1 rounded-lg text-xs font-black ${
                    isPositiveUpside ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {isPositiveUpside ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                  <span>{effectiveUpside > 0 ? `+${effectiveUpside}%` : `${effectiveUpside}%`}</span>
                </div>
              )}
            </div>
          )}

          {/* CMP Block */}
          {effectiveCmp !== null && effectiveCmp !== undefined && (
            <div className="px-3 py-2 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl hidden sm:block">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-[#7A7569] font-bold">CMP</span>
                  {isLiveHydrated && (
                    <div className="flex items-center gap-1">
                      <span className="flex items-center gap-1 text-[9px] font-bold text-emerald-700 bg-emerald-100 px-1 py-0.2 rounded">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        LIVE {liveQuote?.exchange || "NSE"}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          fetchLiveQuote(true);
                        }}
                        disabled={isRefreshingQuote}
                        title="Force refresh live quote from exchange"
                        className="text-[#9A9590] hover:text-[#1A1917] p-0.5 rounded transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-2.5 h-2.5 ${isRefreshingQuote ? "animate-spin text-amber-600" : ""}`} />
                      </button>
                    </div>
                  )}
                </div>
                {change1D !== null && (
                  <span
                    className={`text-[10px] font-bold font-mono px-1.5 py-0.5 rounded leading-none ${
                      change1D >= 0 ? "text-emerald-800 bg-emerald-100" : "text-rose-800 bg-rose-100"
                    }`}
                  >
                    {change1D >= 0 ? `+${change1D.toFixed(2)}%` : `${change1D.toFixed(2)}%`}
                  </span>
                )}
              </div>
              <div suppressHydrationWarning className="text-base font-bold text-[#3D3A32] font-mono leading-none mt-0.5">
                ₹{typeof effectiveCmp === "number" ? effectiveCmp.toLocaleString("en-IN") : effectiveCmp}
              </div>
              <div className="text-[9px] text-[#8C877D] mt-1 truncate max-w-[170px]">
                {isLiveHydrated
                  ? `Live Quote • ${new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
                  : displayPriceSource}
                {cmp && effectiveCmp !== cmp && (
                  <span className="ml-1 text-[8px] text-[#A8A29E]">
                    (Report: ₹{cmp.toLocaleString("en-IN")})
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Quick Export Downloads Dropdown */}
          {(onDownloadPdf || onDownloadExcel || onDownloadDocx) && (
            <div className="relative ml-auto sm:ml-0" ref={downloadRef}>
              <button
                onClick={() => setIsDownloadOpen(!isDownloadOpen)}
                disabled={isDownloadingPdf || isDownloadingExcel || isDownloadingDocx}
                title="Download Report & Financial Model"
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                  isDownloadOpen
                    ? "bg-[#2E2B24] text-white ring-2 ring-[#1A1917]/20"
                    : "bg-[#1A1917] hover:bg-[#2E2B24] text-white"
                }`}
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {isDownloadingExcel
                    ? "Exporting Excel..."
                    : isDownloadingDocx
                    ? "Exporting Word..."
                    : isDownloadingPdf
                    ? "Exporting PDF..."
                    : "Download"}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${
                    isDownloadOpen ? "rotate-180 text-white" : ""
                  }`}
                />
              </button>

              {isDownloadOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-64 bg-white rounded-2xl border border-[#E2DFD6] shadow-xl p-1.5 z-40 animate-in fade-in slide-in-from-top-1 duration-150">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#9E988A]">
                    Institutional Deliverables
                  </div>

                  {onDownloadExcel && (
                    <button
                      onClick={() => {
                        setIsDownloadOpen(false);
                        onDownloadExcel();
                      }}
                      disabled={isDownloadingExcel}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-medium text-[#1A1917] hover:bg-[#F4F1EA] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-100">
                        <FileSpreadsheet className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[#1A1917] flex items-center justify-between">
                          <span>Excel Model (.xlsx)</span>
                          {isDownloadingExcel && (
                            <span className="text-[10px] text-emerald-600 font-semibold animate-pulse">
                              Exporting...
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#7A7569] truncate">
                          Live Formulas & Assumptions
                        </div>
                      </div>
                    </button>
                  )}

                  {onDownloadDocx && (
                    <button
                      onClick={() => {
                        setIsDownloadOpen(false);
                        onDownloadDocx();
                      }}
                      disabled={isDownloadingDocx}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-medium text-[#1A1917] hover:bg-[#F4F1EA] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0 border border-blue-100">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[#1A1917] flex items-center justify-between">
                          <span>Word Document (.docx)</span>
                          {isDownloadingDocx && (
                            <span className="text-[10px] text-blue-600 font-semibold animate-pulse">
                              Exporting...
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#7A7569] truncate">
                          Editable Research Note & Memo
                        </div>
                      </div>
                    </button>
                  )}

                  {onDownloadPdf && (
                    <button
                      onClick={() => {
                        setIsDownloadOpen(false);
                        onDownloadPdf();
                      }}
                      disabled={isDownloadingPdf}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-medium text-[#1A1917] hover:bg-[#F4F1EA] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-100">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[#1A1917] flex items-center justify-between">
                          <span>PDF Report (.pdf)</span>
                          {isDownloadingPdf && (
                            <span className="text-[10px] text-amber-600 font-semibold animate-pulse">
                              Exporting...
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#7A7569] truncate">
                          Signed Institutional Research Note
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Statutory Regulatory Disclaimer Banner */}
      <div className="px-3.5 py-2 bg-[#FAF8F5] border border-[#E8E4DA] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11px] text-[#7A7569]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>
            {complianceMode === "institutional" && isApproved
              ? "Certified Institutional Research Note issued under SEBI (Research Analysts) Regulations, 2014."
              : "Self-Directed Analytics Mode • Not SEBI-registered investment advice. Intrinsic valuations are algorithmic mathematical model calculations."}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            const next = complianceMode === "analytics" ? "institutional" : "analytics";
            setStoredComplianceMode(next);
            setComplianceMode(next);
          }}
          className="text-[10px] font-bold text-[#1A1917] hover:underline whitespace-nowrap cursor-pointer self-start sm:self-auto"
        >
          {complianceMode === "institutional" ? "Switch to Analytics View" : "Switch to SEBI RA View"}
        </button>
      </div>
    </div>
  );
}