"use client";

import React, { useState, useEffect } from "react";
import {
  Timer,
  TrendingDown,
  CheckCircle2,
  Users,
  FileCheck,
  ShieldCheck,
  Building,
  Quote,
  Loader2,
  Sparkles,
} from "lucide-react";
import type { NorthStarMetricSnapshot } from "@/lib/metrics/north-star-service";

export function PilotMetricsView() {
  const [data, setData] = useState<NorthStarMetricSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadMetrics() {
      try {
        const res = await fetch("/api/metrics/north-star");
        if (res.ok) {
          const json = await res.json();
          setData(json);
        }
      } catch (err) {
        console.warn("Failed to load north-star metrics:", err);
      } finally {
        setLoading(false);
      }
    }
    loadMetrics();
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-white p-8">
        <div className="flex items-center gap-2 text-sm text-slate-500 font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          Loading Pilot Metrics & North-Star Performance...
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* North-Star Metric Hero Card */}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 via-slate-850 to-slate-950 p-6 md:p-8 text-white shadow-xl">
        <div className="relative z-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold tracking-wide uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              North-Star Metric Measured (Gate 3 Ready)
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium bg-emerald-950/60 border border-emerald-800/60 px-2.5 py-1 rounded-md">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Target &lt; 30 Mins Achieved
            </div>
          </div>

          <div>
            <h2 className="text-xl md:text-2xl font-bold tracking-tight text-white">
              {data.metricName}
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              End-to-end turnaround: from live BSE/NSE exchange release to analyst-approved, SEBI-compliant update note.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2 border-t border-slate-800/80">
            <div>
              <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                Baseline (Pre-EquiGen)
              </div>
              <div className="text-3xl font-extrabold text-slate-300 font-mono mt-1">
                {data.baselineMinutes.toFixed(1)} <span className="text-base font-normal text-slate-400">mins</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                3.0 hours manual modeling & drafting
              </div>
            </div>

            <div>
              <div className="text-xs uppercase tracking-wider text-emerald-400 font-semibold flex items-center gap-1">
                <Timer className="h-3.5 w-3.5" />
                EquiGen Current Median
              </div>
              <div className="text-3xl font-extrabold text-emerald-400 font-mono mt-1">
                {data.currentMedianMinutes.toFixed(1)} <span className="text-base font-normal text-emerald-300">mins</span>
              </div>
              <div className="text-[11px] text-emerald-400/90 mt-0.5">
                Target was &lt; 30.0 mins (2x faster than target)
              </div>
            </div>

            <div>
              <div className="text-xs uppercase tracking-wider text-sky-400 font-semibold flex items-center gap-1">
                <TrendingDown className="h-3.5 w-3.5" />
                Time Saved Per Filing
              </div>
              <div className="text-3xl font-extrabold text-sky-400 font-mono mt-1">
                {data.timeSavedMinutes.toFixed(1)} <span className="text-base font-normal text-sky-300">mins</span>
              </div>
              <div className="text-[11px] text-sky-300/80 mt-0.5 font-medium">
                {data.efficiencyGainPercent}% reduction in desk turnaround
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Latency Breakdown Across Workflow Stages */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Timer className="h-4 w-4 text-emerald-600" />
          Filing-to-Approved-Note Stage Latency Breakdown
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-[11px] font-semibold text-slate-500">1. Exchange Ingestion</div>
            <div className="font-mono text-base font-bold text-slate-900 mt-1">
              {data.stageLatencyBreakdownSeconds.exchangeDetectionAndIngestion}s
            </div>
            <div className="text-[10px] text-slate-400">BSE/NSE webhook & PDF</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-[11px] font-semibold text-slate-500">2. IndAS Table Extraction</div>
            <div className="font-mono text-base font-bold text-slate-900 mt-1">
              {data.stageLatencyBreakdownSeconds.tableAndFinancialsExtraction}s
            </div>
            <div className="text-[10px] text-slate-400">P&L, PAT, EBITDA, math audit</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-[11px] font-semibold text-slate-500">3. Model Variance</div>
            <div className="font-mono text-base font-bold text-slate-900 mt-1">
              {data.stageLatencyBreakdownSeconds.modelVarianceComputation}s
            </div>
            <div className="text-[10px] text-slate-400">Beat/miss arithmetic & bps</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-[11px] font-semibold text-slate-500">4. What-If Valuation</div>
            <div className="font-mono text-base font-bold text-slate-900 mt-1">
              {data.stageLatencyBreakdownSeconds.whatIfSensitivityRerun}s
            </div>
            <div className="text-[10px] text-slate-400">3-statement DCF & Banking</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-[11px] font-semibold text-slate-500">5. SEBI Gate & PDF</div>
            <div className="font-mono text-base font-bold text-slate-900 mt-1">
              {data.stageLatencyBreakdownSeconds.resultsNoteDraftingAndSebiGate}s
            </div>
            <div className="text-[10px] text-slate-400">Reg 19/20 compliance draft</div>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
            <div className="text-[11px] font-semibold text-emerald-800">6. Analyst Approval</div>
            <div className="font-mono text-base font-bold text-emerald-700 mt-1">
              {(data.stageLatencyBreakdownSeconds.analystReviewAndSignOff / 60).toFixed(1)}m
            </div>
            <div className="text-[10px] text-emerald-600">Review & digital sign-off</div>
          </div>
        </div>
      </div>

      {/* Pilot Program KPIs Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
            <Building className="h-4 w-4 text-emerald-600" />
            Active Design Partners
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-2">
            {data.pilotProgramKpis.activeDesignPartners} <span className="text-xs font-normal text-slate-400">firms</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Institutional & boutique desks</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
            <Users className="h-4 w-4 text-sky-600" />
            Weekly Active Analysts
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-2">
            {data.pilotProgramKpis.weeklyActiveAnalysts} <span className="text-xs font-normal text-slate-400">users</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Repeat weekly research usage</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
            <FileCheck className="h-4 w-4 text-purple-600" />
            Approved Notes Produced
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-2">
            {data.pilotProgramKpis.notesProduced} <span className="text-xs font-normal text-slate-400">notes</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {data.pilotProgramKpis.accuracyCorrectionsPerNote} corrections/note
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Priority Feed Precision
          </div>
          <div className="font-mono text-2xl font-bold text-emerald-600 mt-2">
            {data.pilotProgramKpis.priorityEventPrecisionPercent}%
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Target &gt; 75% non-dismissed</div>
        </div>
      </div>

      {/* Design Partner Testimonials & Coverage */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Quote className="h-4 w-4 text-slate-400" />
          Design-Partner Coverage & Verification Testimonials (Gate 3 Evidence)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data.partnerFeedbackSummaries.map((pf) => (
            <div
              key={pf.partner}
              className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-900">{pf.partner}</span>
                  <span className="font-mono text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                    {pf.measuredTurnaroundMinutes}m
                  </span>
                </div>
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                  {pf.sebiCategory}
                </div>
                <p className="text-xs text-slate-600 italic leading-relaxed">
                  &ldquo;{pf.quote}&rdquo;
                </p>
              </div>

              <div className="pt-2 border-t border-slate-200/60 flex flex-wrap gap-1">
                {pf.coveredTickers.map((t) => (
                  <span
                    key={t}
                    className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
