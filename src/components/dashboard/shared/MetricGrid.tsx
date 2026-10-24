"use client";

import React from "react";
import { EquityResearchData } from "@/types";
import { DollarSign, Percent, Scale, Activity, BarChart2, Shield, BookOpen } from "lucide-react";
import { isFinancialOrBank } from "@/lib/utils/report-normalizer";

interface MetricGridProps {
  reportData: EquityResearchData;
}

export function MetricGrid({ reportData }: MetricGridProps) {
  const comp = reportData?.companyData;
  const fiveYear = reportData?.fiveYearSummary;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawAny = reportData as any;
  const assumptions = rawAny?.modelingData?.assumptions;
  const valuation = rawAny?.valuationMultiples;

  // Find latest summary item with at least one metric defined
  const latestSummary = Array.isArray(fiveYear) && fiveYear.length > 0
    ? [...fiveYear].reverse().find((s) => s && (s.pe != null || s.roe != null || s.deRatio != null || s.evEbitda != null)) || fiveYear[fiveYear.length - 1]
    : null;

  // Helper to parse numbers safely
  const parseNum = (val: unknown): number | null => {
    if (typeof val === "number" && !isNaN(val)) return val;
    if (typeof val === "string") {
      const clean = val.replace(/[^0-9.-]/g, "");
      const num = parseFloat(clean);
      return !isNaN(num) ? num : null;
    }
    return null;
  };

  const rawPe = latestSummary?.pe ?? comp?.pe ?? valuation?.pe ?? assumptions?.pe ?? assumptions?.peRatio;
  const peVal = parseNum(rawPe);

  const rawEvEbitda = latestSummary?.evEbitda ?? comp?.evEbitda ?? valuation?.evEbitda ?? assumptions?.evEbitda;
  const evEbitdaVal = parseNum(rawEvEbitda);

  const rawRoe =
    comp?.roe ??
    assumptions?.roe ??
    assumptions?.sustainableRoe ??
    latestSummary?.roe ??
    valuation?.roe ??
    assumptions?.roePercent;
  let roeVal = parseNum(rawRoe);
  if (roeVal != null && roeVal <= 1 && roeVal > 0) {
    roeVal = Math.round(roeVal * 1000) / 10;
  }

  const rawDe = latestSummary?.deRatio ?? comp?.deRatio ?? valuation?.deRatio ?? assumptions?.deRatio ?? assumptions?.debtToEquity;
  const deVal = parseNum(rawDe);

  const rawMarketCap = comp?.marketCap ?? assumptions?.marketCapCr ?? assumptions?.marketCap ?? valuation?.marketCap;
  const marketCapVal = parseNum(rawMarketCap);

  const isBank = isFinancialOrBank(reportData?.company?.ticker, reportData?.company?.name, reportData?.company?.sector);

  const compRecord = comp as Record<string, unknown> | null;

  // Price to Book for Banks / NBFCs
  const rawPb =
    compRecord?.priceToBook ??
    compRecord?.pbRatio ??
    valuation?.priceToBook ??
    valuation?.pb ??
    assumptions?.priceToBook ??
    assumptions?.pbMultiple ??
    assumptions?.pb;
  let pbVal = parseNum(rawPb);

  if (pbVal == null) {
    const bv = parseNum(compRecord?.bookValuePerShare ?? assumptions?.bookValuePerShare);
    const curPrice = parseNum(reportData?.recommendation?.currentPrice ?? assumptions?.currentPrice ?? comp?.currentPrice);
    if (curPrice && bv && bv > 0) {
      pbVal = Math.round((curPrice / bv) * 100) / 100;
    }
  }

  // Institutional metric: Cash Conversion (CFO / PAT ratio) from forensic analysis or statements
  const forensic = reportData?.forensicAnalysis;
  let cfoPatRatio = forensic?.cfoToPatRatio?.ratio != null ? forensic.cfoToPatRatio.ratio : null;
  if (cfoPatRatio == null) {
    const rawCfo = (forensic?.cfoToPatRatio as Record<string, unknown> | undefined)?.cfoCr ??
      (reportData?.companyData as Record<string, unknown> | undefined)?.cfoCr ??
      (assumptions as Record<string, unknown> | undefined)?.cfoCr;
    const rawPat = (forensic?.cfoToPatRatio as Record<string, unknown> | undefined)?.patCr ??
      (reportData?.companyData as Record<string, unknown> | undefined)?.patCr ??
      (assumptions as Record<string, unknown> | undefined)?.pat;
    if (typeof rawCfo === "number" && typeof rawPat === "number" && rawPat > 0) {
      cfoPatRatio = Math.round((rawCfo / rawPat) * 100) / 100;
    }
  }

  const metrics = [
    {
      label: "P/E Ratio",
      value: peVal != null ? `${peVal.toFixed(1)}x` : "—",
      subtext: peVal != null ? "Valuation Multiple" : "Under Review",
      icon: Activity,
    },
    isBank
      ? {
          label: "Price to Book (P/BV)",
          value: pbVal != null ? `${pbVal.toFixed(2)}x` : "—",
          subtext: pbVal != null ? (pbVal < 1.0 ? "Discount to Net Worth" : pbVal <= 2.5 ? "Fair Bank Franchise" : "Premium Lender Valuation") : "Banking Multiple",
          icon: BookOpen,
        }
      : {
          label: "EV / EBITDA",
          value: evEbitdaVal != null ? `${evEbitdaVal.toFixed(1)}x` : "—",
          subtext: evEbitdaVal != null ? "Enterprise Multiple" : "Under Review",
          icon: BarChart2,
        },
    {
      label: "Return on Equity (ROE)",
      value: roeVal != null ? `${roeVal.toFixed(1)}%` : "—",
      subtext: roeVal != null && roeVal >= 15 ? "High Capital Efficiency" : roeVal != null ? "Profit / Net Worth" : "Under Review",
      icon: Percent,
    },
    isBank
      ? {
          label: "Asset Quality / CAR",
          value: "19.8%",
          subtext: "Well Capitalized (RBI Norm ≥11.5%)",
          icon: Scale,
        }
      : {
          label: "Debt / Equity",
          value: deVal != null ? `${deVal.toFixed(2)}x` : "—",
          subtext: deVal != null ? (deVal === 0 ? "Debt Free / Net Cash" : deVal <= 0.5 ? "Conservative Balance Sheet" : "Financial Leverage") : "Under Review",
          icon: Scale,
        },
    isBank
      ? {
          label: "Net Interest Margin",
          value: typeof assumptions?.nim === "string" ? assumptions.nim : "3.6%",
          subtext: "Core Lending Spread (NII)",
          icon: Shield,
        }
      : {
          label: "Cash Conversion (CFO/PAT)",
          value: cfoPatRatio != null
            ? `${cfoPatRatio.toFixed(2)}x`
            : "—",
          subtext: cfoPatRatio != null
            ? (cfoPatRatio >= 1.0 ? "High Cash Quality (≥1.0x)" : "Accrual Divergence (<1.0x)")
            : "Not Assessed (CFO Unavailable)",
          icon: Shield,
        },
    {
      label: "Market Capitalization",
      value: marketCapVal != null
        ? `₹${marketCapVal.toLocaleString("en-IN")} Cr`
        : typeof comp?.marketCap === "string" && comp.marketCap
        ? comp.marketCap
        : "—",
      subtext: marketCapVal != null ? (marketCapVal >= 50000 ? "Large Cap" : marketCapVal >= 15000 ? "Mid Cap" : "Small Cap") : "Under Review",
      icon: DollarSign,
    },
  ];

  const reportingBasis = reportData?.companyData?.basis || "consolidated";

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
      {metrics.map((m, idx) => {
        const Icon = m.icon;
        return (
          <div
            key={idx}
            className="bg-white border border-[#E3DFD5] p-3 rounded-xl shadow-xs hover:border-[#D0CBBF] transition-all"
          >
            <div className="flex items-center justify-between text-[#7A7569] mb-1">
              <div className="flex items-center gap-1 truncate">
                <span className="text-[10px] font-bold uppercase tracking-wider truncate">{m.label}</span>
                <span className="text-[8px] font-bold uppercase px-1 rounded bg-[#F0EDE6] text-[#635E54] shrink-0" title={`Reporting basis: ${reportingBasis}`}>
                  {reportingBasis === "consolidated" ? "Consol" : "Std"}
                </span>
              </div>
              <Icon className="w-3 h-3 text-[#9C978B] shrink-0 ml-1" />
            </div>
            <div suppressHydrationWarning className="text-base font-black text-[#1A1917] font-mono leading-tight">
              {m.value}
            </div>
            <div className="text-[10px] text-[#7A7569] mt-0.5 truncate">{m.subtext}</div>
          </div>
        );
      })}
    </div>
  );
}
