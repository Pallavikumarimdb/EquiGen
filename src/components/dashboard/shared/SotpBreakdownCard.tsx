"use client";

import React, { useMemo } from "react";
import { Layers, ShieldCheck, TrendingUp, Info, HelpCircle } from "lucide-react";
import { EquityResearchData } from "@/types";
import { classifyEntity } from "@/lib/financial-modeling/entity-classification";
import { computeSotpValuation, SotpValuationResult } from "@/lib/financial-modeling/sotp-valuation-engine";

interface SotpBreakdownCardProps {
  reportData: EquityResearchData;
  ticker?: string;
  companyName?: string;
}

export function SotpBreakdownCard({ reportData, ticker, companyName }: SotpBreakdownCardProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawAny = reportData as any;
  const companyTicker = ticker || reportData?.company?.ticker || "TICKER";
  const compName = companyName || reportData?.company?.name || "Target Company";

  const entity = classifyEntity(companyTicker, compName);
  const isConglomerate = entity.isConglomerate;

  const sotp: SotpValuationResult | null = useMemo(() => {
    // 1. Check if SOTP is already attached to reportData
    if (rawAny?.sotpValuation && Array.isArray(rawAny.sotpValuation.segments)) {
      return rawAny.sotpValuation as SotpValuationResult;
    }
    if (rawAny?.modelingData?.sotpValuation && Array.isArray(rawAny.modelingData.sotpValuation.segments)) {
      return rawAny.modelingData.sotpValuation as SotpValuationResult;
    }

    // 2. If it's a conglomerate, compute on the fly using available parameters
    if (isConglomerate) {
      const assumptions = rawAny?.modelingData?.assumptions || {};
      const sharesCr =
        typeof assumptions.sharesOutstandingCr === "number" && assumptions.sharesOutstandingCr > 0
          ? assumptions.sharesOutstandingCr
          : typeof assumptions.sharesCr === "number" && assumptions.sharesCr > 0
          ? assumptions.sharesCr
          : typeof rawAny?.companyData?.outstandingShares === "number" && rawAny.companyData.outstandingShares > 0
          ? rawAny.companyData.outstandingShares
          : null;

      const netDebtCr =
        typeof assumptions.netDebtCr === "number"
          ? assumptions.netDebtCr
          : typeof assumptions.netDebt === "number"
          ? assumptions.netDebt
          : typeof rawAny?.companyData?.netDebtCr === "number"
          ? rawAny.companyData.netDebtCr
          : 0;

      // Fail closed if share count cannot be verified from filings or models
      if (!sharesCr) {
        return null;
      }

      return computeSotpValuation({
        ticker: companyTicker,
        companyName: compName,
        sharesOutstandingCr: sharesCr,
        consolidatedNetDebtCr: netDebtCr,
      });
    }

    return null;
  }, [rawAny, companyTicker, compName, isConglomerate]);

  if (!isConglomerate || !sotp) {
    return null;
  }

  return (
    <div className="bg-white border border-[#E3DFD5] rounded-2xl p-6 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFECE6] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-amber-100 text-amber-900">
            <Layers className="w-5 h-5 text-amber-800" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black text-[#1A1917]">
                Sum-of-the-Parts (SOTP) Valuation Breakdown
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF8F5] border border-[#E3DFD5] text-[#5A5549] uppercase tracking-wider">
                Institutional Conglomerate Engine
              </span>
            </div>
            <p className="text-xs text-[#7A7569]">
              Discrete divisional valuation multiples benchmarked to listed peers, reconciled with consolidated debt
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[10px] uppercase font-bold text-[#7A7569]">SOTP Fair Value</div>
            <div className="text-lg font-black font-mono text-[#002060]">
              ₹{sotp.baseTargetPrice.toLocaleString("en-IN")}
            </div>
          </div>
          <div className="hidden sm:block h-8 w-px bg-[#E3DFD5]" />
          <div className="text-right">
            <div className="text-[10px] uppercase font-bold text-[#7A7569]">Target Corridor</div>
            <div className="text-xs font-bold font-mono text-[#524E43]">
              ₹{sotp.bearTargetPrice.toLocaleString("en-IN")} – ₹{sotp.bullTargetPrice.toLocaleString("en-IN")}
            </div>
          </div>
        </div>
      </div>

      {/* Rationale Notice */}
      <div className="p-4 bg-[#FAF8F5] border border-[#E5E1D7] rounded-xl flex items-start gap-3">
        <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs text-[#3D3A32] leading-relaxed space-y-1">
          <p className="font-semibold text-[#1A1917]">Why a single corporate DCF is invalid for {compName}:</p>
          <p className="text-[#5A5549]">
            {compName} operates distinct business divisions with fundamentally different operating dynamics, margin profiles, and capital structures. Blending high-multiple consumer retail or digital platforms with capital-intensive cyclical manufacturing under a single WACC distorts fair value. SOTP prices each division on its own merits before consolidating.
          </p>
        </div>
      </div>

      {/* Segment Breakdown Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-[#FAF8F5] text-[#7A7569] font-bold border-b border-[#E3DFD5]">
              <th className="p-3">Business Division</th>
              <th className="p-3">Industry / Peer Benchmark</th>
              <th className="p-3 font-mono text-right">Metric (₹ Cr)</th>
              <th className="p-3 font-mono text-center">Multiple</th>
              <th className="p-3 font-mono text-center">Stake</th>
              <th className="p-3 font-mono text-right">Implied EV (₹ Cr)</th>
              <th className="p-3 font-mono text-right">Per Share (₹)</th>
              <th className="p-3 font-mono text-right">% of EV</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE6] font-mono">
            {sotp.segmentBreakdownTable.map((row, idx) => {
              const seg = sotp.segments[idx];
              return (
                <tr key={idx} className="hover:bg-[#FAF8F5]/80 transition-colors">
                  <td className="p-3 font-sans font-bold text-[#1A1917]">
                    <div>{row.segment}</div>
                    {seg?.notes && <div className="text-[10px] font-normal text-[#8C877D] mt-0.5">{seg.notes}</div>}
                  </td>
                  <td className="p-3 font-sans text-[#524E43]">
                    <div className="font-medium text-[#1A1917]">{seg?.industry || "Commercial Operations"}</div>
                    <div className="text-[10px] text-[#7A7569] mt-0.5">{seg?.peerBenchmarkMultiple || row.multiple}</div>
                  </td>
                  <td className="p-3 text-right text-[#1A1917]">
                    ₹{row.metricValueCr.toLocaleString("en-IN")}
                  </td>
                  <td className="p-3 text-center">
                    <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 font-bold text-[11px]">
                      {row.multiple}
                    </span>
                  </td>
                  <td className="p-3 text-center text-[#524E43]">{row.effectiveStake}</td>
                  <td className="p-3 text-right font-bold text-[#1A1917]">
                    ₹{row.impliedEvCr.toLocaleString("en-IN")}
                  </td>
                  <td className="p-3 text-right font-bold text-[#002060]">
                    ₹{row.valuePerShare.toLocaleString("en-IN")}
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <div className="w-12 bg-[#EFECE6] rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-amber-600 h-1.5 rounded-full"
                          style={{ width: `${Math.min(100, Math.max(5, row.pctOfTotalValue))}%` }}
                        />
                      </div>
                      <span className="text-[#5A5549] text-[11px]">{row.pctOfTotalValue}%</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* SOTP Bridge to Equity Value */}
      <div className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-xl p-4">
        <h4 className="text-xs font-bold text-[#1A1917] uppercase tracking-wider mb-3">
          Consolidated Bridge to Shareholder Equity Value
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-2.5 bg-white border border-[#E3DFD5] rounded-lg">
            <span className="text-[10px] text-[#7A7569] uppercase font-bold block">Gross Segment EV</span>
            <span className="font-mono font-bold text-[#1A1917]">
              ₹{sotp.totalSegmentEvCr.toLocaleString("en-IN")} Cr
            </span>
          </div>

          <div className="p-2.5 bg-white border border-rose-200 rounded-lg">
            <span className="text-[10px] text-rose-700 uppercase font-bold block">Less: Net Debt</span>
            <span className="font-mono font-bold text-rose-800">
              -₹{sotp.consolidatedNetDebtCr.toLocaleString("en-IN")} Cr
            </span>
          </div>

          <div className="p-2.5 bg-white border border-[#E3DFD5] rounded-lg">
            <span className="text-[10px] text-[#7A7569] uppercase font-bold block">Pre-Discount NAV</span>
            <span className="font-mono font-bold text-[#1A1917]">
              ₹{sotp.netEquityValuePreDiscountCr.toLocaleString("en-IN")} Cr
            </span>
          </div>

          <div className="p-2.5 bg-white border border-amber-200 rounded-lg">
            <span className="text-[10px] text-amber-800 uppercase font-bold block">HoldCo Discount (5%)</span>
            <span className="font-mono font-bold text-amber-900">
              -₹{sotp.holdingCompanyDiscountCr.toLocaleString("en-IN")} Cr
            </span>
          </div>

          <div className="p-2.5 bg-white border border-emerald-200 rounded-lg">
            <span className="text-[10px] text-emerald-800 uppercase font-bold block">Net Equity Value</span>
            <span className="font-mono font-bold text-emerald-900">
              ₹{sotp.netEquityValueCr.toLocaleString("en-IN")} Cr
            </span>
          </div>

          <div className="p-2.5 bg-[#002060] text-white rounded-lg">
            <span className="text-[10px] text-blue-200 uppercase font-bold block">Target Price / Share</span>
            <span className="font-mono font-extrabold text-white text-sm">
              ₹{sotp.baseTargetPrice.toLocaleString("en-IN")}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
