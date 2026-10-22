"use client";

import React, { useState, useEffect } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  ShieldAlert,
  RefreshCw,
  Loader2,
  Layers,
} from "lucide-react";

export interface ThesisClaimRecord {
  id: string;
  ticker: string;
  claim: string;
  driver: string;
  modelValue: number;
  breakThreshold: number;
  direction: "greater_than" | "less_than";
  sourceSection: string;
  status: "intact" | "drifting" | "broken" | "not_assessed";
  lastAssessedAt?: string | null;
  evidence?: string | null;
  verdictNote?: string | null;
  history?: Array<{
    id: string;
    fiscalQuarter: string;
    observedValue?: number | null;
    status: string;
    evidence: string;
    assessedAt: string;
  }>;
}

interface LivingThesisPanelProps {
  ticker: string;
}

export function LivingThesisPanel({ ticker }: LivingThesisPanelProps) {
  const [claims, setClaims] = useState<ThesisClaimRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchClaims = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/thesis?ticker=${encodeURIComponent(ticker)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load thesis claims");
      setClaims(data.claims || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, [ticker]);

  useEffect(() => {
    fetchClaims();
  }, [fetchClaims]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "intact":
        return {
          label: "INTACT",
          bg: "bg-emerald-50 border-emerald-200 text-emerald-700",
          icon: CheckCircle2,
        };
      case "drifting":
        return {
          label: "DRIFTING",
          bg: "bg-amber-50 border-amber-200 text-amber-700",
          icon: AlertTriangle,
        };
      case "broken":
        return {
          label: "BROKEN",
          bg: "bg-rose-50 border-rose-200 text-rose-700",
          icon: XCircle,
        };
      default:
        return {
          label: "NOT ASSESSED",
          bg: "bg-slate-100 border-slate-200 text-slate-600",
          icon: HelpCircle,
        };
    }
  };

  const fmtVal = (val: number) =>
    Math.abs(val) <= 1.0 ? `${(val * 100).toFixed(1)}%` : val.toLocaleString();

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-emerald-600" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Living Thesis Ledger: {ticker}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Continuous thesis validation against quarterly results. Unknown metrics remain unassessed.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchClaims}
            disabled={isLoading}
            className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 transition-colors disabled:opacity-40"
          >
            <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="mt-4">
        {isLoading ? (
          <div className="py-8 flex items-center justify-center text-xs text-slate-400 gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            Loading living thesis claims...
          </div>
        ) : error ? (
          <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
            {error}
          </div>
        ) : claims.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No active thesis claims registered for {ticker}. Claims are automatically extracted at Milestone 5 synthesis.
          </div>
        ) : (
          <div className="space-y-4">
            {claims.map((claim) => {
              const badge = getStatusBadge(claim.status);
              const BadgeIcon = badge.icon;

              return (
                <div
                  key={claim.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 leading-snug">
                        &ldquo;{claim.claim}&rdquo;
                      </h3>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1">
                        <span className="font-mono font-medium">Driver: {claim.driver}</span>
                        <span>·</span>
                        <span>Model Expected: <strong>{fmtVal(claim.modelValue)}</strong></span>
                        <span>·</span>
                        <span className="text-rose-600">Break Threshold: <strong>{fmtVal(claim.breakThreshold)}</strong></span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider border shrink-0 ${badge.bg}`}
                    >
                      <BadgeIcon className="h-3 w-3" />
                      {badge.label}
                    </span>
                  </div>

                  {/* Verdict Note & Evidence */}
                  {claim.verdictNote && (
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200/70 text-xs">
                      <p className="font-medium text-slate-800">{claim.verdictNote}</p>
                      {claim.evidence && (
                        <p className="text-[11px] text-slate-500 mt-0.5 font-mono">{claim.evidence}</p>
                      )}
                    </div>
                  )}

                  {/* Historical Quarter Progression */}
                  {claim.history && claim.history.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/50 flex items-center gap-2">
                      <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                        <Layers className="h-3 w-3" />
                        Quarterly Trend:
                      </span>
                      <div className="flex items-center gap-1.5 overflow-x-auto">
                        {claim.history.map((h) => {
                          const hBadge = getStatusBadge(h.status);
                          return (
                            <span
                              key={h.id}
                              className={`text-[9px] font-bold px-2 py-0.5 rounded border uppercase ${hBadge.bg}`}
                            >
                              {h.fiscalQuarter}: {h.status}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
