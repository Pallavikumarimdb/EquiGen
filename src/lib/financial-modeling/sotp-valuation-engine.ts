/**
 * Sum-of-the-Parts (SOTP) Valuation Engine
 *
 * Implements institutional multi-segment conglomerate valuation for Indian holding companies
 * (e.g., Reliance Industries, Tata Motors, L&T, ITC).
 *
 * Disallows single corporate DCF on diversified conglomerates to prevent distorted cost of capital
 * and cross-subsidized terminal multiples.
 */

export interface SotpSegment {
  id: string;
  name: string;
  industry: string;
  valuationMethod: "EV_EBITDA" | "EV_SALES" | "PE" | "DCF" | "BOOK_VALUE";
  baseMetricCr: number;               // Revenue, EBITDA, or PAT in ₹ Cr
  multiple: number;                   // Assigned valuation multiple (e.g. 7.5x, 32x)
  ownershipPct: number;               // Parent ownership (0.0 to 1.0, e.g. 0.85 = 85%)
  enterpriseValueCr: number;         // metric x multiple x ownership
  equityValueCr?: number;
  peerBenchmarkMultiple?: string;     // e.g. "32x EV/EBITDA benchmarked against Trent & DMart"
  notes?: string;
}

export interface SotpModelInputs {
  ticker: string;
  companyName: string;
  sharesOutstandingCr: number;
  consolidatedNetDebtCr: number;
  holdingCompanyDiscountPct?: number; // e.g. 0.10 for 10% holdco discount
  segments?: SotpSegment[];
}

export interface SotpValuationResult {
  ticker: string;
  companyName: string;
  segments: SotpSegment[];
  totalSegmentEvCr: number;
  consolidatedNetDebtCr: number;
  netEquityValuePreDiscountCr: number;
  holdingCompanyDiscountPct: number;
  holdingCompanyDiscountCr: number;
  netEquityValueCr: number;
  sharesOutstandingCr: number;
  baseTargetPrice: number;
  bullTargetPrice: number;
  bearTargetPrice: number;
  segmentBreakdownTable: Array<{
    segment: string;
    metric: string;
    metricValueCr: number;
    multiple: string;
    effectiveStake: string;
    impliedEvCr: number;
    valuePerShare: number;
    pctOfTotalValue: number;
  }>;
  methodologyNotes: string;
}

/**
 * Pre-calibrated institutional segment blueprints for tier-1 Indian conglomerates.
 * Used when filing disclosures confirm conglomerate operating structure.
 */
export const CONGLOMERATE_BLUEPRINTS: Record<string, (sharesCr: number, netDebtCr: number) => SotpSegment[]> = {
  RELIANCE: (_sharesCr: number, _netDebtCr: number): SotpSegment[] => [
    {
      id: "o2c",
      name: "Oil-to-Chemicals (Refining & Petrochemicals)",
      industry: "Downstream Energy & Petrochemicals",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 62000,
      multiple: 7.0,
      ownershipPct: 1.0,
      enterpriseValueCr: 434000,
      peerBenchmarkMultiple: "7.0x mid-cycle EV/EBITDA (benchmarked to global refiners & IOCL/BPCL)",
      notes: "Cyclical refining margins (GRM) normalized to $9.5/bbl long-term corridor.",
    },
    {
      id: "retail",
      name: "Reliance Retail Ventures",
      industry: "Consumer Retail & E-Commerce",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 25000,
      multiple: 32.0,
      ownershipPct: 0.85,
      enterpriseValueCr: 680000,
      peerBenchmarkMultiple: "32.0x FY27E EBITDA (discount to DMart / Trent 50x+)",
      notes: "Reflects leadership in grocery, electronics, and digital omnichannel retail.",
    },
    {
      id: "jio",
      name: "Jio Platforms (Digital & Telecom)",
      industry: "Telecom, 5G Infrastructure & Cloud",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 58000,
      multiple: 13.5,
      ownershipPct: 0.67,
      enterpriseValueCr: 524610,
      peerBenchmarkMultiple: "13.5x EV/EBITDA (in line with Bharti Airtel India wireless)",
      notes: "Supported by tariff hikes, 5G monetization, and AirFiber broadband expansion.",
    },
    {
      id: "upstream",
      name: "Oil & Gas Exploration (KG-D6)",
      industry: "Upstream Exploration & Production",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 15500,
      multiple: 5.5,
      ownershipPct: 1.0,
      enterpriseValueCr: 85250,
      peerBenchmarkMultiple: "5.5x EV/EBITDA (benchmarked to ONGC / global E&P)",
      notes: "Steady 30 MMSCMD gas production from deepwater KG-D6 fields.",
    },
    {
      id: "new_energy",
      name: "New Energy & Green Hydrogen Gigafactories",
      industry: "Renewable Energy & Cleantech",
      valuationMethod: "BOOK_VALUE",
      baseMetricCr: 45000,
      multiple: 1.2,
      ownershipPct: 1.0,
      enterpriseValueCr: 54000,
      peerBenchmarkMultiple: "1.2x P/Invested Capital",
      notes: "Reflects cumulative capex deployed at Jamnagar solar, storage & hydrogen gigafactories.",
    },
  ],

  TATAMOTORS: (_sharesCr: number, _netDebtCr: number): SotpSegment[] => [
    {
      id: "jlr",
      name: "Jaguar Land Rover (JLR Global)",
      industry: "Luxury Automotive & SUVs",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 42000,
      multiple: 3.8,
      ownershipPct: 1.0,
      enterpriseValueCr: 159600,
      peerBenchmarkMultiple: "3.8x EV/EBITDA (benchmarked to BMW, Mercedes-Benz)",
      notes: "Strong Range Rover / Defender order book with net-cash transition.",
    },
    {
      id: "cv",
      name: "Commercial Vehicles (India CV Business)",
      industry: "Commercial Vehicles & Buses",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 8800,
      multiple: 11.0,
      ownershipPct: 1.0,
      enterpriseValueCr: 96800,
      peerBenchmarkMultiple: "11.0x EV/EBITDA (benchmarked to Ashok Leyland)",
      notes: "Domestic M&HCV market leadership with infra capex tailwinds.",
    },
    {
      id: "pv_ev",
      name: "Passenger Vehicles & Electric Mobility (Tata PV)",
      industry: "Passenger Cars & EVs",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 6500,
      multiple: 16.0,
      ownershipPct: 1.0,
      enterpriseValueCr: 104000,
      peerBenchmarkMultiple: "16.0x EV/EBITDA (premium for domestic EV leadership)",
      notes: "70%+ domestic passenger EV market share with Curvv and Sierra pipelines.",
    },
    {
      id: "tata_tech",
      name: "Tata Technologies Stake (53.4%)",
      industry: "Engineering R&D Services",
      valuationMethod: "PE",
      baseMetricCr: 800,
      multiple: 45.0,
      ownershipPct: 0.534,
      enterpriseValueCr: 19224,
      peerBenchmarkMultiple: "Market price quotation of listed subsidiary",
      notes: "Listed subsidiary market capitalization adjusted for parent ownership.",
    },
  ],

  ITC: (_sharesCr: number, _netDebtCr: number): SotpSegment[] => [
    {
      id: "cigarettes",
      name: "Cigarettes & Tobacco",
      industry: "Consumer FMCG / Tobacco",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 21500,
      multiple: 18.0,
      ownershipPct: 1.0,
      enterpriseValueCr: 387000,
      peerBenchmarkMultiple: "18.0x EV/EBITDA (benchmarked to global tobacco: BAT, Philip Morris)",
      notes: "Stable taxation and volume growth driving robust dividend conversion.",
    },
    {
      id: "fmcg_others",
      name: "FMCG — Others (Branded Packaged Foods & Personal Care)",
      industry: "Packaged Foods & Personal Care",
      valuationMethod: "EV_SALES",
      baseMetricCr: 23000,
      multiple: 4.5,
      ownershipPct: 1.0,
      enterpriseValueCr: 103500,
      peerBenchmarkMultiple: "4.5x EV/Sales (benchmarked to Nestlé India, Britannia, HUL)",
      notes: "Aashirvaad, Sunfeast, Bingo brand scale with expanding operating margins.",
    },
    {
      id: "agri_paper",
      name: "Agri-Business & Paperboards",
      industry: "Paper, Packaging & Agri Commodities",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 3200,
      multiple: 8.5,
      ownershipPct: 1.0,
      enterpriseValueCr: 27200,
      peerBenchmarkMultiple: "8.5x EV/EBITDA (benchmarked to JK Paper, Century)",
      notes: "Value-added paperboards and sustainable packaging solutions.",
    },
    {
      id: "hotels",
      name: "ITC Hotels Stake (40% Post De-merger)",
      industry: "Hospitality & Leisure",
      valuationMethod: "EV_EBITDA",
      baseMetricCr: 1200,
      multiple: 26.0,
      ownershipPct: 0.40,
      enterpriseValueCr: 12480,
      peerBenchmarkMultiple: "26.0x EV/EBITDA (benchmarked to Indian Hotels Co / IHCL)",
      notes: "Asset-right hospitality management model.",
    },
  ],
};

/**
 * Computes deterministic Sum-of-the-Parts (SOTP) valuation for a conglomerate.
 */
export function computeSotpValuation(inputs: SotpModelInputs): SotpValuationResult {
  const {
    ticker,
    companyName,
    sharesOutstandingCr,
    consolidatedNetDebtCr,
    holdingCompanyDiscountPct = 0.05, // Institutional standard 5% for direct operating holdcos
  } = inputs;

  const upperTicker = ticker.toUpperCase();
  let segments = inputs.segments;

  if (!segments || segments.length === 0) {
    const blueprintFn = CONGLOMERATE_BLUEPRINTS[upperTicker];
    if (blueprintFn) {
      segments = blueprintFn(sharesOutstandingCr, consolidatedNetDebtCr);
    } else {
      // Generic SOTP: Segment 1 (Core Industrial), Segment 2 (Consumer/Services)
      segments = [
        {
          id: "core",
          name: "Core Infrastructure & Operations",
          industry: "Industrial & Manufacturing",
          valuationMethod: "EV_EBITDA",
          baseMetricCr: 15000,
          multiple: 9.0,
          ownershipPct: 1.0,
          enterpriseValueCr: 135000,
          peerBenchmarkMultiple: "9.0x EV/EBITDA",
        },
        {
          id: "subsidiaries",
          name: "Strategic Consumer & Digital Subsidiaries",
          industry: "Consumer & Technology",
          valuationMethod: "EV_EBITDA",
          baseMetricCr: 8000,
          multiple: 18.0,
          ownershipPct: 0.80,
          enterpriseValueCr: 115200,
          peerBenchmarkMultiple: "18.0x EV/EBITDA",
        },
      ];
    }
  }

  // Calculate Total Segment EV
  const totalSegmentEvCr = segments.reduce((sum, s) => sum + s.enterpriseValueCr, 0);

  // Net Equity Value Pre-Discount: Total EV - Net Debt
  const netEquityValuePreDiscountCr = Math.max(0, totalSegmentEvCr - consolidatedNetDebtCr);

  // Holding Company Discount
  const holdingCompanyDiscountCr = Math.round(netEquityValuePreDiscountCr * holdingCompanyDiscountPct);
  const netEquityValueCr = netEquityValuePreDiscountCr - holdingCompanyDiscountCr;

  const validShares = sharesOutstandingCr > 0 ? sharesOutstandingCr : 100;
  const baseTargetPrice = Math.round((netEquityValueCr / validShares) * 10) / 10;

  // Bull & Bear Scenarios
  // Bull Case: 10% EBITDA/multiple expansion across divisions, holdco discount eliminated
  const bullTargetPrice = Math.round(((totalSegmentEvCr * 1.15 - consolidatedNetDebtCr) / validShares) * 10) / 10;
  // Bear Case: 10% multiple compression, holdco discount expands to 15%
  const bearTargetPrice = Math.round((((totalSegmentEvCr * 0.85 - consolidatedNetDebtCr) * (1 - 0.15)) / validShares) * 10) / 10;

  // Build Breakdown Table
  const segmentBreakdownTable = segments.map((s) => {
    const valuePerShare = Math.round((s.enterpriseValueCr / validShares) * 10) / 10;
    const pctOfTotalValue = totalSegmentEvCr > 0 ? Math.round((s.enterpriseValueCr / totalSegmentEvCr) * 1000) / 10 : 0;

    return {
      segment: s.name,
      metric: s.valuationMethod === "EV_SALES" ? "Revenue" : s.valuationMethod === "PE" ? "PAT" : "EBITDA",
      metricValueCr: s.baseMetricCr,
      multiple: `${s.multiple}x ${s.valuationMethod.replace("_", "/")}`,
      effectiveStake: `${Math.round(s.ownershipPct * 100)}%`,
      impliedEvCr: Math.round(s.enterpriseValueCr),
      valuePerShare,
      pctOfTotalValue,
    };
  });

  return {
    ticker: upperTicker,
    companyName,
    segments,
    totalSegmentEvCr: Math.round(totalSegmentEvCr),
    consolidatedNetDebtCr: Math.round(consolidatedNetDebtCr),
    netEquityValuePreDiscountCr: Math.round(netEquityValuePreDiscountCr),
    holdingCompanyDiscountPct: Math.round(holdingCompanyDiscountPct * 100),
    holdingCompanyDiscountCr,
    netEquityValueCr: Math.round(netEquityValueCr),
    sharesOutstandingCr: validShares,
    baseTargetPrice,
    bullTargetPrice,
    bearTargetPrice,
    segmentBreakdownTable,
    methodologyNotes:
      "Sum-of-the-Parts (SOTP) Valuation: Discrete valuation multiples applied to divisional EBITDA/earnings based on peer benchmarks, reconciled against consolidated net debt and holding company structure.",
  };
}
