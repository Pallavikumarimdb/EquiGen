"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  TrendingUp,
  TrendingDown,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calculator,
} from "lucide-react";
import type { VarianceCalculationOutput } from "@/lib/variance/types";
import type { WhatIfOutput } from "@/lib/financial-modeling/what-if-engine";

interface WhatIfRerunModalProps {
  isOpen: boolean;
  onClose: () => void;
  varianceData: VarianceCalculationOutput;
  onEstimateApproved?: (change: Record<string, unknown>) => void;
}

export function WhatIfRerunModal({
  isOpen,
  onClose,
  varianceData,
  onEstimateApproved,
}: WhatIfRerunModalProps) {
  const { ticker, revenue, pat, ebitda } = varianceData;

  // Determine if BFSI based on common tickers or fields
  const isBfsi = ["HDFCBANK", "ICICIBANK", "SBIN", "KOTAKBANK", "BAJFINANCE"].includes(ticker);

  // Corporate baseline drivers
  const [baseRev] = useState<number>(revenue.actual ?? revenue.estimate ?? 10000);
  const [revGrowthDelta, setRevGrowthDelta] = useState<number>(
    revenue.variancePct != null ? Number((revenue.variancePct * 0.005).toFixed(3)) : 0
  );
  const [ebitdaMarginDelta, setEbitdaMarginDelta] = useState<number>(
    ebitda?.variancePct != null ? Number((ebitda.variancePct * 0.002).toFixed(3)) : 0
  );
  const [waccDelta, setWaccDelta] = useState<number>(0);
  const [terminalGrowthDelta, setTerminalGrowthDelta] = useState<number>(0);

  // Banking baseline drivers
  const [nimDelta, setNimDelta] = useState<number>(0);
  const [creditCostDelta, setCreditCostDelta] = useState<number>(0);
  const [roeDelta, setRoeDelta] = useState<number>(
    pat.variancePct != null ? Number((pat.variancePct * 0.002).toFixed(3)) : 0
  );

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isApproving, setIsApproving] = useState<boolean>(false);
  const [approvedSuccess, setApprovedSuccess] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [whatIfResult, setWhatIfResult] = useState<WhatIfOutput | null>(null);

  // Calculate what-if scenario when deltas change
  const computeScenario = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const payload = isBfsi
        ? {
            ticker,
            sector: "commercial_banks",
            baselineBankingDrivers: {
              baseAdvancesCr: 1500000,
              baseDepositsCr: 1800000,
              baseNetWorthCr: 250000,
              sharesOutstandingCr: 750,
              advancesGrowthRate: 0.14,
              nim: 0.038,
              costToIncomeRatio: 0.42,
              creditCost: 0.006,
              sustainableRoe: 0.165,
              costOfEquity: 0.125,
              terminalGrowth: 0.045,
            },
            deltas: {
              nimDelta,
              creditCostDelta,
              roeDelta,
            },
          }
        : {
            ticker,
            sector: "industrial",
            baselineCorporateDrivers: {
              baseRevenue: baseRev,
              sharesOutstandingCr: 120,
              revenueGrowthRate: 0.12,
              ebitdaMargin: 0.18,
              capexAsPercentRevenue: 0.05,
              wacc: 0.115,
              terminalGrowth: 0.04,
              taxRate: 0.25,
            },
            deltas: {
              revenueGrowthRateDelta: revGrowthDelta,
              ebitdaMarginDelta,
              waccDelta,
              terminalGrowthDelta,
            },
          };

      const res = await fetch("/api/what-if", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "What-if calculation failed");
      setWhatIfResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, [isBfsi, ticker, baseRev, revGrowthDelta, ebitdaMarginDelta, waccDelta, terminalGrowthDelta, nimDelta, creditCostDelta, roeDelta]);

  useEffect(() => {
    if (isOpen) {
      setApprovedSuccess(false);
      computeScenario();
    }
  }, [isOpen, computeScenario]);

  // Handle explicit analyst approval (W6-2 & W6-3)
  const handleApprove = async () => {
    if (!whatIfResult) return;
    setIsApproving(true);
    setError(null);

    try {
      const res = await fetch("/api/what-if/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker,
          triggerEvent: "quarterly_earnings_variance",
          oldDrivers: whatIfResult.baseline.keyDrivers,
          newDrivers: whatIfResult.revised.keyDrivers,
          driverDeltas: whatIfResult.appliedDeltas,
          oldTargetPrice: whatIfResult.baseline.targetPrice,
          newTargetPrice: whatIfResult.revised.targetPrice,
          valuationEngine: whatIfResult.engineUsed,
          notes: `Analyst re-ran model baseline incorporating ${varianceData.fiscalQuarter} variance actuals`,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Approval failed");

      setApprovedSuccess(true);
      if (onEstimateApproved) onEstimateApproved(data.estimateChange);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsApproving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/50">
          <div>
            <div className="flex items-center gap-2">
              <Calculator className="h-5 w-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                What-If Re-run: {ticker} ({varianceData.fiscalQuarter})
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Stress-test valuation with reported quarterly actuals. Nothing is updated until you approve.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 rounded-lg p-1 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {approvedSuccess && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">Estimate Change Approved & Audited!</p>
                <p className="text-[11px] text-emerald-700 mt-0.5">
                  Stored in immutable SEBI Audit Log with driver deltas, approver timestamp, and arithmetic provenance.
                </p>
              </div>
            </div>
          )}

          {/* Interactive Driver Deltas */}
          <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Proposed Driver Deltas (Pre-filled from Variance)
            </h3>

            {!isBfsi ? (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Revenue Growth Delta: {(revGrowthDelta * 100).toFixed(1)}%
                  </label>
                  <input
                    type="range"
                    min="-0.10"
                    max="0.10"
                    step="0.005"
                    value={revGrowthDelta}
                    onChange={(e) => setRevGrowthDelta(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    EBITDA Margin Delta: {(ebitdaMarginDelta * 100).toFixed(1)}%
                  </label>
                  <input
                    type="range"
                    min="-0.05"
                    max="0.05"
                    step="0.002"
                    value={ebitdaMarginDelta}
                    onChange={(e) => setEbitdaMarginDelta(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    WACC Delta: {(waccDelta * 100).toFixed(1)}%
                  </label>
                  <input
                    type="range"
                    min="-0.03"
                    max="0.03"
                    step="0.005"
                    value={waccDelta}
                    onChange={(e) => setWaccDelta(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Terminal Growth Delta: {(terminalGrowthDelta * 100).toFixed(1)}%
                  </label>
                  <input
                    type="range"
                    min="-0.02"
                    max="0.02"
                    step="0.002"
                    value={terminalGrowthDelta}
                    onChange={(e) => setTerminalGrowthDelta(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    NIM Delta: {(nimDelta * 100).toFixed(2)}%
                  </label>
                  <input
                    type="range"
                    min="-0.01"
                    max="0.01"
                    step="0.0005"
                    value={nimDelta}
                    onChange={(e) => setNimDelta(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Credit Cost Delta: {(creditCostDelta * 100).toFixed(2)}%
                  </label>
                  <input
                    type="range"
                    min="-0.01"
                    max="0.01"
                    step="0.0005"
                    value={creditCostDelta}
                    onChange={(e) => setCreditCostDelta(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    RoE Delta: {(roeDelta * 100).toFixed(2)}%
                  </label>
                  <input
                    type="range"
                    min="-0.05"
                    max="0.05"
                    step="0.002"
                    value={roeDelta}
                    onChange={(e) => setRoeDelta(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Results Comparison Preview */}
          {whatIfResult && (
            <div className="rounded-xl border border-slate-200 p-5 bg-white space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  Target Price Impact
                  {isLoading && <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />}
                </span>
                <span className="text-xs font-medium text-slate-400">
                  Engine: {whatIfResult.engineUsed}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-4 items-center bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div>
                  <span className="text-[11px] text-slate-500 block">Baseline Target Price</span>
                  <span className="text-xl font-bold font-mono text-slate-800">
                    ₹{whatIfResult.baseline.targetPrice.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    {whatIfResult.baseline.multipleName}: {whatIfResult.baseline.impliedMultiple ?? "—"}x
                  </span>
                </div>

                <div className="flex justify-center text-slate-300">
                  <ArrowRight className="h-6 w-6" />
                </div>

                <div>
                  <span className="text-[11px] text-slate-500 block">Revised Target Price</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xl font-bold font-mono text-slate-900">
                      ₹{whatIfResult.revised.targetPrice.toLocaleString()}
                    </span>
                    {whatIfResult.comparison.targetPriceDelta >= 0 ? (
                      <TrendingUp className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <TrendingDown className="h-4 w-4 text-rose-600" />
                    )}
                  </div>
                  <span
                    className={`text-xs font-bold font-mono ${
                      whatIfResult.comparison.targetPriceDelta >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {whatIfResult.comparison.targetPriceDelta >= 0 ? "+" : ""}
                    ₹{whatIfResult.comparison.targetPriceDelta} ({whatIfResult.comparison.targetPriceChangePct >= 0 ? "+" : ""}
                    {whatIfResult.comparison.targetPriceChangePct}%)
                  </span>
                </div>
              </div>

              {/* Provenance breakdown */}
              <div className="text-[11px] text-slate-500 space-y-1 bg-slate-50/70 p-3 rounded-lg border border-slate-100 font-mono">
                {whatIfResult.arithmeticAudit.stepLog.map((step, idx) => (
                  <p key={idx} className="truncate">{step}</p>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4 bg-slate-50/50">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>SEBI LODR 30/33 · Strict Analyst Sign-off Required</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleApprove}
              disabled={isApproving || approvedSuccess || !whatIfResult}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-lg transition-colors shadow-xs"
            >
              {isApproving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {approvedSuccess ? "Approved" : "Approve & Record Change"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
