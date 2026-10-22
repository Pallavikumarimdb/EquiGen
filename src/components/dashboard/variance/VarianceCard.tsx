"use client";

import React, { useState } from "react";
import { CheckCircle2, AlertTriangle, ExternalLink, RefreshCw, TrendingUp, TrendingDown, Minus } from "lucide-react";
import type { VarianceCalculationOutput } from "@/lib/variance/types";
import { WhatIfRerunModal } from "./WhatIfRerunModal";

interface VarianceCardProps {
  data: VarianceCalculationOutput;
  onRerunValuation?: (actuals: VarianceCalculationOutput) => void;
}

export function VarianceCard({ data, onRerunValuation }: VarianceCardProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { ticker, fiscalQuarter, revenue, pat, ebitda, operatingProfit, eps, overallVerdict, overallSummary, sourcePdfUrl } = data;

  // Verdict style mapping
  const verdictConfig: Record<string, { label: string; bg: string; text: string; icon: React.ElementType }> = {
    strong_beat: { label: "STRONG BEAT", bg: "bg-emerald-100", text: "text-emerald-800", icon: TrendingUp },
    beat: { label: "BEAT", bg: "bg-emerald-50 text-emerald-700 border border-emerald-200", text: "text-emerald-700", icon: TrendingUp },
    in_line: { label: "IN-LINE", bg: "bg-slate-100 text-slate-700 border border-slate-200", text: "text-slate-700", icon: Minus },
    miss: { label: "MISS", bg: "bg-rose-50 text-rose-700 border border-rose-200", text: "text-rose-700", icon: TrendingDown },
    severe_miss: { label: "SEVERE MISS", bg: "bg-rose-100 text-rose-800", text: "text-rose-800", icon: AlertTriangle },
  };

  const vConfig = verdictConfig[overallVerdict] || verdictConfig.in_line;
  const VerdictIcon = vConfig.icon;

  const rows = [
    { label: "Revenue from Operations", metric: revenue, unit: "₹ Cr" },
    ...(ebitda ? [{ label: "Operating EBITDA", metric: ebitda, unit: "₹ Cr" }] : []),
    ...(operatingProfit ? [{ label: "Operating Profit (PPOP)", metric: operatingProfit, unit: "₹ Cr" }] : []),
    { label: "Net Profit (PAT)", metric: pat, unit: "₹ Cr" },
    ...(eps ? [{ label: "Diluted EPS", metric: eps, unit: "₹/sh" }] : []),
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-base font-bold text-slate-900">{ticker}</span>
            <span className="text-sm font-medium text-slate-500">· {fiscalQuarter} Actuals vs. Model</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">{overallSummary}</p>
        </div>

        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold tracking-wide ${vConfig.bg} ${vConfig.text}`}>
            <VerdictIcon className="h-3.5 w-3.5" />
            {vConfig.label}
          </span>
          {sourcePdfUrl && (
            <a
              href={sourcePdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md bg-slate-50 hover:bg-slate-100 transition-colors"
            >
              <ExternalLink className="h-3 w-3 text-slate-400" />
              Filing PDF
            </a>
          )}
        </div>
      </div>

      {/* Metric Comparison Table */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 uppercase text-[10px] tracking-wider">
              <th className="py-2 font-medium">Metric</th>
              <th className="py-2 text-right font-medium">Actual</th>
              <th className="py-2 text-right font-medium">Model Estimate</th>
              <th className="py-2 text-right font-medium">Delta</th>
              <th className="py-2 text-right font-medium">Variance %</th>
              <th className="py-2 text-center font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => {
              const { metric, label, unit } = r;
              const isBeat = metric.verdict === "beat";
              const isMiss = metric.verdict === "miss";

              return (
                <tr key={i} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-2.5 font-medium text-slate-800">
                    {label}
                    <span className="ml-1 text-[10px] text-slate-400">({unit})</span>
                  </td>
                  <td className="py-2.5 text-right font-mono font-semibold text-slate-900">
                    {metric.actual != null ? metric.actual.toLocaleString() : "—"}
                  </td>
                  <td className="py-2.5 text-right font-mono text-slate-500">
                    {metric.estimate != null ? metric.estimate.toLocaleString() : "—"}
                  </td>
                  <td
                    className={`py-2.5 text-right font-mono font-medium ${
                      isBeat ? "text-emerald-600" : isMiss ? "text-rose-600" : "text-slate-600"
                    }`}
                  >
                    {metric.delta != null ? `${metric.delta >= 0 ? "+" : ""}${metric.delta.toLocaleString()}` : "—"}
                  </td>
                  <td
                    className={`py-2.5 text-right font-mono font-bold ${
                      isBeat ? "text-emerald-600" : isMiss ? "text-rose-600" : "text-slate-600"
                    }`}
                  >
                    {metric.variancePct != null ? `${metric.variancePct >= 0 ? "+" : ""}${metric.variancePct}%` : "—"}
                  </td>
                  <td className="py-2.5 text-center">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase ${
                        isBeat
                          ? "bg-emerald-50 text-emerald-700"
                          : isMiss
                          ? "bg-rose-50 text-rose-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {metric.verdict.replace("_", " ")}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Rerun Action Footer */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
        <p className="text-[11px] text-slate-400 flex items-center gap-1">
          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
          Deterministic Code Calculation · Arithmetic Provenance Verified
        </p>
        <button
          onClick={() => {
            setIsModalOpen(true);
            if (onRerunValuation) onRerunValuation(data);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors shadow-2xs cursor-pointer"
        >
          <RefreshCw className="h-3 w-3 text-emerald-600" />
          Re-run Model with these Assumptions
        </button>
      </div>

      <WhatIfRerunModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        varianceData={data}
      />
    </div>
  );
}
