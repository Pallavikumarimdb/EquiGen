"use client";

import React, { useState, useEffect } from "react";
import {
  History,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  User,
  Calendar,
  Layers,
  ArrowRight,
  Loader2,
  RefreshCw,
} from "lucide-react";

export interface EstimateChangeRecord {
  id: string;
  ticker: string;
  triggerEvent: string;
  oldDrivers: Record<string, unknown>;
  newDrivers: Record<string, unknown>;
  driverDeltas?: Record<string, number>;
  oldTargetPrice?: number | null;
  newTargetPrice?: number | null;
  targetPriceDelta?: number | null;
  targetPriceChangePct?: number | null;
  impliedMultipleDelta?: number | null;
  valuationEngine: string;
  approvedBy: string;
  notes?: string | null;
  createdAt: string;
}

interface EstimateChangeAuditViewProps {
  ticker?: string;
  refreshKey?: number;
}

export function EstimateChangeAuditView({ ticker, refreshKey }: EstimateChangeAuditViewProps) {
  const [changes, setChanges] = useState<EstimateChangeRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchEstimateChanges = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const url = ticker
        ? `/api/audit/estimate-changes?ticker=${encodeURIComponent(ticker)}`
        : "/api/audit/estimate-changes";
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load audit trail");
      setChanges(data.estimateChanges || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, [ticker]);

  useEffect(() => {
    fetchEstimateChanges();
  }, [fetchEstimateChanges, refreshKey]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-slate-700" />
          <h2 className="text-sm font-bold text-slate-900">
            Valuation Estimate Revision Audit Trail {ticker ? `(${ticker})` : ""}
          </h2>
        </div>
        <button
          onClick={fetchEstimateChanges}
          disabled={isLoading}
          className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 transition-colors disabled:opacity-40"
        >
          <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Body */}
      <div className="mt-4">
        {isLoading ? (
          <div className="py-8 flex items-center justify-center text-xs text-slate-400 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading audited estimate changes...
          </div>
        ) : error ? (
          <div className="py-4 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-3">
            {error}
          </div>
        ) : changes.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No estimate changes recorded yet. Re-run a model from the Variance Card to record changes.
          </div>
        ) : (
          <div className="space-y-4">
            {changes.map((change) => {
              const isUp = (change.targetPriceDelta ?? 0) >= 0;
              const formattedDate = new Date(change.createdAt).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div
                  key={change.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/50 p-4 space-y-3 transition-colors hover:bg-slate-50"
                >
                  {/* Top line: ticker, trigger badge, date */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                        {change.ticker}
                      </span>
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        {change.triggerEvent.replace(/_/g, " ")}
                      </span>
                      <span className="text-[10px] font-medium text-slate-400 flex items-center gap-1">
                        <Layers className="h-3 w-3" />
                        {change.valuationEngine}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <User className="h-3 w-3" />
                        {change.approvedBy}
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {formattedDate}
                      </span>
                    </div>
                  </div>

                  {/* Target Price Evolution */}
                  <div className="flex items-center gap-3 bg-white p-3 rounded-lg border border-slate-200/60">
                    <div className="text-xs">
                      <span className="text-[10px] text-slate-400 block">Baseline TP</span>
                      <span className="font-mono font-bold text-slate-700">
                        {change.oldTargetPrice != null ? `₹${change.oldTargetPrice}` : "—"}
                      </span>
                    </div>

                    <ArrowRight className="h-4 w-4 text-slate-300" />

                    <div className="text-xs">
                      <span className="text-[10px] text-slate-400 block">Revised TP</span>
                      <span className="font-mono font-bold text-slate-900">
                        {change.newTargetPrice != null ? `₹${change.newTargetPrice}` : "—"}
                      </span>
                    </div>

                    {change.targetPriceDelta != null && (
                      <div className="ml-auto text-right text-xs">
                        <span className="text-[10px] text-slate-400 block">Delta Impact</span>
                        <span
                          className={`font-mono font-bold flex items-center justify-end gap-1 ${
                            isUp ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          {isUp ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                          {isUp ? "+" : ""}
                          {change.targetPriceDelta} ({isUp ? "+" : ""}
                          {change.targetPriceChangePct}%)
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Driver Deltas Applied */}
                  {change.driverDeltas && Object.keys(change.driverDeltas).length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[10px] font-semibold text-slate-400">Applied Deltas:</span>
                      {Object.entries(change.driverDeltas).map(([k, v]) => (
                        <span
                          key={k}
                          className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700"
                        >
                          {k}: {typeof v === "number" ? `${(v * 100).toFixed(2)}%` : String(v)}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Notes / Compliance */}
                  {change.notes && (
                    <p className="text-[11px] text-slate-500 italic border-l-2 border-emerald-500 pl-2">
                      {change.notes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-1 text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          SEBI Research Analyst Regulations 2014 Section 19 Compliance Ledger
        </span>
        <span>Deterministic Valuation Audit</span>
      </div>
    </div>
  );
}
