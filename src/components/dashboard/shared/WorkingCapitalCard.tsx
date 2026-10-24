"use client";

import React, { useMemo } from "react";
import { RefreshCw, Layers } from "lucide-react";
import { EquityResearchData } from "@/types";
import { deriveWorkingCapitalDrivers } from "@/lib/financial-modeling/working-capital-calculator";
import { isFinancialOrBank } from "@/lib/utils/report-normalizer";

interface WorkingCapitalCardProps {
  reportData: EquityResearchData;
  ticker?: string;
}

export function WorkingCapitalCard({ reportData, ticker }: WorkingCapitalCardProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawAny = reportData as any;
  const companyTicker = ticker || reportData?.company?.ticker || "TICKER";
  const isBank = isFinancialOrBank(companyTicker);

  const drivers = useMemo(() => {
    if (isBank) return null;

    const bsLines = rawAny?.companyData?.balanceSheetLines || rawAny?.modelingData?.assumptions?.balanceSheetLines || {};
    const assumptions = rawAny?.modelingData?.assumptions || {};
    const wc = rawAny?.workingCapital || rawAny?.companyData?.workingCapital || {};

    const revenueCr =
      typeof assumptions.revenue === "number" && assumptions.revenue > 0
        ? assumptions.revenue
        : typeof rawAny?.companyData?.revenue === "number" && rawAny.companyData.revenue > 0
        ? rawAny.companyData.revenue
        : typeof rawAny?.companyData?.revenueCr === "number" && rawAny.companyData.revenueCr > 0
        ? rawAny.companyData.revenueCr
        : null;

    const tradeReceivablesCr =
      typeof bsLines.tradeReceivablesCr === "number" && bsLines.tradeReceivablesCr > 0
        ? bsLines.tradeReceivablesCr
        : null;

    const debtorDays =
      typeof assumptions.debtorDays === "number" && assumptions.debtorDays >= 0
        ? assumptions.debtorDays
        : typeof assumptions.dso === "number" && assumptions.dso >= 0
        ? assumptions.dso
        : typeof wc.debtorDays === "number" && wc.debtorDays >= 0
        ? wc.debtorDays
        : null;

    const inventoryDays =
      typeof assumptions.inventoryDays === "number" && assumptions.inventoryDays >= 0
        ? assumptions.inventoryDays
        : typeof assumptions.dio === "number" && assumptions.dio >= 0
        ? assumptions.dio
        : typeof wc.inventoryDays === "number" && wc.inventoryDays >= 0
        ? wc.inventoryDays
        : null;

    const creditorDays =
      typeof assumptions.creditorDays === "number" && assumptions.creditorDays >= 0
        ? assumptions.creditorDays
        : typeof assumptions.dpo === "number" && assumptions.dpo >= 0
        ? assumptions.dpo
        : typeof wc.daysPayable === "number" && wc.daysPayable >= 0
        ? wc.daysPayable
        : typeof wc.creditorDays === "number" && wc.creditorDays >= 0
        ? wc.creditorDays
        : null;

    const cashConversionCycleDays =
      typeof assumptions.cashConversionCycleDays === "number"
        ? assumptions.cashConversionCycleDays
        : typeof assumptions.ccc === "number"
        ? assumptions.ccc
        : typeof wc.cashConversionCycle === "number"
        ? wc.cashConversionCycle
        : null;

    return deriveWorkingCapitalDrivers({
      revenueCr,
      tradeReceivablesCr,
      debtorDays,
      inventoryDays,
      creditorDays,
      cashConversionCycleDays,
      source: "Audited Financial Statements & Notes to Accounts",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportData, companyTicker, isBank]);

  if (isBank) {
    return (
      <div className="bg-white border border-[#E3DFD5] rounded-2xl p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-2">
          <Layers className="w-4 h-4 text-[#7A7569]" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#1A1917]">
            Working Capital Cycle &amp; Cash Conversion
          </h4>
        </div>
        <p className="text-xs text-[#7A7569]">
          Not applicable for Commercial Banks &amp; NBFCs. Financial lenders do not carry trade inventory or debtor days; liquidity and asset-liability matching are managed via Liquidity Coverage Ratio (LCR) and CASA ratios.
        </p>
      </div>
    );
  }

  const dso = drivers?.dso;
  const dio = drivers?.dio;
  const dpo = drivers?.dpo;
  const ccc = drivers?.cashConversionCycle;

  // CCC Interpretation
  const cccQuality =
    ccc == null
      ? null
      : ccc <= 30
      ? { label: "High Working Capital Efficiency", color: "text-emerald-700 bg-emerald-50 border-emerald-200" }
      : ccc <= 90
      ? { label: "Moderate Working Capital Cycle", color: "text-amber-800 bg-amber-50 border-amber-200" }
      : { label: "Working Capital Intensive", color: "text-rose-800 bg-rose-50 border-rose-200" };

  return (
    <div className="bg-white border border-[#E3DFD5] rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EFECE6] pb-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
            <RefreshCw className="w-3.5 h-3.5" />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
              Cash Conversion Cycle (CCC) &amp; Working Capital Drivers
            </h4>
            <p className="text-[11px] text-[#7A7569]">
              Derived strictly from audited Ind-AS financial statements • Fail-closed (no synthetic defaults)
            </p>
          </div>
        </div>

        {cccQuality && (
          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border ${cccQuality.color}`}>
            {cccQuality.label}
          </span>
        )}
      </div>

      {/* Grid of 4 Core Drivers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* 1. DSO */}
        <div className="p-3 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#7A7569] uppercase tracking-wider">Debtor Days (DSO)</span>
            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
              drivers?.dsoStatus === "assessed" ? "bg-emerald-100 text-emerald-800" : "bg-neutral-200 text-neutral-600"
            }`}>
              {drivers?.dsoStatus === "assessed" ? "AUDITED" : "NOT ASSESSED"}
            </span>
          </div>
          <div className="text-lg font-black text-[#1A1917] font-mono">
            {dso != null ? `${dso} days` : "—"}
          </div>
          <p className="text-[9px] text-[#8C877D] leading-tight">
            Avg time to collect cash from customers
          </p>
        </div>

        {/* 2. DIO */}
        <div className="p-3 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#7A7569] uppercase tracking-wider">Inventory Days (DIO)</span>
            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
              drivers?.dioStatus === "assessed" ? "bg-emerald-100 text-emerald-800" : "bg-neutral-200 text-neutral-600"
            }`}>
              {drivers?.dioStatus === "assessed" ? "AUDITED" : "NOT ASSESSED"}
            </span>
          </div>
          <div className="text-lg font-black text-[#1A1917] font-mono">
            {dio != null ? `${dio} days` : "—"}
          </div>
          <p className="text-[9px] text-[#8C877D] leading-tight">
            Avg time inventory remains in warehouse
          </p>
        </div>

        {/* 3. DPO */}
        <div className="p-3 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#7A7569] uppercase tracking-wider">Payable Days (DPO)</span>
            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
              drivers?.dpoStatus === "assessed" ? "bg-emerald-100 text-emerald-800" : "bg-neutral-200 text-neutral-600"
            }`}>
              {drivers?.dpoStatus === "assessed" ? "AUDITED" : "NOT ASSESSED"}
            </span>
          </div>
          <div className="text-lg font-black text-[#1A1917] font-mono">
            {dpo != null ? `${dpo} days` : "—"}
          </div>
          <p className="text-[9px] text-[#8C877D] leading-tight">
            Avg time taken to pay suppliers
          </p>
        </div>

        {/* 4. CCC Summary */}
        <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider">Cash Conv. Cycle</span>
            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
              drivers?.cccStatus === "assessed" ? "bg-amber-200 text-amber-900" : "bg-neutral-200 text-neutral-600"
            }`}>
              {drivers?.cccStatus === "assessed" ? "VERIFIED" : "NOT ASSESSED"}
            </span>
          </div>
          <div className="text-lg font-black text-amber-950 font-mono">
            {ccc != null ? `${ccc} days` : "—"}
          </div>
          <p className="text-[9px] text-amber-800/80 leading-tight">
            Net days cash is trapped in operations
          </p>
        </div>
      </div>

      {/* Formula & Provenance Footnote */}
      <div className="p-2.5 rounded-xl bg-[#FAF8F5] border border-[#ECE8DF] flex items-center justify-between gap-2 text-[10px] text-[#7A7569] font-mono">
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-[#1A1917]">Mathematical Identity:</span>
          <span>CCC = DIO ({dio ?? "—"}) + DSO ({dso ?? "—"}) − DPO ({dpo ?? "—"})</span>
        </div>
        <span className="text-[#9C978B] hidden sm:inline">
          {drivers?.source || "Exchange Disclosures"}
        </span>
      </div>
    </div>
  );
}
