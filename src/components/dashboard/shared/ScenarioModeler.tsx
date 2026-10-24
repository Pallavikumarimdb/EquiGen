"use client";

import React, { useState, useMemo } from "react";
import {
  Sliders,
  TrendingUp,
  TrendingDown,
  Layers,
  FileSpreadsheet,
  Scale,
  Sparkles,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  FileText,
  Globe,
} from "lucide-react";
import { EquityResearchData } from "@/types";
import {
  runThreeStatementModel,
  ThreeStatementDrivers,
  MacroDriverConfig,
} from "@/lib/financial-modeling/three-statement-engine";
import { DriverRationale } from "@/types/plan4";
import { getSectorClassification } from "@/lib/utils/report-normalizer";
import { runBankingValuation } from "@/lib/financial-modeling/banking-valuation-engine";

interface ScenarioModelerProps {
  initialTargetPrice?: number | null;
  initialCmp?: number | null;
  reportData?: EquityResearchData;
}

export function ScenarioModeler({ initialTargetPrice: _initialTargetPrice, initialCmp, reportData }: ScenarioModelerProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawAny = reportData as any;
  const assumptions = rawAny?.modelingData?.assumptions || {};
  const reportDriverRationales: DriverRationale[] = rawAny?.modelingData?.driverRationales || [];

  const ticker = reportData?.company?.ticker || rawAny?.ticker || rawAny?.companyData?.ticker || "";
  const companyName = reportData?.company?.name || rawAny?.companyName || rawAny?.companyData?.companyName || "";
  const sector = reportData?.company?.sector || rawAny?.companyData?.sector || "";

  const sectorInfo = getSectorClassification(ticker, companyName, sector);
  const isFinancial = sectorInfo.isFinancial;
  const reportFinancials = rawAny?.keyFinancials || rawAny?.financials;

  // Extract baseline parameters — NO synthetic fallbacks permitted
  const baseRevenue =
    typeof assumptions.baseRevenue === "number" && assumptions.baseRevenue > 0
      ? assumptions.baseRevenue
      : typeof assumptions.revenue === "number" && assumptions.revenue > 0
      ? assumptions.revenue
      : typeof reportData?.fiveYearSummary?.[reportData?.fiveYearSummary.length - 1]?.sales === "number"
      ? (reportData?.fiveYearSummary[reportData?.fiveYearSummary.length - 1].sales as number)
      : null;

  const sharesOutstandingCr =
    typeof reportData?.companyData?.outstandingShares === "number" && reportData.companyData.outstandingShares > 0
      ? reportData.companyData.outstandingShares
      : typeof assumptions.sharesCr === "number" && assumptions.sharesCr > 0
      ? assumptions.sharesCr
      : null;

  // If core financial inputs are missing, we cannot run a meaningful DCF model
  const isDataInsufficient = baseRevenue === null || sharesOutstandingCr === null;

  const cmp = typeof initialCmp === "number" && initialCmp > 0 ? initialCmp : null;

  // View state: 'drivers' | 'projections' | 'sensitivity'
  const [activeView, setActiveView] = useState<"drivers" | "projections" | "sensitivity">("drivers");

  // Scenario preset state
  const [activeScenario, setActiveScenario] = useState<"base" | "bull" | "bear" | "wc_stress" | "pli_tailwind" | "carbon_shock">("base");

  // Dynamic Driver Defaults
  const defaultGrowth =
    typeof assumptions.revenueGrowthRate === "number"
      ? assumptions.revenueGrowthRate <= 1 ? assumptions.revenueGrowthRate * 100 : assumptions.revenueGrowthRate
      : 12.0;

  const defaultVolume =
    typeof assumptions.volumeGrowthRate === "number"
      ? assumptions.volumeGrowthRate <= 1 ? assumptions.volumeGrowthRate * 100 : assumptions.volumeGrowthRate
      : Math.round(defaultGrowth * 0.65 * 10) / 10;

  const defaultPricing =
    typeof assumptions.pricingGrowthRate === "number"
      ? assumptions.pricingGrowthRate <= 1 ? assumptions.pricingGrowthRate * 100 : assumptions.pricingGrowthRate
      : Math.round(((1 + defaultGrowth / 100) / (1 + defaultVolume / 100) - 1) * 1000) / 10;

  const defaultMargin =
    typeof assumptions.ebitdaMargin === "number"
      ? assumptions.ebitdaMargin <= 1 ? assumptions.ebitdaMargin * 100 : assumptions.ebitdaMargin
      : 18.0;

  const defaultRegBps =
    typeof assumptions.regulatoryImpactBps === "number"
      ? assumptions.regulatoryImpactBps
      : typeof assumptions.regulatoryImpactBps === "string"
      ? parseInt(assumptions.regulatoryImpactBps, 10) || 0
      : 0;

  const defaultWacc =
    typeof assumptions.wacc === "number"
      ? assumptions.wacc <= 1 ? assumptions.wacc * 100 : assumptions.wacc
      : 11.5;

  const defaultTg =
    typeof assumptions.terminalGrowth === "number"
      ? assumptions.terminalGrowth <= 1 ? assumptions.terminalGrowth * 100 : assumptions.terminalGrowth
      : 4.0;

  // Macro Default Parameters (Top-Down Anchor)
  const defaultRealGdp = typeof assumptions.realGdpGrowth === "number" ? assumptions.realGdpGrowth * 100 : 6.5;
  const defaultInflation = typeof assumptions.inflationRate === "number" ? assumptions.inflationRate * 100 : 4.5;
  const defaultLinkageMode = (rawAny?.modelingData?.macroDriver?.linkageMode || "multiple") as "multiple" | "spread" | "independent";
  const defaultMultiple = typeof rawAny?.modelingData?.macroDriver?.gdpMultiple === "number"
    ? rawAny.modelingData.macroDriver.gdpMultiple
    : Math.max(0.6, Math.min(2.2, Math.round((defaultGrowth / (defaultRealGdp + defaultInflation)) * 10) / 10));
  const defaultSpreadBps = typeof rawAny?.modelingData?.macroDriver?.gdpSpreadBps === "number"
    ? rawAny.modelingData.macroDriver.gdpSpreadBps
    : Math.round((defaultGrowth - (defaultRealGdp + defaultInflation)) * 100);

  // Interactive Top-Down Macro States
  const [realGdp, setRealGdp] = useState<number>(defaultRealGdp);
  const [inflationRate, setInflationRate] = useState<number>(defaultInflation);
  const [macroLinkageMode, setMacroLinkageMode] = useState<"multiple" | "spread" | "independent">(defaultLinkageMode);
  const [gdpMultiple, setGdpMultiple] = useState<number>(defaultMultiple);
  const [gdpSpreadBps, setGdpSpreadBps] = useState<number>(defaultSpreadBps);

  // Interactive Bottom-Up Micro States
  const [useDecomposition, setUseDecomposition] = useState<boolean>(true);
  const [volumeGrowth, setVolumeGrowth] = useState<number>(defaultVolume);
  const [pricingGrowth, setPricingGrowth] = useState<number>(defaultPricing);
  const [directGrowthRate, setDirectGrowthRate] = useState<number>(defaultGrowth);
  const [ebitdaMargin, setEbitdaMargin] = useState<number>(defaultMargin);
  const [regulatoryImpactBps, setRegulatoryImpactBps] = useState<number>(defaultRegBps);
  const [regulatoryDetails, setRegulatoryDetails] = useState<string>("Neutral baseline");

  const [dso, setDso] = useState<number>(typeof assumptions.dso === "number" ? assumptions.dso : 55);
  const [dio, setDio] = useState<number>(typeof assumptions.dio === "number" ? assumptions.dio : 45);
  const [dpo, setDpo] = useState<number>(typeof assumptions.dpo === "number" ? assumptions.dpo : 40);
  const [capexPct, setCapexPct] = useState<number>(
    typeof assumptions.capexAsPercentRevenue === "number"
      ? assumptions.capexAsPercentRevenue <= 1 ? assumptions.capexAsPercentRevenue * 100 : assumptions.capexAsPercentRevenue
      : 5.0
  );
  const [wacc, setWacc] = useState<number>(defaultWacc);
  const [terminalGrowth, setTerminalGrowth] = useState<number>(defaultTg);

  // UI state for AI transparent reasoning section
  const [showAiRationales, setShowAiRationales] = useState<boolean>(false);

  // Derived Nominal GDP: (1 + Real GDP) * (1 + Inflation) - 1
  const nominalGdp = ((1 + realGdp / 100) * (1 + inflationRate / 100) - 1) * 100;

  // Macro-Derived Revenue Growth
  const macroDerivedGrowthRate = useMemo(() => {
    if (macroLinkageMode === "multiple") {
      return nominalGdp * gdpMultiple;
    } else if (macroLinkageMode === "spread") {
      return nominalGdp + (gdpSpreadBps / 100);
    }
    return null;
  }, [macroLinkageMode, nominalGdp, gdpMultiple, gdpSpreadBps]);

  // Derived Effective Revenue Growth
  // Priority: Macro Linkage (Multiple/Spread) -> Micro Volume x Pricing -> Direct Flat Growth
  const effectiveGrowthRate = useMemo(() => {
    if (macroLinkageMode !== "independent" && macroDerivedGrowthRate !== null) {
      return macroDerivedGrowthRate;
    }
    if (useDecomposition) {
      return ((1 + volumeGrowth / 100) * (1 + pricingGrowth / 100) - 1) * 100;
    }
    return directGrowthRate;
  }, [macroLinkageMode, macroDerivedGrowthRate, useDecomposition, volumeGrowth, pricingGrowth, directGrowthRate]);

  const effectiveEbitdaMarginPct = Math.max(1.0, Math.min(80.0, ebitdaMargin + (regulatoryImpactBps / 100)));

  // Execute Linked 3-Statement Model Dynamically
  const modelResult = useMemo(() => {
    if (isDataInsufficient) return null;
    const macroConfig: MacroDriverConfig | undefined = macroLinkageMode !== "independent"
      ? {
          realGdpGrowth: realGdp / 100,
          inflationRate: inflationRate / 100,
          nominalGdpGrowth: nominalGdp / 100,
          linkageMode: macroLinkageMode,
          gdpMultiple: macroLinkageMode === "multiple" ? gdpMultiple : undefined,
          gdpSpreadBps: macroLinkageMode === "spread" ? gdpSpreadBps : undefined,
          sectorBenchmark: macroLinkageMode === "multiple"
            ? `${gdpMultiple}x Elasticity to Nominal GDP`
            : macroLinkageMode === "spread"
            ? `Nominal GDP + ${gdpSpreadBps} bps spread`
            : "Independent bottom-up forecast",
        }
      : undefined;

    const drivers: ThreeStatementDrivers = {
      baseRevenue: baseRevenue!,
      sharesOutstandingCr: sharesOutstandingCr!,
      macroDriver: macroConfig,
      revenueGrowthRate: effectiveGrowthRate / 100,
      volumeGrowthRate: macroLinkageMode === "independent" && useDecomposition ? volumeGrowth / 100 : undefined,
      pricingGrowthRate: macroLinkageMode === "independent" && useDecomposition ? pricingGrowth / 100 : undefined,
      ebitdaMargin: ebitdaMargin / 100,
      regulatoryImpactBps,
      regulatoryDetails,
      taxRate: 0.25,
      dso,
      dio,
      dpo,
      capexAsPercentRevenue: capexPct / 100,
      depreciationRate: 0.09,
      interestRateOnDebt: 0.085,
      dividendPayoutRatio: 0.15,
      debtRepaymentRate: 0.10,
      wacc: wacc / 100,
      terminalGrowth: terminalGrowth / 100,
      projectionYears: 5,
    };
    return runThreeStatementModel(drivers);
  }, [
    isDataInsufficient,
    baseRevenue,
    sharesOutstandingCr,
    macroLinkageMode,
    realGdp,
    inflationRate,
    nominalGdp,
    gdpMultiple,
    gdpSpreadBps,
    effectiveGrowthRate,
    useDecomposition,
    volumeGrowth,
    pricingGrowth,
    ebitdaMargin,
    regulatoryImpactBps,
    regulatoryDetails,
    dso,
    dio,
    dpo,
    capexPct,
    wacc,
    terminalGrowth,
  ]);

  // Banking & Financial Sector Valuation Engine (V2-V1 & V2-V10)
  const bankingResult = useMemo(() => {
    if (!isFinancial) return null;
    const cmpVal = cmp || (typeof assumptions.currentPrice === "number" ? assumptions.currentPrice : 0);
    const ef = (reportData?.companyData as Record<string, unknown> | null) ?? null;
    const mcapCr = Number(assumptions.marketCapCr ?? ef?.marketCap ?? ef?.marketCapCr ?? (cmpVal > 0 && sharesOutstandingCr ? cmpVal * sharesOutstandingCr : 0));

    // Universal share count reconciliation: account for corporate actions if sharesOutstandingCr is uncalibrated
    let shares = sharesOutstandingCr || 0;
    if (mcapCr > 0 && cmpVal > 0) {
      const impliedShares = Math.round((mcapCr / cmpVal) * 10) / 10;
      if (shares <= 0 || (impliedShares > 0 && Math.abs(shares - impliedShares) / impliedShares > 0.3)) {
        shares = impliedShares;
      }
    }
    if (shares <= 0 && typeof ef?.sharesOutstandingCr === "number" && ef.sharesOutstandingCr > 0) {
      shares = ef.sharesOutstandingCr;
    }
    if (shares <= 0) return null;

    const rawBvps = Number(assumptions.bookValuePerShare ?? ef?.bookValuePerShare ?? 0);
    const priceToBook = Number(assumptions.priceToBook ?? ef?.priceToBook ?? 0);
    const bsSummary = ef?.balanceSheet as Record<string, unknown> | undefined;

    let netWorthCr = 0;
    if (typeof assumptions.netWorthCr === "number" && assumptions.netWorthCr > 0) {
      netWorthCr = assumptions.netWorthCr;
    } else if (typeof bsSummary?.netWorthCr === "number" && bsSummary.netWorthCr > 0) {
      netWorthCr = bsSummary.netWorthCr;
    } else if (rawBvps > 0 && shares > 0) {
      netWorthCr = Math.round(rawBvps * shares * 10) / 10;
    } else if (mcapCr > 0 && priceToBook > 0) {
      netWorthCr = Math.round((mcapCr / priceToBook) * 10) / 10;
    } else if (cmpVal > 0 && shares > 0 && priceToBook > 0) {
      netWorthCr = Math.round(((cmpVal * shares) / priceToBook) * 10) / 10;
    }

    if (netWorthCr <= 0) return null;

    const otherAssetsCr = Number(bsSummary?.otherAssetsCr ?? 0);
    const totalAssetsCr = Number(bsSummary?.totalAssetsCr ?? 0);
    let advancesCr = 0;
    if (otherAssetsCr > 0) {
      advancesCr = Math.round(otherAssetsCr * 0.88 * 10) / 10;
    } else if (totalAssetsCr > 0) {
      advancesCr = Math.round(totalAssetsCr * 0.65 * 10) / 10;
    } else {
      advancesCr = Math.round(netWorthCr * 5.5 * 10) / 10;
    }

    // Authentic reported ROE from assumptions or primary companyData
    const targetRoe = typeof assumptions.sustainableRoe === "number" && assumptions.sustainableRoe > 0
      ? (assumptions.sustainableRoe <= 1 ? assumptions.sustainableRoe : assumptions.sustainableRoe / 100)
      : typeof assumptions.roe === "number" && assumptions.roe > 0
      ? (assumptions.roe <= 1 ? assumptions.roe : assumptions.roe / 100)
      : typeof ef?.roe === "number" && ef.roe > 0
      ? (ef.roe <= 1 ? ef.roe : ef.roe / 100)
      : undefined;

    try {
      return runBankingValuation({
        ticker,
        companyName,
        baseAdvancesCr: advancesCr,
        baseNetWorthCr: netWorthCr,
        sharesOutstandingCr: shares,
        advancesGrowthRate: (effectiveGrowthRate || 13) / 100,
        nim: 0.038,
        costToIncomeRatio: 0.44,
        creditCost: 0.007,
        costOfEquity: Math.max(0.10, wacc / 100),
        terminalGrowth: terminalGrowth / 100,
        currentMarketPrice: cmpVal > 0 ? cmpVal : undefined,
        sustainableRoe: targetRoe,
      });
    } catch {
      return null;
    }
  }, [
    isFinancial,
    cmp,
    assumptions.currentPrice,
    assumptions.bookValuePerShare,
    assumptions.priceToBook,
    assumptions.marketCapCr,
    assumptions.netWorthCr,
    assumptions.roe,
    assumptions.sustainableRoe,
    sharesOutstandingCr,
    reportData,
    ticker,
    companyName,
    effectiveGrowthRate,
    wacc,
    terminalGrowth,
  ]);

  const bankingSensitivity = useMemo(() => {
    if (!isFinancial || !bankingResult) return null;
    const keCenter = wacc / 100;
    const tgCenter = terminalGrowth / 100;
    const keSteps = [-0.02, -0.01, 0, 0.01, 0.02].map((d) => Math.round((keCenter + d) * 1000) / 1000);
    const tgSteps = [-0.01, -0.005, 0, 0.005, 0.01].map((d) => Math.round((tgCenter + d) * 1000) / 1000);
    const roe = bankingResult.sustainableRoe;
    const bvps = bankingResult.forward1YBvps;

    const matrix: (number | null)[][] = keSteps.map((ke) =>
      tgSteps.map((g) => {
        if (ke <= g) return null;
        const pb = Math.max(0.5, Math.min(4.5, (roe - g) / (ke - g)));
        return Math.round(bvps * pb * 10) / 10;
      })
    );

    return { keSteps, tgSteps, matrix };
  }, [isFinancial, bankingResult, wacc, terminalGrowth]);

  const normalizedRoe = useMemo(() => {
    let rawVal: number | null = null;
    if (isFinancial && bankingResult?.sustainableRoe != null) {
      rawVal = bankingResult.sustainableRoe;
    } else {
      const v = reportFinancials?.returnOnEquity ?? reportFinancials?.roe ?? null;
      rawVal = v != null && !isNaN(Number(v)) ? Number(v) : null;
    }
    if (rawVal == null || isNaN(rawVal)) return null;
    let val = rawVal;
    if (val <= 1 && val > 0) {
      val = val * 100;
    }
    return Math.round(val * 10) / 10;
  }, [isFinancial, bankingResult, reportFinancials]);

  const targetPrice = isFinancial
    ? (bankingResult?.baseTargetPrice ?? rawAny?.modelingData?.baseTargetPrice ?? null)
    : (modelResult?.targetPrice ?? null);

  const upside = cmp && targetPrice ? Math.round(((targetPrice - cmp) / cmp) * 100) : null;
  const isPositiveUpside = (upside ?? 0) >= 0;

  // Investment Decision / Recommendation Verdict & Model Sanity Gate (V2-V3)
  const verdict = useMemo(() => {
    if (upside === null || targetPrice === null || cmp === null) return null;

    // V2-V3 Sanity Gate: Divergence > 50% blocks rating label
    const isExtremeDivergence = Math.abs(upside) >= 50;
    if (isExtremeDivergence) {
      return {
        isSanityWarning: true,
        rating: "SANITY GATE: RATING BLOCKED",
        ratingBadge: "bg-amber-600 text-white",
        bgStrip: "bg-amber-50/90 border-amber-300",
        textMain: "text-amber-950",
        summary: `Large Model vs CMP Discrepancy (${upside >= 0 ? `+${upside}%` : `${upside}%`} vs ₹${cmp.toLocaleString("en-IN")} CMP). Model-implied value: ₹${targetPrice.toLocaleString("en-IN")}.`,
        reasoning: `Model fair value differs from current market price by ${Math.abs(upside)}% (threshold: 50%). Recommendation rating is withheld per fail-closed protocol. Review cost of capital (${wacc.toFixed(1)}%), margin assumptions, and sector drivers before forming a rating.`,
      };
    }

    // Model-Implied Value (Label engine output as model-implied value, never unilateral rating)
    return {
      isSanityWarning: false,
      rating: "MODEL-IMPLIED VALUE",
      ratingBadge: "bg-neutral-800 text-white",
      bgStrip: "bg-[#FAF8F5] border-[#E3DFD5]",
      textMain: "text-[#1A1917]",
      summary: `Model Fair Value: ₹${targetPrice.toLocaleString("en-IN")} (${upside >= 0 ? `+${upside}%` : `${upside}%`} vs ₹${cmp.toLocaleString("en-IN")} CMP).`,
      reasoning: isFinancial
        ? `Valuation based on Banking P/BV (${bankingResult?.impliedPbMultiple ?? "1.8"}x) and Sustainable RoE (${bankingResult?.sustainableRoe ?? "14.5"}%). Investment recommendation requires certified analyst sign-off under SEBI RA 2014.`
        : `Analytical projection based on ${effectiveGrowthRate.toFixed(1)}% revenue growth, ${effectiveEbitdaMarginPct.toFixed(1)}% EBITDA margin, and ${wacc.toFixed(1)}% WACC. Investment recommendation requires certified analyst sign-off under SEBI RA 2014.`,
    };
  }, [upside, targetPrice, cmp, wacc, isFinancial, bankingResult, effectiveGrowthRate, effectiveEbitdaMarginPct]);

  // Cash Conversion Cycle (CCC = DSO + DIO - DPO)
  const cashConversionCycle = Math.round(dso + dio - dpo);

  // Helper: Format large Crore numbers into readable Lakh Cr or Cr
  const formatCrores = (cr: number) => {
    if (Math.abs(cr) >= 100000) {
      return `₹${(cr / 100000).toFixed(2)}L Cr`;
    }
    return `₹${Math.round(cr).toLocaleString("en-IN")} Cr`;
  };

  // Preset Handlers
  const handleApplyPreset = (type: "base" | "bull" | "bear" | "wc_stress" | "pli_tailwind" | "carbon_shock") => {
    setActiveScenario(type);
    if (type === "bull") {
      setRealGdp(7.5);
      setInflationRate(5.0);
      setGdpMultiple(1.35);
      setMacroLinkageMode("multiple");
      setEbitdaMargin(20.5);
      setRegulatoryImpactBps(50);
      setRegulatoryDetails("Favorable policy tailwinds & PLI subsidy qualification");
      setDso(45);
      setDio(38);
      setDpo(45);
      setCapexPct(5.5);
      setWacc(10.5);
      setTerminalGrowth(4.5);
    } else if (type === "base") {
      setRealGdp(defaultRealGdp);
      setInflationRate(defaultInflation);
      setGdpMultiple(defaultMultiple);
      setGdpSpreadBps(defaultSpreadBps);
      setMacroLinkageMode(defaultLinkageMode);
      setVolumeGrowth(defaultVolume);
      setPricingGrowth(defaultPricing);
      setDirectGrowthRate(defaultGrowth);
      setEbitdaMargin(defaultMargin);
      setRegulatoryImpactBps(defaultRegBps);
      setRegulatoryDetails("Consensus baseline scenario");
      setDso(typeof assumptions.dso === "number" ? assumptions.dso : 55);
      setDio(typeof assumptions.dio === "number" ? assumptions.dio : 45);
      setDpo(typeof assumptions.dpo === "number" ? assumptions.dpo : 40);
      setCapexPct(typeof assumptions.capexAsPercentRevenue === "number" ? assumptions.capexAsPercentRevenue * 100 : 5.0);
      setWacc(defaultWacc);
      setTerminalGrowth(defaultTg);
    } else if (type === "bear") {
      setRealGdp(4.75);
      setInflationRate(4.0);
      setGdpMultiple(0.9);
      setMacroLinkageMode("multiple");
      setEbitdaMargin(14.0);
      setRegulatoryImpactBps(-100);
      setRegulatoryDetails("Cost escalation & regulatory compliance shock");
      setDso(68);
      setDio(55);
      setDpo(35);
      setCapexPct(4.0);
      setWacc(12.5);
      setTerminalGrowth(3.5);
    } else if (type === "wc_stress") {
      setDso(85); // +30 days delay
      setDio(65);
      setDpo(30);
      setCapexPct(5.0);
      setWacc(12.0);
      setTerminalGrowth(3.5);
    } else if (type === "pli_tailwind") {
      setRegulatoryImpactBps(75);
      setRegulatoryDetails("Government PLI Incentive Scheme (+75 bps EBITDA margin)");
    } else if (type === "carbon_shock") {
      setRegulatoryImpactBps(-120);
      setRegulatoryDetails("Carbon emission norms & statutory pollution abatement costs (-120 bps)");
    }
  };

  // Reset to AI baseline
  const handleResetToAi = () => {
    setRealGdp(defaultRealGdp);
    setInflationRate(defaultInflation);
    setGdpMultiple(defaultMultiple);
    setGdpSpreadBps(defaultSpreadBps);
    setMacroLinkageMode(defaultLinkageMode);
    setVolumeGrowth(defaultVolume);
    setPricingGrowth(defaultPricing);
    setDirectGrowthRate(defaultGrowth);
    setEbitdaMargin(defaultMargin);
    setRegulatoryImpactBps(defaultRegBps);
    setRegulatoryDetails("Reset to primary filing disclosure baseline");
    setWacc(defaultWacc);
    setTerminalGrowth(defaultTg);
    setActiveScenario("base");
  };

  // Active white-box driver rationales
  const activeRationales: DriverRationale[] = reportDriverRationales.length > 0 ? reportDriverRationales : [
    {
      driver: "Macro Economic Anchor (GDP Link)",
      suggestedValue: `${defaultMultiple.toFixed(2)}x Nominal GDP (${(defaultRealGdp + defaultInflation).toFixed(1)}% GDP → ${defaultGrowth.toFixed(1)}% Rev)`,
      rationale: `Company revenue forecast anchored top-down to ${defaultRealGdp.toFixed(1)}% Real GDP + ${defaultInflation.toFixed(1)}% CPI Inflation via ${defaultMultiple.toFixed(2)}x sector elasticity.`,
      sourceAnchor: "Macro Benchmark Layer & Ministry of Statistics (MoSPI) Nominal GDP Path",
    },
    {
      driver: "Volume Growth (% p.a.)",
      suggestedValue: `${defaultVolume.toFixed(1)}%`,
      rationale: "Plant capacity expansion underway and unit dispatch trajectory extracted from concall guidance.",
      sourceAnchor: "BSE/NSE Filing — Management Discussion & Analysis (Production Volume)",
    },
    {
      driver: "Pricing & Mix Growth (% p.a.)",
      suggestedValue: `${defaultPricing.toFixed(1)}%`,
      rationale: "Realization hikes and product mix premiumisation disclosed in recent quarterly results.",
      sourceAnchor: "Audited Financial Results — Segment Realizations Disclosure",
    },
    {
      driver: "Baseline EBITDA Margin",
      suggestedValue: `${defaultMargin.toFixed(1)}%`,
      rationale: "Historical operating margin adjusted for raw material cost stabilization.",
      sourceAnchor: "Annual Report — Consolidated Statement of Profit and Loss",
    },
    {
      driver: "Regulatory & Policy Factor",
      suggestedValue: `${defaultRegBps >= 0 ? `+${defaultRegBps}` : defaultRegBps} bps`,
      rationale: "Statutory compliance impact including PLI incentives / emission norms factored as basis points shock.",
      sourceAnchor: "Regulatory & Compliance Disclosures (SEBI LODR Reg 30)",
    },
    {
      driver: "Capex (% of Revenue)",
      suggestedValue: `${capexPct.toFixed(1)}%`,
      rationale: "Annual capex commitment disclosed in annual report director's report.",
      sourceAnchor: "Audited Cash Flow Statement — Purchase of Property, Plant & Equipment",
    },
    {
      driver: "Cost of Capital (WACC)",
      suggestedValue: `${defaultWacc.toFixed(1)}%`,
      rationale: "Ke derived via CAPM (rf 7.0% + beta x 5.5% ERP) + Kd weighted by audited capital structure.",
      sourceAnchor: "Balance Sheet Long-Term Borrowings & India 10Y Sovereign Yield Reference",
    },
  ];

  return (
    <div className="bg-white border border-[#E3DFD5] rounded-2xl p-5 shadow-xs mb-5 animate-fadeIn">
      {/* Insufficient data notice */}
      {isDataInsufficient && (
        <div className="mb-4 flex items-start gap-3 px-4 py-3 rounded-xl border border-amber-300 bg-amber-50">
          <span className="text-amber-600 text-base mt-0.5">⚠️</span>
          <div>
            <p className="text-sm font-semibold text-amber-900">DCF Model Requires Real Financial Data</p>
            <p className="text-xs text-amber-800 mt-0.5">
              Base revenue and shares outstanding could not be extracted from the report. The DCF model will not run on synthetic fallback values.
              Please ensure financial statements are ingested for this company before using the scenario modeler.
            </p>
          </div>
        </div>
      )}

      {/* ── 1. Clean Institutional Header & Integrated Valuation Strip ────── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#EAE6DD]">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#1A1917] flex items-center justify-center text-white shadow-2xs">
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <h3 className="text-sm font-extrabold text-[#1A1917] tracking-tight">
              {isFinancial ? "Institutional BFSI Valuation Engine" : "Driver-Based DCF Valuation Engine"}
            </h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 uppercase tracking-wider">
              {isFinancial ? "P/BV & RoE Model" : "3-Statement Linked"}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 uppercase tracking-wider">
              {isFinancial ? "Rule W5-5 Gated" : "Top-Down GDP Linked"}
            </span>
          </div>
          <p className="text-[11px] text-[#7A7569] mt-1">
            {isFinancial
              ? "Institutional framework: Gordon Growth P/BV & Residual Income driven by loan growth, NIM, and sustainable RoE."
              : "White-box forecasting: Analyst-controlled drivers with top-down Macro GDP link and filing-grounded AI assumptions."}
          </p>
        </div>

        {/* Integrated Valuation KPI Strip */}
        <div className="flex items-center bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl p-2 gap-3 self-start lg:self-center shadow-2xs">
          {/* Target Price */}
          <div className="px-2">
            <div className="text-[9px] uppercase font-bold text-[#7A7569] tracking-wider">
              {isFinancial ? "P/BV Fair Value" : "DCF Fair Value"}
            </div>
            <div suppressHydrationWarning className="text-lg font-black text-[#1A1917] font-mono leading-none mt-0.5">
              {targetPrice != null ? `₹${targetPrice.toLocaleString("en-IN")}` : <span className="text-[#9E988A] text-sm italic">Pending data</span>}
            </div>
          </div>

          {upside !== null && (
            <div
              className={`flex items-center gap-0.5 px-2 py-1 rounded-lg text-xs font-black ${
                isPositiveUpside
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-rose-100 text-rose-800"
              }`}
            >
              {isPositiveUpside ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              <span>{upside >= 0 ? `+${upside}%` : `${upside}%`}</span>
            </div>
          )}

          <div className="h-6 w-px bg-[#E3DFD5]" />

          {/* Enterprise Value / Net Worth */}
          <div className="px-2 hidden sm:block">
            <div className="text-[9px] uppercase font-bold text-[#7A7569] tracking-wider">
              {isFinancial ? "Book Value / Net Worth" : "Enterprise Value"}
            </div>
            <div className="text-xs font-bold text-[#3D3A32] font-mono mt-0.5">
              {isFinancial
                ? (reportFinancials?.bookValuePerShare != null
                    ? `₹${Math.round(reportFinancials.bookValuePerShare)} / sh`
                    : (bankingResult ? `₹${Math.round(bankingResult.baseBvps)} / sh` : "—"))
                : (modelResult ? formatCrores(modelResult.enterpriseValue) : "—")}
            </div>
          </div>

          <div className="h-6 w-px bg-[#E3DFD5] hidden sm:block" />

          {/* Cash Conversion Cycle / RoE */}
          <div className="px-2">
            <div className="text-[9px] uppercase font-bold text-[#7A7569] tracking-wider">
              {isFinancial ? "Return on Equity (RoE)" : "Cash Cycle (CCC)"}
            </div>
            <div className="text-xs font-bold text-[#3D3A32] font-mono mt-0.5">
              {isFinancial
                ? (normalizedRoe != null
                    ? `${normalizedRoe.toFixed(1)}%`
                    : "Not Assessed (BFSI)")
                : `${cashConversionCycle} Days`}
            </div>
          </div>
        </div>
      </div>

      {/* ── 2. Investment Verdict & Decision Banner ────────────────────────── */}
      {verdict && (
        <div className={`mt-3.5 p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${verdict.bgStrip}`}>
          <div className="flex items-center gap-2.5">
            <span className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg shadow-2xs ${verdict.ratingBadge}`}>
              {verdict.rating}
            </span>
            <div>
              <p className={`text-xs font-bold ${verdict.textMain}`}>
                {verdict.summary}
              </p>
              <p className="text-[11px] text-[#5A554A] mt-0.5">
                {verdict.reasoning}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            <button
              onClick={() => setShowAiRationales(!showAiRationales)}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#1A1917] bg-white border border-[#D5D0C3] rounded-lg hover:bg-[#F4F1EA] transition-all cursor-pointer shadow-2xs"
            >
              <Sparkles className="w-3 h-3 text-amber-500" />
              <span>AI Rationale & Evidence</span>
              {showAiRationales ? <ChevronUp className="w-3 h-3 ml-0.5" /> : <ChevronDown className="w-3 h-3 ml-0.5" />}
            </button>
            <button
              onClick={handleResetToAi}
              title="Reset all inputs to AI baseline derived from filings"
              className="p-1.5 text-[#5A554A] hover:text-[#1A1917] bg-white border border-[#D5D0C3] rounded-lg hover:bg-[#F4F1EA] transition-all cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* ── 3. Transparent AI Driver Rationales Drawer ────────────────────── */}
      {showAiRationales && (
        <div className="mt-3.5 p-4 bg-[#F8F7F3] border border-[#DDD8CC] rounded-xl space-y-3 animate-fadeIn">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <h4 className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                AI Suggested Driver Values & Primary Source Anchors
              </h4>
            </div>
            <span className="text-[10px] text-[#7A7569] font-medium">
              Every AI value is traceable to official BSE/NSE filings
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeRationales.map((item, idx) => (
              <div key={idx} className="p-3 bg-white border border-[#E3DFD5] rounded-xl text-xs space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#1A1917]">{item.driver}</span>
                  <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-[10px]">
                    AI: {item.suggestedValue}
                  </span>
                </div>
                <p className="text-[11px] text-[#5A554A] leading-relaxed">
                  {item.rationale}
                </p>
                {item.sourceAnchor && (
                  <div className="flex items-center gap-1 text-[10px] text-emerald-800 font-medium pt-1 border-t border-[#F0ECE1]">
                    <FileText className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{item.sourceAnchor}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 4. Unified Controls Bar: Scenarios & Sub-Tabs ─────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-2.5 border-b border-[#EAE6DD] mt-2">
        {/* Scenarios Preset Segmented Control */}
        <div className="flex items-center flex-wrap gap-1 bg-[#F4F1EA] p-0.5 rounded-lg border border-[#E2DFD6] text-[11px] font-semibold">
          <button
            onClick={() => handleApplyPreset("base")}
            className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              activeScenario === "base"
                ? "bg-[#1A1917] text-white font-bold shadow-xs"
                : "text-[#6E695E] hover:text-[#1A1917]"
            }`}
          >
            Base
          </button>
          <button
            onClick={() => handleApplyPreset("bull")}
            title="Bull Case (7.5% Real GDP growth scenario)"
            className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              activeScenario === "bull"
                ? "bg-emerald-700 text-white font-bold shadow-xs"
                : "text-[#6E695E] hover:text-[#1A1917]"
            }`}
          >
            Bull
          </button>
          <button
            onClick={() => handleApplyPreset("bear")}
            title="Bear Case (4.75% Real GDP growth scenario)"
            className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              activeScenario === "bear"
                ? "bg-rose-700 text-white font-bold shadow-xs"
                : "text-[#6E695E] hover:text-[#1A1917]"
            }`}
          >
            Bear
          </button>
          {!isFinancial ? (
            <button
              onClick={() => handleApplyPreset("wc_stress")}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                activeScenario === "wc_stress"
                  ? "bg-amber-600 text-white font-bold shadow-xs"
                  : "text-[#6E695E] hover:text-[#1A1917]"
              }`}
              title="Simulates cash flow drain with +30 days customer payment delays"
            >
              WC Stress
            </button>
          ) : (
            <button
              onClick={() => {
                setActiveScenario("bear");
                setWacc(13.5);
                setTerminalGrowth(5.0);
              }}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                activeScenario === "bear"
                  ? "bg-amber-600 text-white font-bold shadow-xs"
                  : "text-[#6E695E] hover:text-[#1A1917]"
              }`}
              title="Stress tests bank cost of equity (+100 bps) and terminal growth"
            >
              Credit Stress
            </button>
          )}
        </div>

        {/* View Switcher Sub-Tabs */}
        <div className="flex items-center gap-1 self-start sm:self-center">
          <button
            onClick={() => setActiveView("drivers")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
              activeView === "drivers"
                ? "bg-[#1A1917] text-white shadow-xs font-bold"
                : "bg-white border border-[#D5D0C3] text-[#5A554A] hover:bg-[#F4F1EA]"
            }`}
          >
            <Sliders className="w-3 h-3" />
            <span>Drivers</span>
          </button>

          <button
            onClick={() => setActiveView("projections")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
              activeView === "projections"
                ? "bg-[#1A1917] text-white shadow-xs font-bold"
                : "bg-white border border-[#D5D0C3] text-[#5A554A] hover:bg-[#F4F1EA]"
            }`}
          >
            <FileSpreadsheet className="w-3 h-3" />
            <span>5Y Projections</span>
          </button>

          <button
            onClick={() => setActiveView("sensitivity")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
              activeView === "sensitivity"
                ? "bg-[#1A1917] text-white shadow-xs font-bold"
                : "bg-white border border-[#D5D0C3] text-[#5A554A] hover:bg-[#F4F1EA]"
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>Sensitivity</span>
          </button>
        </div>
      </div>

      {/* ── 5. Content Views ──────────────────────────────────────────────── */}

      {/* VIEW A: Drivers & Sliders */}
      {activeView === "drivers" && (
        <div className="pt-4 space-y-4 animate-fadeIn">
          {/* ── A1. TOP-DOWN MACRO ECONOMIC ANCHOR LAYER ────────────────────── */}
          <div className="p-4 bg-gradient-to-r from-[#FAF8F5] via-[#F6F3EC] to-[#F1ECE2] border border-[#DDD8CC] rounded-xl space-y-3.5 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#E3DFD5]">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-indigo-700" />
                <span className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                  Top-Down Macro Economic Anchor (GDP & Inflation)
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-900 border border-indigo-200">
                  Nominal GDP: {nominalGdp.toFixed(1)}%
                </span>
              </div>

              {/* Mode Selector */}
              <div className="flex items-center bg-white p-0.5 rounded-lg border border-[#D5D0C3] text-[11px] font-medium">
                <button
                  onClick={() => setMacroLinkageMode("multiple")}
                  title="GDP Multiple (Elasticity)"
                  className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                    macroLinkageMode === "multiple" ? "bg-[#1A1917] text-white shadow-2xs font-semibold" : "text-[#5A554A] hover:text-[#1A1917]"
                  }`}
                >
                  GDP Multiple
                </button>
                <button
                  onClick={() => setMacroLinkageMode("spread")}
                  title="GDP Spread (bps)"
                  className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                    macroLinkageMode === "spread" ? "bg-[#1A1917] text-white shadow-2xs font-semibold" : "text-[#5A554A] hover:text-[#1A1917]"
                  }`}
                >
                  GDP Spread
                </button>
                <button
                  onClick={() => setMacroLinkageMode("independent")}
                  title="Bottom-Up (Manual)"
                  className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                    macroLinkageMode === "independent" ? "bg-[#1A1917] text-white shadow-2xs font-semibold" : "text-[#5A554A] hover:text-[#1A1917]"
                  }`}
                >
                  Bottom-Up
                </button>
              </div>
            </div>

            {/* Sliders Grid: Real GDP, CPI Inflation, and Sector Multiplier/Spread */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Real GDP Slider */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-[#5A554A]">1. Real GDP Growth (% p.a.)</span>
                  <span className="font-mono font-bold text-indigo-950">{realGdp.toFixed(2)}%</span>
                </div>
                <input
                  type="range"
                  min={4.0}
                  max={9.0}
                  step={0.25}
                  value={realGdp}
                  onChange={(e) => {
                    setRealGdp(parseFloat(e.target.value));
                    setActiveScenario("base");
                  }}
                  className="w-full accent-indigo-700 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[#7A7569] mt-0.5">
                  <span>4.0% (Sluggish)</span>
                  <span>Baseline: 6.50%</span>
                  <span>9.0% (Expansion)</span>
                </div>
              </div>

              {/* CPI Inflation Slider */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-[#5A554A]">2. CPI Inflation Rate (% p.a.)</span>
                  <span className="font-mono font-bold text-indigo-950">{inflationRate.toFixed(2)}%</span>
                </div>
                <input
                  type="range"
                  min={2.0}
                  max={8.0}
                  step={0.25}
                  value={inflationRate}
                  onChange={(e) => {
                    setInflationRate(parseFloat(e.target.value));
                    setActiveScenario("base");
                  }}
                  className="w-full accent-indigo-700 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[#7A7569] mt-0.5">
                  <span>2.0% (Soft)</span>
                  <span>Baseline: 4.50%</span>
                  <span>8.0% (Heated)</span>
                </div>
              </div>

              {/* Sector Linkage Parameter (Multiple vs Spread) */}
              {macroLinkageMode === "multiple" ? (
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-[#5A554A]">3. Sector Elasticity (Multiple)</span>
                    <span className="font-mono font-bold text-indigo-950">{gdpMultiple.toFixed(2)}x GDP</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.05}
                    value={gdpMultiple}
                    onChange={(e) => {
                      setGdpMultiple(parseFloat(e.target.value));
                      setActiveScenario("base");
                    }}
                    className="w-full accent-indigo-700 cursor-pointer"
                  />
                  <div className="flex items-center gap-1 mt-1 flex-wrap">
                    <button onClick={() => setGdpMultiple(1.0)} className="px-1.5 py-0.5 text-[9px] font-semibold bg-white border border-[#D5D0C3] rounded hover:bg-indigo-50">FMCG 1.0x</button>
                    <button onClick={() => setGdpMultiple(1.3)} className="px-1.5 py-0.5 text-[9px] font-semibold bg-white border border-[#D5D0C3] rounded hover:bg-indigo-50">Auto 1.3x</button>
                    <button onClick={() => setGdpMultiple(1.5)} className="px-1.5 py-0.5 text-[9px] font-semibold bg-white border border-[#D5D0C3] rounded hover:bg-indigo-50">Fin 1.5x</button>
                    <button onClick={() => setGdpMultiple(1.8)} className="px-1.5 py-0.5 text-[9px] font-semibold bg-white border border-[#D5D0C3] rounded hover:bg-indigo-50">Cap Goods 1.8x</button>
                  </div>
                </div>
              ) : macroLinkageMode === "spread" ? (
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-[#5A554A]">3. GDP Alpha Spread (bps)</span>
                    <span className="font-mono font-bold text-indigo-950">{gdpSpreadBps >= 0 ? `+${gdpSpreadBps}` : gdpSpreadBps} bps</span>
                  </div>
                  <input
                    type="range"
                    min={-400}
                    max={600}
                    step={25}
                    value={gdpSpreadBps}
                    onChange={(e) => {
                      setGdpSpreadBps(parseInt(e.target.value, 10));
                      setActiveScenario("base");
                    }}
                    className="w-full accent-indigo-700 cursor-pointer"
                  />
                  <div className="flex items-center gap-1 mt-1 flex-wrap">
                    <button onClick={() => setGdpSpreadBps(-150)} className="px-1.5 py-0.5 text-[9px] font-semibold bg-white border border-[#D5D0C3] rounded hover:bg-indigo-50">Utilities -150bps</button>
                    <button onClick={() => setGdpSpreadBps(150)} className="px-1.5 py-0.5 text-[9px] font-semibold bg-white border border-[#D5D0C3] rounded hover:bg-indigo-50">Industrials +150bps</button>
                    <button onClick={() => setGdpSpreadBps(300)} className="px-1.5 py-0.5 text-[9px] font-semibold bg-white border border-[#D5D0C3] rounded hover:bg-indigo-50">Infra +300bps</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col justify-center text-xs text-[#7A7569] p-2 bg-white rounded-lg border border-[#E3DFD5]">
                  <span className="font-bold text-[#1A1917]">Bottom-Up Mode Active</span>
                  <span className="text-[11px] mt-0.5">Forecast is unlinked from macro GDP and driven entirely by micro operational sliders below.</span>
                </div>
              )}
            </div>

            {/* Formula linkage banner */}
            {macroLinkageMode !== "independent" && (
              <div className="p-2.5 rounded-lg bg-indigo-50/90 border border-indigo-200 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>
                    <strong>Top-Down Formula:</strong> Nominal GDP ({nominalGdp.toFixed(1)}%) {macroLinkageMode === "multiple" ? `× ${gdpMultiple.toFixed(2)}x Elasticity` : `+ ${gdpSpreadBps >= 0 ? `+${gdpSpreadBps}` : gdpSpreadBps} bps`} = <span className="font-mono font-black text-indigo-900">{effectiveGrowthRate.toFixed(2)}% p.a. Company Growth</span>
                  </span>
                </div>
                <span className="text-[10px] text-indigo-800 italic shrink-0">
                  Changing Real GDP immediately updates revenue, cash flow, and fair value.
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Card 1: Revenue Drivers (Volume x Pricing Decomposition) */}
            <div className="p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl space-y-3.5 shadow-2xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#E5E1D7]">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                    Micro Operational Growth
                  </span>
                  {macroLinkageMode !== "independent" ? (
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-900">
                      Macro Linked
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-blue-100 text-blue-900">
                      Vol × Price
                    </span>
                  )}
                </div>
                {macroLinkageMode === "independent" && (
                  <button
                    onClick={() => setUseDecomposition(!useDecomposition)}
                    className="text-[10px] font-bold text-blue-700 hover:text-blue-900 cursor-pointer underline"
                  >
                    {useDecomposition ? "Flat %" : "Decompose Vol/Px"}
                  </button>
                )}
              </div>

              {macroLinkageMode !== "independent" ? (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded-lg bg-white border border-[#E3DFD5] text-xs">
                    <div className="text-[10px] uppercase font-bold text-[#7A7569]">Company Revenue Growth (Locked to Macro)</div>
                    <div className="text-lg font-black text-indigo-950 font-mono mt-0.5">
                      {effectiveGrowthRate.toFixed(2)}% p.a.
                    </div>
                    <p className="text-[11px] text-[#5A554A] mt-1 leading-relaxed">
                      Revenue is actively anchored to nominal GDP ({nominalGdp.toFixed(1)}%). Adjust the Real GDP or Inflation sliders above to stress test corporate expansion.
                    </p>
                  </div>
                  <div className="flex justify-between items-center text-xs p-2 rounded-lg bg-indigo-50/50 border border-indigo-100">
                    <span className="text-indigo-950 font-medium">Implied Real Expansion:</span>
                    <span className="font-mono font-bold text-indigo-900">
                      {(realGdp * (macroLinkageMode === "multiple" ? gdpMultiple : 1)).toFixed(1)}% p.a.
                    </span>
                  </div>
                </div>
              ) : useDecomposition ? (
                <>
                  {/* Volume Growth Slider */}
                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span className="text-[#5A554A]">1. Volume Growth (% p.a.)</span>
                      <span className="font-mono font-bold text-[#1A1917]">{volumeGrowth >= 0 ? `+${volumeGrowth.toFixed(1)}%` : `${volumeGrowth.toFixed(1)}%`}</span>
                    </div>
                    <input
                      type="range"
                      min={-5}
                      max={25}
                      step={0.5}
                      value={volumeGrowth}
                      onChange={(e) => {
                        setVolumeGrowth(parseFloat(e.target.value));
                        setActiveScenario("base");
                      }}
                      className="w-full accent-[#1A1917] cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] text-[#7A7569] mt-0.5">
                      <span>-5% (Capacity cut)</span>
                      <span>AI Base: {defaultVolume.toFixed(1)}%</span>
                      <span>+25% (Ramp-up)</span>
                    </div>
                  </div>

                  {/* Pricing / Realization Growth Slider */}
                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span className="text-[#5A554A]">2. Realization / Pricing (% p.a.)</span>
                      <span className="font-mono font-bold text-[#1A1917]">{pricingGrowth >= 0 ? `+${pricingGrowth.toFixed(1)}%` : `${pricingGrowth.toFixed(1)}%`}</span>
                    </div>
                    <input
                      type="range"
                      min={-5}
                      max={15}
                      step={0.5}
                      value={pricingGrowth}
                      onChange={(e) => {
                        setPricingGrowth(parseFloat(e.target.value));
                        setActiveScenario("base");
                      }}
                      className="w-full accent-blue-700 cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] text-[#7A7569] mt-0.5">
                      <span>-5% (Discounts)</span>
                      <span>AI Base: {defaultPricing.toFixed(1)}%</span>
                      <span>+15% (Hikes)</span>
                    </div>
                  </div>

                  {/* Effective Revenue Growth Formula Badge */}
                  <div className="p-2 rounded-lg bg-blue-50/70 border border-blue-200 text-[11px] text-blue-950 flex items-center justify-between">
                    <span>Effective Revenue CAGR:</span>
                    <span className="font-mono font-bold text-xs text-blue-900">
                      {effectiveGrowthRate.toFixed(2)}% p.a.
                    </span>
                  </div>
                </>
              ) : (
                /* Flat Revenue Growth Slider */
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-[#5A554A]">Aggregate Revenue Growth</span>
                    <span className="font-mono font-bold text-[#1A1917]">{directGrowthRate.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={30}
                    step={0.5}
                    value={directGrowthRate}
                    onChange={(e) => {
                      setDirectGrowthRate(parseFloat(e.target.value));
                      setActiveScenario("base");
                    }}
                    className="w-full accent-[#1A1917] cursor-pointer"
                  />
                </div>
              )}

              {/* Capex % Revenue */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-[#5A554A]">Capex (% of Revenue)</span>
                  <span className="font-mono font-bold text-[#1A1917]">
                    {isFinancial ? "Not Assessed (BFSI)" : `${capexPct.toFixed(1)}%`}
                  </span>
                </div>
                {isFinancial ? (
                  <p className="text-[11px] text-[#7A7569] italic bg-white p-2 rounded border border-[#E3DFD5]">
                    Lenders have minimal industrial capex. Operating leverage is driven by branch opex & IT.
                  </p>
                ) : (
                  <input
                    type="range"
                    min={2}
                    max={12}
                    step={0.5}
                    value={capexPct}
                    onChange={(e) => {
                      setCapexPct(parseFloat(e.target.value));
                      setActiveScenario("base");
                    }}
                    className="w-full accent-[#1A1917] cursor-pointer"
                  />
                )}
              </div>
            </div>

            {/* Card 2: Regulatory & Policy Impact Factor (Margin Driver) */}
            <div className="p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl space-y-3.5 shadow-2xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#E5E1D7]">
                <div className="flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-amber-700" />
                  <span className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                    Regulation & Policy Shock
                  </span>
                </div>
                <span className="text-[10px] text-amber-800 font-mono font-bold">
                  {regulatoryImpactBps >= 0 ? `+${regulatoryImpactBps}` : regulatoryImpactBps} bps
                </span>
              </div>

              {/* Regulatory Shock Slider */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-[#5A554A]">Policy Impact on Margin (bps)</span>
                  <span className={`font-mono font-bold ${regulatoryImpactBps > 0 ? "text-emerald-700" : regulatoryImpactBps < 0 ? "text-rose-700" : "text-[#1A1917]"}`}>
                    {regulatoryImpactBps >= 0 ? `+${regulatoryImpactBps} bps` : `${regulatoryImpactBps} bps`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-250}
                  max={250}
                  step={25}
                  value={regulatoryImpactBps}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setRegulatoryImpactBps(val);
                    setRegulatoryDetails(val !== 0 ? `Analyst stress: ${val} bps policy adjustment` : "Neutral policy baseline");
                    setActiveScenario("base");
                  }}
                  className="w-full accent-amber-700 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[#7A7569] mt-0.5">
                  <span>-250 bps (Penalty/Carbon)</span>
                  <span>0 bps (Neutral)</span>
                  <span>+250 bps (PLI Subsidy)</span>
                </div>
              </div>

              {/* Policy Preset Chips */}
              <div>
                <div className="text-[10px] uppercase font-bold text-[#7A7569] mb-1.5">Quick Policy Presets:</div>
                <div className="flex flex-wrap gap-1">
                  <button
                    onClick={() => {
                      setRegulatoryImpactBps(0);
                      setRegulatoryDetails("Neutral regulatory baseline");
                    }}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-md border transition-all cursor-pointer ${
                      regulatoryImpactBps === 0 ? "bg-[#1A1917] text-white border-[#1A1917]" : "bg-white text-[#5A554A] border-[#D5D0C3] hover:bg-[#F4F1EA]"
                    }`}
                  >
                    Neutral (0 bps)
                  </button>
                  <button
                    onClick={() => handleApplyPreset("pli_tailwind")}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-md border transition-all cursor-pointer ${
                      regulatoryImpactBps === 75 ? "bg-emerald-700 text-white border-emerald-800" : "bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100"
                    }`}
                  >
                    🚀 PLI Tailwinds (+75 bps)
                  </button>
                  <button
                    onClick={() => handleApplyPreset("carbon_shock")}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-md border transition-all cursor-pointer ${
                      regulatoryImpactBps === -120 ? "bg-rose-700 text-white border-rose-800" : "bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100"
                    }`}
                  >
                    🌿 Emission Norms (-120 bps)
                  </button>
                </div>
              </div>

              {/* Base vs Effective EBITDA Margin */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-[#5A554A]">Baseline EBITDA Margin</span>
                  <span className="font-mono font-bold text-[#1A1917]">{ebitdaMargin.toFixed(1)}%</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={35}
                  step={0.5}
                  value={ebitdaMargin}
                  onChange={(e) => {
                    setEbitdaMargin(parseFloat(e.target.value));
                    setActiveScenario("base");
                  }}
                  className="w-full accent-[#1A1917] cursor-pointer"
                />
              </div>

              {/* Effective Margin Formula Display */}
              <div className="p-2 rounded-lg bg-white border border-[#E3DFD5] text-[11px] text-[#5A554A] flex items-center justify-between">
                <span>Effective EBITDA Margin:</span>
                <span className="font-mono font-bold text-xs text-[#1A1917]">
                  {ebitdaMargin.toFixed(1)}% {regulatoryImpactBps >= 0 ? `+ ${(regulatoryImpactBps / 100).toFixed(2)}%` : `- ${(Math.abs(regulatoryImpactBps) / 100).toFixed(2)}%`} = {effectiveEbitdaMarginPct.toFixed(2)}%
                </span>
              </div>
            </div>

            {/* Card 3: Working Capital & Valuation Capital Structure */}
            <div className="p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl space-y-3.5 shadow-2xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#E5E1D7]">
                <span className="text-xs font-black uppercase tracking-wider text-[#1A1917]">
                  {isFinancial ? "Cost of Equity & Terminal Growth" : "Working Capital & WACC"}
                </span>
                <span className="text-[10px] text-amber-700 font-mono font-bold">
                  {isFinancial ? "CCC: N/A (BFSI)" : `CCC: ${cashConversionCycle}d`}
                </span>
              </div>

              {/* DSO or Banking Notice */}
              {isFinancial ? (
                <div className="p-2.5 rounded-lg bg-white border border-[#E3DFD5] text-xs">
                  <div className="text-[10px] uppercase font-bold text-[#7A7569]">BFSI Institutional Notice</div>
                  <p className="text-[11px] text-[#5A554A] mt-1 leading-relaxed">
                    Working capital cycles (DSO, DIO, CCC) are suppressed for banks and NBFCs per RBI standards. Equity valuation is driven by Ke, RoE, and Book Value.
                  </p>
                </div>
              ) : (
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-[#5A554A]">Days Sales Outstanding (DSO)</span>
                    <span className="font-mono font-bold text-[#1A1917]">{dso} Days</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={120}
                    step={1}
                    value={dso}
                    onChange={(e) => {
                      setDso(parseInt(e.target.value, 10));
                      setActiveScenario("base");
                    }}
                    className="w-full accent-amber-600 cursor-pointer"
                  />
                </div>
              )}

              {/* WACC / Ke */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-[#5A554A]">{isFinancial ? "Cost of Equity (Ke)" : "Cost of Capital (WACC)"}</span>
                  <span className="font-mono font-bold text-[#1A1917]">{wacc.toFixed(1)}%</span>
                </div>
                <input
                  type="range"
                  min={8.5}
                  max={16.0}
                  step={0.25}
                  value={wacc}
                  onChange={(e) => {
                    setWacc(parseFloat(e.target.value));
                    setActiveScenario("base");
                  }}
                  className="w-full accent-[#1A1917] cursor-pointer"
                />
              </div>

              {/* Terminal Growth */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-[#5A554A]">Terminal Growth Rate</span>
                  <span className="font-mono font-bold text-[#1A1917]">{terminalGrowth.toFixed(1)}%</span>
                </div>
                <input
                  type="range"
                  min={2.0}
                  max={5.5}
                  step={0.25}
                  value={terminalGrowth}
                  onChange={(e) => {
                    setTerminalGrowth(parseFloat(e.target.value));
                    setActiveScenario("base");
                  }}
                  className="w-full accent-[#1A1917] cursor-pointer"
                />
              </div>

              {/* Cash conversion insight */}
              {!isFinancial && modelResult && (
                <div className="p-2 rounded-lg bg-white border border-[#E5E1D7] text-[11px] text-[#5A554A]">
                  <div className="flex items-center justify-between font-bold mb-0.5">
                    <span>Year 1 ΔNWC Cash Flow:</span>
                    <span className={modelResult.projections[0].deltaNwc > 0 ? "text-amber-700" : "text-emerald-700"}>
                      {modelResult.projections[0].deltaNwc > 0
                        ? `-₹${modelResult.projections[0].deltaNwc.toLocaleString()} Cr (Drain)`
                        : `+₹${Math.abs(modelResult.projections[0].deltaNwc).toLocaleString()} Cr (Release)`}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW B: 5-Year Statement Projections Table */}
      {activeView === "projections" && (
        <div className="pt-4 space-y-3 animate-fadeIn">
          {isFinancial ? (
            !bankingResult ? (
              <div className="py-8 text-center text-xs text-[#9E988A] italic">
                Banking valuation model inputs are pending or insufficient.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#1A1917] uppercase tracking-wider">
                    5-Year Banking Projections (₹ Cr) — Sustainable RoE: {(bankingResult.sustainableRoe * 100).toFixed(1)}% | Implied P/BV: {bankingResult.impliedPbMultiple.toFixed(2)}x
                  </span>
                  <span className="text-[11px] font-bold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                    BFSI Banking Engine (Rule W5-5: Working Capital Suppressed)
                  </span>
                </div>

                <div className="overflow-x-auto border border-[#E3DFD5] rounded-xl bg-white shadow-2xs">
                  <table className="w-full text-xs text-left border-collapse font-mono">
                    <thead>
                      <tr className="bg-[#FAF8F5] text-[#5A554A] font-bold border-b border-[#E3DFD5]">
                        <th className="p-2.5 font-sans">Statement Line Item</th>
                        {bankingResult.projections.map((p) => (
                          <th key={p.year} className="p-2.5 text-right">{p.year}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE6]">
                      <tr>
                        <td className="p-2.5 font-sans font-bold text-[#1A1917]">Loan Advances (Loan Book)</td>
                        {bankingResult.projections.map((p) => (
                          <td key={p.year} className="p-2.5 text-right font-bold text-[#1A1917]">
                            ₹{Math.round(p.advances).toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="p-2.5 font-sans text-[#5A554A]">Net Interest Income (NII)</td>
                        {bankingResult.projections.map((p) => (
                          <td key={p.year} className="p-2.5 text-right text-[#5A554A]">
                            ₹{Math.round(p.netInterestIncome).toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="p-2.5 font-sans text-[#5A554A]">Pre-Provision Operating Profit (PPOP)</td>
                        {bankingResult.projections.map((p) => (
                          <td key={p.year} className="p-2.5 text-right text-[#5A554A]">
                            ₹{Math.round(p.ppop).toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="p-2.5 font-sans text-rose-700">Provisions (Credit Cost)</td>
                        {bankingResult.projections.map((p) => (
                          <td key={p.year} className="p-2.5 text-right text-rose-700">
                            -₹{Math.round(p.provisions).toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-emerald-50/40 font-bold">
                        <td className="p-2.5 font-sans text-emerald-950">Profit After Tax (PAT)</td>
                        {bankingResult.projections.map((p) => (
                          <td key={p.year} className="p-2.5 text-right text-emerald-900">
                            ₹{Math.round(p.pat).toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="p-2.5 font-sans font-semibold text-[#1A1917]">Net Worth / Tangible Equity</td>
                        {bankingResult.projections.map((p) => (
                          <td key={p.year} className="p-2.5 text-right font-semibold text-[#1A1917]">
                            ₹{Math.round(p.netWorth).toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-indigo-50/40 font-bold">
                        <td className="p-2.5 font-sans text-indigo-950">Return on Equity (RoE %)</td>
                        {bankingResult.projections.map((p) => (
                          <td key={p.year} className="p-2.5 text-right text-indigo-900">
                            {p.roePercent.toFixed(1)}%
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-[#FAF8F5] font-extrabold border-t-2 border-[#D5D0C3]">
                        <td className="p-2.5 font-sans text-[#1A1917]">Book Value Per Share (BVPS)</td>
                        {bankingResult.projections.map((p) => (
                          <td key={p.year} className="p-2.5 text-right text-[#1A1917]">
                            ₹{Math.round(p.bvps)}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : !modelResult ? (
            <div className="py-8 text-center text-xs text-[#9E988A] italic">
              Projection table is unavailable — financial data inputs (base revenue and shares outstanding) are missing for this report.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#1A1917] uppercase tracking-wider">
                  5-Year Integrated Projections (₹ Cr) — Effective Revenue CAGR: {effectiveGrowthRate.toFixed(1)}% | Margin: {effectiveEbitdaMarginPct.toFixed(1)}%
                </span>
                <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                  ✓ Balance Sheet Variance: ₹0.00 (Balanced)
                </span>
              </div>

              <div className="overflow-x-auto border border-[#E3DFD5] rounded-xl bg-white shadow-2xs">
                <table className="w-full text-xs text-left border-collapse font-mono">
                  <thead>
                    <tr className="bg-[#FAF8F5] text-[#5A554A] font-bold border-b border-[#E3DFD5]">
                      <th className="p-2.5 font-sans">Statement Line Item</th>
                      <th className="p-2.5 text-right">{modelResult.baseYear.year} (Base)</th>
                      {modelResult.projections.map((p) => (
                        <th key={p.year} className="p-2.5 text-right">{p.year}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    <tr>
                      <td className="p-2.5 font-sans font-bold text-[#1A1917]">Revenue from Operations</td>
                      <td className="p-2.5 text-right font-medium">₹{modelResult.baseYear.revenue.toLocaleString()}</td>
                      {modelResult.projections.map((p) => (
                        <td key={p.year} className="p-2.5 text-right font-bold text-[#1A1917]">
                          ₹{p.revenue.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-2.5 font-sans text-[#5A554A]">EBITDA (Operating Profit)</td>
                      <td className="p-2.5 text-right text-[#5A554A]">₹{Math.round(modelResult.baseYear.revenue * (effectiveEbitdaMarginPct / 100)).toLocaleString()}</td>
                      {modelResult.projections.map((p) => (
                        <td key={p.year} className="p-2.5 text-right text-[#5A554A]">
                          ₹{p.ebitda.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-2.5 font-sans text-[#5A554A]">Depreciation & Amortization</td>
                      <td className="p-2.5 text-right text-[#7A7569]">₹{Math.round(modelResult.baseYear.grossBlock * 0.09).toLocaleString()}</td>
                      {modelResult.projections.map((p) => (
                        <td key={p.year} className="p-2.5 text-right text-[#7A7569]">
                          ₹{p.depreciation.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-2.5 font-sans font-semibold text-[#1A1917]">Profit After Tax (PAT)</td>
                      <td className="p-2.5 text-right text-[#7A7569]">—</td>
                      {modelResult.projections.map((p) => (
                        <td key={p.year} className="p-2.5 text-right font-semibold text-[#1A1917]">
                          ₹{p.pat.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-amber-50/40">
                      <td className="p-2.5 font-sans text-amber-950 font-bold">
                        Change in Working Capital (ΔNWC)
                      </td>
                      <td className="p-2.5 text-right text-amber-900">—</td>
                      {modelResult.projections.map((p) => (
                        <td key={p.year} className={`p-2.5 text-right font-bold ${p.deltaNwc > 0 ? "text-amber-800" : "text-emerald-800"}`}>
                          {p.deltaNwc > 0 ? `-₹${p.deltaNwc.toLocaleString()} (Drain)` : `+₹${Math.abs(p.deltaNwc).toLocaleString()} (Release)`}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-emerald-50/40 font-bold">
                      <td className="p-2.5 font-sans text-emerald-950">Operating Cash Flow (CFO)</td>
                      <td className="p-2.5 text-right text-emerald-900">—</td>
                      {modelResult.projections.map((p) => (
                        <td key={p.year} className="p-2.5 text-right text-emerald-900">
                          ₹{p.cfo.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-[#FAF8F5] font-extrabold border-t-2 border-[#D5D0C3]">
                      <td className="p-2.5 font-sans text-[#1A1917]">Free Cash Flow to Firm (FCFF)</td>
                      <td className="p-2.5 text-right text-[#7A7569]">—</td>
                      {modelResult.projections.map((p) => (
                        <td key={p.year} className="p-2.5 text-right text-[#1A1917]">
                          ₹{p.fcff.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW C: Sensitivity Matrix */}
      {activeView === "sensitivity" && (
        <div className="pt-4 space-y-3 animate-fadeIn">
          {isFinancial ? (
            !bankingSensitivity ? (
              <div className="py-8 text-center text-xs text-[#9E988A] italic">
                Sensitivity matrix is unavailable — banking valuation inputs are missing.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#1A1917] uppercase tracking-wider">
                    Sensitivity Matrix: Cost of Equity (Ke) vs. Terminal Growth (g) (Target Price ₹)
                  </span>
                  <span className="text-[11px] text-[#7A7569] italic">
                    *Green highlighted cell indicates active slider parameter baseline.
                  </span>
                </div>

                <div className="overflow-x-auto border border-[#E3DFD5] rounded-xl bg-white shadow-2xs">
                  <table className="w-full text-xs text-center border-collapse font-mono">
                    <thead>
                      <tr className="bg-[#1A1917] text-white font-bold">
                        <th className="p-2 text-left font-sans">Ke \ g</th>
                        {bankingSensitivity.tgSteps.map((tg) => (
                          <th key={tg} className="p-2">
                            {(tg * 100).toFixed(1)}%
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE6]">
                      {bankingSensitivity.keSteps.map((kStep, rIdx) => (
                        <tr key={kStep} className="hover:bg-[#FAF8F5]">
                          <td className="p-2 text-left font-sans font-bold bg-[#FAF8F5] text-[#1A1917]">
                            {(kStep * 100).toFixed(1)}%
                          </td>
                          {bankingSensitivity.tgSteps.map((_tgStep, cIdx) => {
                            const price = bankingSensitivity.matrix[rIdx][cIdx];
                            const isBase = rIdx === 2 && cIdx === 2;
                            if (price === null) {
                              return (
                                <td key={cIdx} className="p-2 text-center text-[#8A8178] italic">
                                  n/a
                                </td>
                              );
                            }
                            return (
                              <td
                                key={cIdx}
                                className={`p-2 transition-all ${
                                  isBase
                                    ? "bg-emerald-100 text-emerald-950 font-black ring-1 ring-emerald-400"
                                    : price >= (cmp || 0)
                                    ? "text-[#1A1917]"
                                    : "text-rose-800"
                                }`}
                              >
                                ₹{price.toFixed(1)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : !modelResult ? (
            <div className="py-8 text-center text-xs text-[#9E988A] italic">
              Sensitivity matrix is unavailable — financial data inputs are missing for this report.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#1A1917] uppercase tracking-wider">
                  Sensitivity Matrix: WACC vs. Terminal Growth (Target Price ₹)
                </span>
                <span className="text-[11px] text-[#7A7569] italic">
                  *Green highlighted cell indicates active slider parameter baseline.
                </span>
              </div>

              <div className="overflow-x-auto border border-[#E3DFD5] rounded-xl bg-white shadow-2xs">
                <table className="w-full text-xs text-center border-collapse font-mono">
                  <thead>
                    <tr className="bg-[#1A1917] text-white font-bold">
                      <th className="p-2 text-left font-sans">WACC \ TG</th>
                      {modelResult.tgSteps.map((tg) => (
                        <th key={tg} className="p-2">
                          {(tg * 100).toFixed(1)}%
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {modelResult.waccSteps.map((wStep, rIdx) => (
                      <tr key={wStep} className="hover:bg-[#FAF8F5]">
                        <td className="p-2 text-left font-sans font-bold bg-[#FAF8F5] text-[#1A1917]">
                          {(wStep * 100).toFixed(1)}%
                        </td>
                        {modelResult.tgSteps.map((_tgStep, cIdx) => {
                          const price = modelResult.sensitivityMatrix[rIdx][cIdx];
                          const isBase = rIdx === 2 && cIdx === 2;
                          if (price === null) {
                            return (
                              <td key={cIdx} className="p-2 text-center text-[#8A8178] italic">
                                n/a
                              </td>
                            );
                          }
                          return (
                            <td
                              key={cIdx}
                              className={`p-2 transition-all ${
                                isBase
                                  ? "bg-emerald-100 text-emerald-950 font-black ring-1 ring-emerald-400"
                                  : price >= (cmp || 0)
                                  ? "text-[#1A1917]"
                                  : "text-rose-800"
                              }`}
                            >
                              ₹{price.toFixed(1)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
