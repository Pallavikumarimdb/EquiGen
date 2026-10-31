"use client";

import React, { useState, useMemo, useCallback, useEffect } from "react";
import {
  Search,
  TrendingUp,
  TrendingDown,
  ChevronRight,
  X,
  BarChart2,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Bot,
  Star,
  StarOff,
  RefreshCw,
  ShieldCheck,
  Activity,
  FileSpreadsheet,
} from "lucide-react";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ScreenerCompany {
  ticker: string;
  name: string;
  exchange: "BSE" | "NSE" | "BSE/NSE";
  sector: string;
  industry: string;
  marketCapCr: number | null;
  cmp: number | null;
  change1D: number | null;
  peRatio: number | null;
  pbRatio: number | null;
  roe: number | null;
  debtToEquity: number | null;
  revenueGrowthYoy: number | null;
  dividendYield: number | null;
  isin: string;
  description: string;
  headquarters: string;
  founded: number | null;
  employees: string;
  tags: string[];
}

interface StockScreenerProps {
  onLaunchResearch: (company: { name: string; ticker: string }) => void;
  onOpenInWorkspace?: (company: { name: string; ticker: string }) => void;
}

// ─── Company Metadata (No hardcoded/stale prices or multiples) ───────────────

const BASE_COMPANIES_METADATA: Omit<
  ScreenerCompany,
  | "marketCapCr"
  | "cmp"
  | "change1D"
  | "peRatio"
  | "pbRatio"
  | "roe"
  | "debtToEquity"
  | "revenueGrowthYoy"
  | "dividendYield"
>[] = [
  {
    ticker: "RELIANCE",
    name: "Reliance Industries Ltd.",
    exchange: "BSE/NSE",
    sector: "Energy & Petrochemicals",
    industry: "Oil Refining & Marketing",
    isin: "INE002A01018",
    description:
      "India's largest conglomerate spanning oil-to-chemicals, retail (Reliance Retail), and telecom (Jio). Strong free cash flow generation and aggressive 5G & retail expansion.",
    headquarters: "Mumbai, Maharashtra",
    founded: 1966,
    employees: "2,36,000+",
    tags: ["Large Cap", "Dividend", "Conglomerate", "5G", "Retail"],
  },
  {
    ticker: "TCS",
    name: "Tata Consultancy Services Ltd.",
    exchange: "BSE/NSE",
    sector: "Information Technology",
    industry: "IT Services & Consulting",
    isin: "INE467B01029",
    description:
      "India's largest IT services exporter. Global delivery model across BFSI, retail, manufacturing. Consistent dividend payer with fortress balance sheet.",
    headquarters: "Mumbai, Maharashtra",
    founded: 1968,
    employees: "6,14,000+",
    tags: ["Large Cap", "IT Export", "Dividend King", "Debt Free", "BFSI"],
  },
  {
    ticker: "HDFCBANK",
    name: "HDFC Bank Ltd.",
    exchange: "BSE/NSE",
    sector: "Banking & Financial Services",
    industry: "Private Sector Banks",
    isin: "INE040A01034",
    description:
      "India's largest private sector bank post merger with HDFC Ltd. Expanding retail and SME book; NIM compression under scrutiny as merger integration continues.",
    headquarters: "Mumbai, Maharashtra",
    founded: 1994,
    employees: "2,13,000+",
    tags: ["Large Cap", "BFSI", "Merger", "NIM Pressure", "Post-merger Integration"],
  },
  {
    ticker: "INFY",
    name: "Infosys Ltd.",
    exchange: "BSE/NSE",
    sector: "Information Technology",
    industry: "IT Services & Consulting",
    isin: "INE009A01021",
    description:
      "Second-largest IT exporter. AI-driven transformation programs with Topaz GenAI platform. Selective deal wins amid global discretionary spending slowdown.",
    headquarters: "Bengaluru, Karnataka",
    founded: 1981,
    employees: "3,17,000+",
    tags: ["Large Cap", "GenAI", "IT Export", "Dividend", "BFSI"],
  },
  {
    ticker: "ICICIBANK",
    name: "ICICI Bank Ltd.",
    exchange: "BSE/NSE",
    sector: "Banking & Financial Services",
    industry: "Private Sector Banks",
    isin: "INE090A01021",
    description:
      "India's most profitable private bank by ROE. Strong retail credit franchise, improving GNPA trends, and expanding high-yield SME book.",
    headquarters: "Mumbai, Maharashtra",
    founded: 1994,
    employees: "1,58,000+",
    tags: ["Large Cap", "BFSI", "Growth Bank", "Retail Credit", "SME"],
  },
  {
    ticker: "BHARTIARTL",
    name: "Bharti Airtel Ltd.",
    exchange: "BSE/NSE",
    sector: "Telecommunications",
    industry: "Telecom Services",
    isin: "INE397D01024",
    description:
      "India's 5G market leader with 500M+ subscriber base and expanding Africa operations. ARPU expansion thesis intact; leverage on a declining trajectory post-spectrum payments.",
    headquarters: "New Delhi",
    founded: 1995,
    employees: "25,000+",
    tags: ["Large Cap", "5G", "Telecom", "Africa", "ARPU Growth"],
  },
  {
    ticker: "HCLTECH",
    name: "HCL Technologies Ltd.",
    exchange: "BSE/NSE",
    sector: "Information Technology",
    industry: "IT Services & Consulting",
    isin: "INE860A01027",
    description:
      "IT services major with a differentiated Products & Platforms (P&P) portfolio including DRYiCE. Strong outsourcing deal pipeline and highest dividend yield in Tier-1 IT.",
    headquarters: "Noida, Uttar Pradesh",
    founded: 1976,
    employees: "2,27,000+",
    tags: ["Large Cap", "IT Export", "Products Platform", "Dividend King", "Engineering"],
  },
  {
    ticker: "WIPRO",
    name: "Wipro Ltd.",
    exchange: "BSE/NSE",
    sector: "Information Technology",
    industry: "IT Services & Consulting",
    isin: "INE075A01022",
    description:
      "Turnaround play under CEO Srinivas Pallia. Restructuring into a leaner services model with $1B+ deal TCV in recent quarters. Revenue growth recovery key monitorable.",
    headquarters: "Bengaluru, Karnataka",
    founded: 1945,
    employees: "2,25,000+",
    tags: ["Large Cap", "IT Export", "Turnaround", "Revenue Recovery", "Re-rating"],
  },
  {
    ticker: "SUNPHARMA",
    name: "Sun Pharmaceutical Industries Ltd.",
    exchange: "BSE/NSE",
    sector: "Healthcare & Pharma",
    industry: "Pharmaceuticals",
    isin: "INE044A01036",
    description:
      "India's largest pharma company by market cap. Strong US specialty portfolio (Ilumya, Winlevi) driving premium margins. Global generics + domestic branded formulations.",
    headquarters: "Mumbai, Maharashtra",
    founded: 1983,
    employees: "43,000+",
    tags: ["Large Cap", "US Specialty", "Pharma", "Branded Generics", "Specialty"],
  },
  {
    ticker: "LTIM",
    name: "LTIMindtree Ltd.",
    exchange: "BSE/NSE",
    sector: "Information Technology",
    industry: "IT Services & Consulting",
    isin: "INE214T01019",
    description:
      "Post-merger IT entity (L&T Infotech + Mindtree). Integration synergies playing out; BFSI and manufacturing verticals strong. Premium valuation vs peers on account of high ROE.",
    headquarters: "Mumbai, Maharashtra",
    founded: 2022,
    employees: "90,000+",
    tags: ["Mid Cap", "IT Export", "Merger", "BFSI", "High ROE"],
  },
  {
    ticker: "DIXON",
    name: "Dixon Technologies (India) Ltd.",
    exchange: "BSE/NSE",
    sector: "Consumer Electronics",
    industry: "Electronics Manufacturing Services",
    isin: "INE935N01020",
    description:
      "India's largest EMS company. PLI scheme beneficiary across mobiles, wearables, IT hardware. Samsung, Motorola, Nokia manufacturing mandates. Revenue compounding at 50%+.",
    headquarters: "Noida, Uttar Pradesh",
    founded: 1993,
    employees: "22,000+",
    tags: ["Mid Cap", "EMS", "PLI", "Make in India", "High Growth", "Samsung"],
  },
  {
    ticker: "ZOMATO",
    name: "Eternal Ltd. (Zomato)",
    exchange: "BSE/NSE",
    sector: "Consumer Internet",
    industry: "Food Delivery & Quick Commerce",
    isin: "INE758T01015",
    description:
      "India's dominant food delivery + Blinkit quick commerce platform. Profitability inflection complete. Blinkit dark store expansion driving next leg of growth.",
    headquarters: "Gurugram, Haryana",
    founded: 2008,
    employees: "10,000+",
    tags: ["Large Cap", "Internet", "Quick Commerce", "Blinkit", "Profitability"],
  },
  {
    ticker: "ADANIPORTS",
    name: "Adani Ports and Special Economic Zone Ltd.",
    exchange: "BSE/NSE",
    sector: "Infrastructure",
    industry: "Ports & Logistics",
    isin: "INE742F01042",
    description:
      "India's largest private port operator with 13 ports. Logistics corridor and inland container depot network. Foreign cargo mix improving EBITDA margins.",
    headquarters: "Ahmedabad, Gujarat",
    founded: 1998,
    employees: "15,000+",
    tags: ["Large Cap", "Infrastructure", "Ports", "Logistics", "Adani Group"],
  },
  {
    ticker: "BAJFINANCE",
    name: "Bajaj Finance Ltd.",
    exchange: "BSE/NSE",
    sector: "Banking & Financial Services",
    industry: "Non-Banking Finance",
    isin: "INE296A01024",
    description:
      "India's most profitable NBFC. Consumer finance, SME, and rural franchise driving AUM growth. Transition to deposits book is credit positive long-term.",
    headquarters: "Pune, Maharashtra",
    founded: 1987,
    employees: "50,000+",
    tags: ["Large Cap", "NBFC", "Consumer Finance", "Rural", "High ROE"],
  },
  {
    ticker: "TATAPOWER",
    name: "Tata Power Company Ltd.",
    exchange: "BSE/NSE",
    sector: "Utilities",
    industry: "Power Generation & Transmission",
    isin: "INE245A01021",
    description:
      "India's integrated power utility with 14 GW capacity. Renewable energy transition via solar EPC and rooftop solar (Tata Power Solar). EV charging roll-out.",
    headquarters: "Mumbai, Maharashtra",
    founded: 1919,
    employees: "14,000+",
    tags: ["Mid Cap", "Renewable", "Solar", "EV Charging", "Clean Energy"],
  },
  {
    ticker: "DMART",
    name: "Avenue Supermarts Ltd. (DMart)",
    exchange: "BSE/NSE",
    sector: "Consumer Staples",
    industry: "Retail",
    isin: "INE192R01011",
    description:
      "India's highest-quality retail compounder. Owned-store model with industry-leading SSSG. Quick commerce (DMart Ready) scale-up weighing on near-term ROE.",
    headquarters: "Mumbai, Maharashtra",
    founded: 2002,
    employees: "12,000+",
    tags: ["Large Cap", "Retail", "SSSG", "Compounder", "No Debt"],
  },
  {
    ticker: "NESTLEIND",
    name: "Nestle India Ltd.",
    exchange: "BSE/NSE",
    sector: "Consumer Staples",
    industry: "Food & Beverages",
    isin: "INE239A01016",
    description:
      "India's highest-ROE consumer company. Maggi (noodles), KitKat, Munch, Milkmaid -- all No. 1 market leaders. Rural distribution expansion underway.",
    headquarters: "Gurugram, Haryana",
    founded: 1959,
    employees: "8,500+",
    tags: ["Large Cap", "FMCG", "Premium Brand", "Dividend", "Debt Free"],
  },
  {
    ticker: "POLYCAB",
    name: "Polycab India Ltd.",
    exchange: "BSE/NSE",
    sector: "Industrials",
    industry: "Cables & Wires",
    isin: "INE455K01017",
    description:
      "India's largest cables & wires manufacturer. Expanding into FMEG (fans, lights, switches). PLI and infrastructure capex tailwind through FY27.",
    headquarters: "Mumbai, Maharashtra",
    founded: 1996,
    employees: "20,000+",
    tags: ["Mid Cap", "Infrastructure", "PLI", "FMEG", "High Growth"],
  },
  {
    ticker: "MARICO",
    name: "Marico Ltd.",
    exchange: "BSE/NSE",
    sector: "Consumer Staples",
    industry: "FMCG -- Personal Care",
    isin: "INE196A01026",
    description:
      "Parachute coconut oil market leader with Foods (Saffola) pivot. International business scaling in MENA and SEA. Premium D2C brands (True Roots, Beardo).",
    headquarters: "Mumbai, Maharashtra",
    founded: 1990,
    employees: "8,000+",
    tags: ["Mid Cap", "FMCG", "D2C", "International", "Dividend"],
  },
  {
    ticker: "IRCTC",
    name: "Indian Railway Catering and Tourism Corporation Ltd.",
    exchange: "BSE/NSE",
    sector: "Travel & Tourism",
    industry: "Rail Catering & Ticketing",
    isin: "INE335Y01020",
    description:
      "PSU monopoly on Indian Railways online ticketing, catering and tourism. 80%+ digital ticket market share. High-margin internet ticketing convenience fee is a moat.",
    headquarters: "New Delhi",
    founded: 1999,
    employees: "1,400+",
    tags: ["Mid Cap", "PSU", "Monopoly", "Tourism", "High ROE"],
  },
];

// All market valuation metrics initialize to null until live exchange hydration completes
const SAMPLE_COMPANIES: ScreenerCompany[] = BASE_COMPANIES_METADATA.map((c) => ({
  ...c,
  marketCapCr: null,
  cmp: null,
  change1D: null,
  peRatio: null,
  pbRatio: null,
  roe: null,
  debtToEquity: null,
  revenueGrowthYoy: null,
  dividendYield: null,
}));

const SECTORS = [
  "All Sectors",
  "Information Technology",
  "Banking & Financial Services",
  "Healthcare & Pharma",
  "Energy & Petrochemicals",
  "Consumer Staples",
  "Telecommunications",
  "Consumer Internet",
  "Infrastructure",
  "Industrials",
  "Utilities",
  "Travel & Tourism",
  "Consumer Electronics",
];

const EXCHANGES = ["All Exchanges", "BSE", "NSE", "BSE/NSE"];

const MARKET_CAP_FILTERS = [
  { label: "All", min: 0, max: Infinity },
  { label: "Large Cap (>20,000 Cr)", min: 20000, max: Infinity },
  { label: "Mid Cap (5,000-20,000 Cr)", min: 5000, max: 20000 },
  { label: "Small Cap (<5,000 Cr)", min: 0, max: 5000 },
];

const formatCr = (v: number | null): string => {
  if (v == null) return "--";
  if (v >= 100000) return `Rs.${(v / 100000).toFixed(1)}L Cr`;
  if (v >= 1000) return `Rs.${(v / 1000).toFixed(1)}k Cr`;
  return `Rs.${v.toFixed(0)} Cr`;
};

const num = (v: number | null, decimals = 1): string =>
  v != null ? v.toFixed(decimals) : "--";

// ─── Change Badge ─────────────────────────────────────────────────────────────

function ChangeBadge({ value }: { value: number }) {
  if (value > 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-emerald-600 font-semibold text-xs">
        <ArrowUpRight className="w-3 h-3" />
        {value.toFixed(2)}%
      </span>
    );
  if (value < 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-rose-500 font-semibold text-xs">
        <ArrowDownRight className="w-3 h-3" />
        {Math.abs(value).toFixed(2)}%
      </span>
    );
  return (
    <span className="inline-flex items-center gap-0.5 text-slate-400 font-semibold text-xs">
      <Minus className="w-3 h-3" />
      0.00%
    </span>
  );
}

// ─── Detail Sidebar ───────────────────────────────────────────────────────────

function CompanyDetailSidebar({
  company,
  onClose,
  onLaunch,
  onOpenWorkspace,
}: {
  company: ScreenerCompany;
  onClose: () => void;
  onLaunch: () => void;
  onOpenWorkspace?: () => void;
}) {
  const capBucket =
    company.marketCapCr != null
      ? company.marketCapCr >= 50000
        ? "Large Cap"
        : company.marketCapCr >= 15000
        ? "Mid Cap"
        : "Small Cap"
      : "Under Review";

  const metrics = [
    {
      label: "CMP (1D Change)",
      value:
        company.cmp != null
          ? company.change1D != null
            ? `Rs.${company.cmp.toLocaleString("en-IN")} (${company.change1D >= 0 ? "+" : ""}${company.change1D.toFixed(2)}%)`
            : `Rs.${company.cmp.toLocaleString("en-IN")}`
          : "Syncing live exchange...",
    },
    { label: "Market Cap", value: company.marketCapCr != null ? `${formatCr(company.marketCapCr)} (${capBucket})` : "Syncing live exchange..." },
    { label: "P/E Ratio", value: num(company.peRatio) },
    { label: "P/B Ratio", value: num(company.pbRatio) },
    { label: "ROE", value: company.roe != null ? `${company.roe.toFixed(1)}%` : "--" },
    {
      label: "Revenue Growth YoY",
      value: company.revenueGrowthYoy != null
        ? `${company.revenueGrowthYoy >= 0 ? "+" : ""}${company.revenueGrowthYoy.toFixed(1)}%`
        : "--",
    },
    {
      label: "Debt / Equity",
      value: company.debtToEquity === 0 ? "0.00x (Debt Free)" : company.debtToEquity != null ? `${company.debtToEquity.toFixed(2)}x` : "--",
    },
    {
      label: "Dividend Yield",
      value: company.dividendYield != null ? `${company.dividendYield.toFixed(2)}%` : "--",
    },
    { label: "ISIN Code", value: company.isin },
    { label: "Primary Exchange", value: company.exchange },
    { label: "Capitalization Tier", value: capBucket },
    {
      label: "Capital Efficiency",
      value: company.roe != null && company.roe >= 20 ? "High Compounding (≥20%)" : company.roe != null ? "Moderate" : "Under Review",
    },
  ];

  const roeStrength =
    company.roe != null
      ? company.roe >= 20 ? "strong" : company.roe >= 10 ? "moderate" : "weak"
      : null;

  const debtRisk =
    company.debtToEquity != null
      ? company.debtToEquity >= 1.5 ? "high" : company.debtToEquity >= 0.5 ? "moderate" : "low"
      : null;

  const growthMomentum =
    company.revenueGrowthYoy != null
      ? company.revenueGrowthYoy >= 15 ? "strong"
        : company.revenueGrowthYoy >= 5 ? "moderate"
        : company.revenueGrowthYoy >= 0 ? "slow"
        : "declining"
      : null;

  return (
    <aside className="fixed inset-y-0 right-0 z-50 flex">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      {/* Panel */}
      <div
        className="relative ml-auto w-[460px] max-w-[95vw] h-full bg-[#FAFAF8] border-l border-[#E2DFD6] flex flex-col shadow-2xl overflow-hidden"
        style={{ animation: "slideInRight 0.26s cubic-bezier(0.32,0.72,0,1) both" }}
      >
        {/* Header */}
        <div className="shrink-0 bg-[#1A1917] text-white px-5 pt-5 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-bold bg-amber-400 text-amber-950 px-2 py-0.5 rounded-full tracking-wide">
                  {company.ticker}
                </span>
                <span className="text-[10px] text-white/50 font-medium">{company.exchange}</span>
              </div>
              <h2 className="text-base font-black leading-tight text-white truncate pr-6">
                {company.name}
              </h2>
              <p className="text-xs text-white/50 mt-0.5">{company.sector} · {company.industry}</p>
            </div>
            <button
              onClick={onClose}
              className="shrink-0 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 hover:text-white transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-baseline gap-3 mt-3">
            {company.cmp != null ? (
              <>
                <span className="text-2xl font-black text-white">
                  Rs.{company.cmp.toLocaleString("en-IN")}
                </span>
                {company.change1D != null && <ChangeBadge value={company.change1D} />}
              </>
            ) : (
              <span className="text-sm font-semibold text-white/60">
                Syncing live exchange quote...
              </span>
            )}
            <span className="ml-auto text-xs text-white/40 font-medium">{formatCr(company.marketCapCr)}</span>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {/* Description */}
          <div className="px-5 py-4 border-b border-[#E2DFD6]">
            <p className="text-xs text-[#4A4844] leading-relaxed">{company.description}</p>
            <div className="flex items-center gap-2 mt-2 pt-2 border-t border-[#ECE8DF] text-[10px] text-[#7A7569] font-mono">
              <span>ISIN: {company.isin}</span>
              <span>•</span>
              <span>{company.exchange} Listed</span>
              <span>•</span>
              <span className="font-sans font-semibold text-[#1A1917]">{capBucket}</span>
            </div>
          </div>

          {/* Signals */}
          <div className="px-5 py-4 border-b border-[#E2DFD6]">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-[#9A9590] mb-3">Analyst Signals</h3>
            <div className="flex flex-wrap gap-2">
              {roeStrength && (
                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full ${roeStrength === "strong" ? "bg-emerald-100 text-emerald-700" : roeStrength === "moderate" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-600"}`}>
                  <Activity className="w-3 h-3" />
                  ROE {roeStrength === "strong" ? "Strong" : roeStrength === "moderate" ? "Moderate" : "Weak"}
                </span>
              )}
              {debtRisk && (
                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full ${debtRisk === "low" ? "bg-emerald-100 text-emerald-700" : debtRisk === "moderate" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-600"}`}>
                  <ShieldCheck className="w-3 h-3" />
                  Debt {debtRisk === "low" ? "Conservative" : debtRisk === "moderate" ? "Moderate" : "High Leverage"}
                </span>
              )}
              {growthMomentum && (
                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full ${growthMomentum === "strong" ? "bg-emerald-100 text-emerald-700" : growthMomentum === "moderate" ? "bg-blue-100 text-blue-700" : growthMomentum === "slow" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-600"}`}>
                  {growthMomentum === "strong" || growthMomentum === "moderate" ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                  Revenue {growthMomentum === "strong" ? "Accelerating" : growthMomentum === "moderate" ? "Growing" : growthMomentum === "slow" ? "Slow Growth" : "Declining"}
                </span>
              )}
              {company.debtToEquity === 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700">
                  <ShieldCheck className="w-3 h-3" />Debt Free
                </span>
              )}
            </div>
          </div>

          {/* Metrics Grid */}
          <div className="px-5 py-4 border-b border-[#E2DFD6]">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-[#9A9590] mb-3">Key Metrics</h3>
            <div className="grid grid-cols-2 gap-2">
              {metrics.map((m) => (
                <div key={m.label} className="bg-white border border-[#E6E3DC] rounded-xl px-3 py-2.5">
                  <p className="text-[9px] text-[#9A9590] font-semibold uppercase tracking-wide">{m.label}</p>
                  <p className="text-xs font-bold text-[#1A1917] mt-0.5 truncate">{m.value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Institutional Profile Tags */}
          <div className="px-5 py-4">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-[#9A9590] mb-3">Institutional Profile & Quality Attributes</h3>
            <div className="flex flex-wrap gap-1.5">
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                {company.sector}
              </span>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
                {company.industry}
              </span>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200">
                {capBucket}
              </span>
              {company.debtToEquity === 0 && (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                  Zero Debt / Net Cash
                </span>
              )}
              {company.roe != null && company.roe >= 18 && (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                  High ROE Compounder ({company.roe.toFixed(1)}%)
                </span>
              )}
              {company.revenueGrowthYoy != null && company.revenueGrowthYoy >= 15 && (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                  High Topline Growth (+{company.revenueGrowthYoy.toFixed(1)}%)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="shrink-0 p-4 border-t border-[#E2DFD6] bg-white">
          <div className="flex items-center gap-2 mb-3">
            <div className="flex-1 text-xs text-[#7A7569]">
              <p className="font-semibold text-[#1A1917] text-sm">{company.name}</p>
              <p className="text-[10px] mt-0.5">Launch a full institutional research note. AI fetches BSE/NSE filings, builds DCF model and synthesis.</p>
            </div>
          </div>
          <div className="space-y-2">
            <button
              onClick={onLaunch}
              className="w-full flex items-center justify-center gap-2.5 px-5 py-3 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-sm font-bold rounded-2xl shadow-sm transition-all group cursor-pointer"
            >
              <Bot className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
              Launch Deep Research Agent
              <ArrowUpRight className="w-4 h-4 opacity-60 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </button>
            {onOpenWorkspace && (
              <button
                onClick={onOpenWorkspace}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 transition-all cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
                Open in Model Workspace
              </button>
            )}
          </div>
          <p className="text-center text-[9px] text-[#9A9590] mt-2">Sources: BSE/NSE filings only · SEBI RA compliant output</p>
        </div>
      </div>
    </aside>
  );
}

// ─── Company Card ─────────────────────────────────────────────────────────────

function CompanyCard({
  company,
  isSelected,
  isWatchlisted,
  onClick,
  onToggleWatchlist,
}: {
  company: ScreenerCompany;
  isSelected: boolean;
  isWatchlisted: boolean;
  onClick: () => void;
  onToggleWatchlist: (e: React.MouseEvent) => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`group relative flex items-center gap-3 px-4 py-3.5 rounded-2xl border cursor-pointer transition-all duration-150 select-none ${
        isSelected
          ? "bg-[#1A1917] border-[#1A1917] shadow-lg"
          : "bg-white border-[#E6E3DC] hover:border-[#C8C4BC] hover:shadow-sm hover:bg-[#FAFAF8]"
      }`}
    >
      <div className={`shrink-0 w-11 h-11 rounded-xl flex items-center justify-center font-black text-xs transition-colors ${isSelected ? "bg-amber-400 text-amber-950" : "bg-[#F0EDE7] text-[#1A1917] group-hover:bg-[#E8E5DF]"}`}>
        {company.ticker.substring(0, 4)}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={`text-sm font-bold truncate ${isSelected ? "text-white" : "text-[#1A1917]"}`}>
            {company.name.replace(" Ltd.", "").replace(" Limited", "")}
          </span>
          <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded ${isSelected ? "bg-white/10 text-white/60" : "bg-[#F0EDE7] text-[#7A7569]"}`}>
            {company.exchange}
          </span>
        </div>
        <p className={`text-[10px] truncate mt-0.5 ${isSelected ? "text-white/50" : "text-[#9A9590]"}`}>
          {company.sector}
        </p>
      </div>

      <div className="shrink-0 text-right">
        {company.cmp != null ? (
          <>
            <p className={`text-sm font-black ${isSelected ? "text-white" : "text-[#1A1917]"}`}>
              Rs.{company.cmp.toLocaleString("en-IN")}
            </p>
            {company.change1D != null ? (
              <ChangeBadge value={company.change1D} />
            ) : (
              <span className={`text-[10px] ${isSelected ? "text-white/40" : "text-[#AEAAA4]"}`}>—</span>
            )}
          </>
        ) : (
          <div className="flex flex-col items-end gap-1">
            <span className={`inline-block w-14 h-4 rounded animate-pulse ${isSelected ? "bg-white/20" : "bg-[#EAE7DF]"}`} />
            <span className={`inline-block w-9 h-3 rounded animate-pulse ${isSelected ? "bg-white/10" : "bg-[#F0EDE5]"}`} />
          </div>
        )}
      </div>

      <div className="shrink-0 w-20 text-right hidden sm:block">
        {company.marketCapCr != null ? (
          <p className={`text-[10px] font-semibold ${isSelected ? "text-white/60" : "text-[#7A7569]"}`}>
            {formatCr(company.marketCapCr)}
          </p>
        ) : (
          <span className={`inline-block w-12 h-3.5 rounded animate-pulse ${isSelected ? "bg-white/20" : "bg-[#EAE7DF]"}`} />
        )}
        <p className={`text-[9px] ${isSelected ? "text-white/30" : "text-[#AEAAA4]"}`}>Mkt Cap</p>
      </div>

      <button
        onClick={onToggleWatchlist}
        title={isWatchlisted ? "Remove from watchlist" : "Add to watchlist"}
        className={`shrink-0 p-1.5 rounded-lg transition-all ${isSelected ? (isWatchlisted ? "text-amber-400 hover:text-amber-300" : "text-white/20 hover:text-amber-400") : (isWatchlisted ? "text-amber-500 hover:text-amber-600" : "text-[#C8C4BC] hover:text-amber-500 opacity-0 group-hover:opacity-100")}`}
      >
        {isWatchlisted ? <Star className="w-3.5 h-3.5 fill-current" /> : <StarOff className="w-3.5 h-3.5" />}
      </button>

      <ChevronRight className={`shrink-0 w-4 h-4 transition-transform ${isSelected ? "text-white/50 translate-x-0.5" : "text-[#C8C4BC] opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5"}`} />
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

// Module-level cache for persistent instant tab-switching without re-fetching
let cachedScreenerQuotes: Record<
  string,
  {
    currentPrice: number;
    change1D: number;
    marketCapCr: number;
    trailingPE?: number | null;
    priceToBook?: number | null;
  }
> = {};
let cachedScreenerQuotesAt = 0;

export function StockScreener({ onLaunchResearch, onOpenInWorkspace }: StockScreenerProps) {
  const [query, setQuery] = useState("");
  const [selectedSector, setSelectedSector] = useState("All Sectors");
  const [selectedExchange, setSelectedExchange] = useState("All Exchanges");
  const [selectedMcapIndex, setSelectedMcapIndex] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<"marketCap" | "change1D" | "roe" | "revenueGrowth">("marketCap");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [selectedCompany, setSelectedCompany] = useState<ScreenerCompany | null>(null);
  const [watchlist, setWatchlist] = useState<Set<string>>(new Set());
  const [showWatchlistOnly, setShowWatchlistOnly] = useState(false);
  const [liveQuotes, setLiveQuotes] = useState<
    Record<
      string,
      {
        currentPrice: number;
        change1D: number;
        marketCapCr: number;
        trailingPE?: number | null;
        priceToBook?: number | null;
      }
    >
  >(() => cachedScreenerQuotes);
  const [isLiveHydrated, setIsLiveHydrated] = useState(() => Object.keys(cachedScreenerQuotes).length > 0);

  // Live Exchange Hydration: fetch real-time quotes in small chunks of 5 with SWR caching
  useEffect(() => {
    let isMounted = true;
    const now = Date.now();
    // If quotes were hydrated within the last 30 seconds, reuse them immediately
    if (Object.keys(cachedScreenerQuotes).length >= SAMPLE_COMPANIES.length && now - cachedScreenerQuotesAt < 30_000) {
      return;
    }

    const fetchLiveQuotes = async () => {
      try {
        const allTickers = SAMPLE_COMPANIES.map((c) => c.ticker);
        for (let i = 0; i < allTickers.length; i += 5) {
          if (!isMounted) break;
          const chunk = allTickers.slice(i, i + 5).join(",");
          const res = await fetch(`/api/market/quote?tickers=${encodeURIComponent(chunk)}`);
          if (res.ok && isMounted) {
            const data = await res.json();
            if (data?.quotes && typeof data.quotes === "object") {
              setLiveQuotes((prev) => {
                const updated = { ...prev, ...data.quotes };
                cachedScreenerQuotes = updated;
                cachedScreenerQuotesAt = Date.now();
                return updated;
              });
              setIsLiveHydrated(true);
            }
          }
          await new Promise((r) => setTimeout(r, 60));
        }
      } catch {
        // graceful offline fallback
      }
    };
    fetchLiveQuotes();
    return () => {
      isMounted = false;
    };
  }, []);

  const mcapFilter = MARKET_CAP_FILTERS[selectedMcapIndex];

  const filtered = useMemo(() => {
    let list = SAMPLE_COMPANIES.map((c) => {
      const live = liveQuotes[c.ticker];
      if (!live) return c;
      return {
        ...c,
        cmp: typeof live.currentPrice === "number" && live.currentPrice > 0 ? live.currentPrice : c.cmp,
        change1D: typeof live.change1D === "number" ? live.change1D : c.change1D,
        marketCapCr: typeof live.marketCapCr === "number" && live.marketCapCr > 0 ? live.marketCapCr : c.marketCapCr,
        peRatio: live.trailingPE !== undefined ? live.trailingPE : c.peRatio,
        pbRatio: live.priceToBook !== undefined ? live.priceToBook : c.pbRatio,
      };
    });

    if (showWatchlistOnly) list = list.filter((c) => watchlist.has(c.ticker));
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (c) =>
          c.ticker.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.sector.toLowerCase().includes(q) ||
          c.industry.toLowerCase().includes(q) ||
          c.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    if (selectedSector !== "All Sectors") list = list.filter((c) => c.sector === selectedSector);
    if (selectedExchange !== "All Exchanges") list = list.filter((c) => c.exchange === selectedExchange || c.exchange === "BSE/NSE");
    if (selectedMcapIndex !== 0) {
      list = list.filter((c) => c.marketCapCr != null && c.marketCapCr >= mcapFilter.min && c.marketCapCr < mcapFilter.max);
    }
    list.sort((a, b) => {
      let va = 0, vb = 0;
      if (sortBy === "marketCap") { va = a.marketCapCr ?? -Infinity; vb = b.marketCapCr ?? -Infinity; }
      else if (sortBy === "change1D") { va = a.change1D ?? -Infinity; vb = b.change1D ?? -Infinity; }
      else if (sortBy === "roe") { va = a.roe ?? -Infinity; vb = b.roe ?? -Infinity; }
      else if (sortBy === "revenueGrowth") { va = a.revenueGrowthYoy ?? -Infinity; vb = b.revenueGrowthYoy ?? -Infinity; }
      return sortDir === "desc" ? vb - va : va - vb;
    });
    return list;
  }, [liveQuotes, query, selectedSector, selectedExchange, selectedMcapIndex, mcapFilter, sortBy, sortDir, watchlist, showWatchlistOnly]);

  const handleSort = useCallback((col: typeof sortBy) => {
    if (sortBy === col) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else { setSortBy(col); setSortDir("desc"); }
  }, [sortBy]);

  const handleToggleWatchlist = useCallback((e: React.MouseEvent, ticker: string) => {
    e.stopPropagation();
    setWatchlist((prev) => {
      const next = new Set(prev);
      if (next.has(ticker)) next.delete(ticker);
      else next.add(ticker);
      return next;
    });
  }, []);

  const handleLaunch = useCallback(() => {
    if (!selectedCompany) return;
    onLaunchResearch({ name: selectedCompany.name, ticker: selectedCompany.ticker });
    setSelectedCompany(null);
  }, [selectedCompany, onLaunchResearch]);

  const SortBtn = ({ col, label }: { col: typeof sortBy; label: string }) => (
    <button
      onClick={() => handleSort(col)}
      className={`flex items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-semibold transition-all ${sortBy === col ? "bg-[#1A1917] text-white" : "text-[#7A7569] hover:bg-[#E2DFD6]"}`}
    >
      {label}
      {sortBy === col ? (sortDir === "desc" ? <TrendingDown className="w-3 h-3 ml-0.5" /> : <TrendingUp className="w-3 h-3 ml-0.5" />) : <Minus className="w-3 h-3 ml-0.5 opacity-30" />}
    </button>
  );

  return (
    <div className="flex flex-col h-full bg-[#F6F4EE] overflow-hidden">
      {/* Header */}
      <div className="shrink-0 bg-white border-b border-[#E2DFD6] px-5 pt-4 pb-3">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#1A1917] flex items-center justify-center">
              <BarChart2 className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-black text-[#1A1917]">Institutional Equity Screener</h1>
                {isLiveHydrated && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live Market Feed
                  </span>
                )}
              </div>
              <p className="text-[10px] text-[#9A9590]">BSE · NSE — Real-time price quotes & coverage across 5,000+ Indian listed equities</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowWatchlistOnly((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${showWatchlistOnly ? "bg-amber-400 border-amber-400 text-amber-950" : "bg-white border-[#E2DFD6] text-[#7A7569] hover:border-[#C8C4BC]"}`}
            >
              <Star className="w-3 h-3" />
              Watchlist {watchlist.size > 0 && `(${watchlist.size})`}
            </button>
            <button
              onClick={() => setShowFilters((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${showFilters ? "bg-[#1A1917] border-[#1A1917] text-white" : "bg-white border-[#E2DFD6] text-[#7A7569] hover:border-[#C8C4BC]"}`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              Filters
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#9A9590]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by company name, ticker, sector, or tag..."
            className="w-full pl-8 pr-8 py-2.5 text-xs bg-[#F6F4EE] border border-[#E2DFD6] rounded-xl text-[#1A1917] placeholder-[#AEAAA4] focus:outline-none focus:ring-2 focus:ring-[#1A1917]/20 focus:border-[#1A1917]/40 transition-all"
          />
          {query && (
            <button onClick={() => setQuery("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9A9590] hover:text-[#1A1917]">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filters */}
        {showFilters && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {([
              { label: "Sector", value: selectedSector, onChange: setSelectedSector, opts: SECTORS },
              { label: "Exchange", value: selectedExchange, onChange: setSelectedExchange, opts: EXCHANGES },
            ] as const).map(({ label, value, onChange, opts }) => (
              <div key={label}>
                <label className="text-[9px] font-bold uppercase tracking-wider text-[#9A9590] mb-1 block">{label}</label>
                <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full text-xs py-2 px-2.5 rounded-xl border border-[#E2DFD6] bg-white text-[#1A1917] focus:outline-none focus:ring-2 focus:ring-[#1A1917]/20">
                  {opts.map((o) => <option key={o}>{o}</option>)}
                </select>
              </div>
            ))}
            <div>
              <label className="text-[9px] font-bold uppercase tracking-wider text-[#9A9590] mb-1 block">Market Cap</label>
              <select value={selectedMcapIndex} onChange={(e) => setSelectedMcapIndex(Number(e.target.value))} className="w-full text-xs py-2 px-2.5 rounded-xl border border-[#E2DFD6] bg-white text-[#1A1917] focus:outline-none focus:ring-2 focus:ring-[#1A1917]/20">
                {MARKET_CAP_FILTERS.map((f, i) => <option key={f.label} value={i}>{f.label}</option>)}
              </select>
            </div>
          </div>
        )}

        {/* Sort */}
        <div className="flex items-center gap-1 mt-3">
          <span className="text-[9px] text-[#9A9590] font-semibold uppercase tracking-wider mr-1">Sort:</span>
          <SortBtn col="marketCap" label="Mkt Cap" />
          <SortBtn col="change1D" label="1D Change" />
          <SortBtn col="roe" label="ROE" />
          <SortBtn col="revenueGrowth" label="Rev Growth" />
          <span className="ml-auto text-[10px] text-[#9A9590]">{filtered.length} result{filtered.length !== 1 ? "s" : ""}</span>
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-center bg-white border border-[#E3DFD5] rounded-2xl my-4 space-y-3 shadow-2xs">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
              <Bot className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-[#1A1917]">
                {query.trim()
                  ? `Initiate Coverage on "${query.trim().toUpperCase()}"`
                  : "No Preset Companies Match Filter"}
              </p>
              <p className="text-xs text-[#7A7569] max-w-md mx-auto mt-1">
                {query.trim()
                  ? `Deploy the autonomous AI swarm to fetch live BSE/NSE filings, build 5-year DCF models, and compute valuation corridors for ${query.trim().toUpperCase()}.`
                  : "Try resetting your sector, market cap, or exchange filters to view preset universe companies."}
              </p>
            </div>
            {query.trim() ? (
              <button
                onClick={() => onLaunchResearch({ name: query.trim(), ticker: query.trim().toUpperCase() })}
                className="flex items-center gap-2 px-5 py-2.5 bg-[#1A1917] hover:bg-[#2E2B24] text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                <Bot className="w-4 h-4 text-amber-400" />
                <span>Launch Live Coverage for {query.trim().toUpperCase()}</span>
              </button>
            ) : (
              <button
                onClick={() => { setQuery(""); setSelectedSector("All Sectors"); setSelectedExchange("All Exchanges"); setSelectedMcapIndex(0); setShowWatchlistOnly(false); }}
                className="mt-2 flex items-center gap-1.5 text-xs text-[#7A7569] hover:text-[#1A1917] font-semibold transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset all filters
              </button>
            )}
          </div>
        ) : (
          filtered.map((company) => (
            <CompanyCard
              key={company.ticker}
              company={company}
              isSelected={selectedCompany?.ticker === company.ticker}
              isWatchlisted={watchlist.has(company.ticker)}
              onClick={() => setSelectedCompany((prev) => prev?.ticker === company.ticker ? null : company)}
              onToggleWatchlist={(e) => handleToggleWatchlist(e, company.ticker)}
            />
          ))
        )}
      </div>

      {/* Sidebar */}
      {selectedCompany && (
        <CompanyDetailSidebar
          company={selectedCompany}
          onClose={() => setSelectedCompany(null)}
          onLaunch={handleLaunch}
          onOpenWorkspace={
            onOpenInWorkspace
              ? () => {
                  onOpenInWorkspace({
                    name: selectedCompany.name,
                    ticker: selectedCompany.ticker,
                  });
                  setSelectedCompany(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
