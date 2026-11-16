/**
 * Unified Workspace & Financial Model Versioning Manager
 * 
 * Provides cross-cutting state management and audit logging for model versions
 * (v1, v2, v3, v4, etc.), interactive Excel spreadsheet updates, SEBI RA
 * SHA-256 chained changelogs, and autonomous agent workspace modifications.
 */

import {
  generateCompanyExcelWorkbook,
  generateVersionedExcelWorkbook,
  getWorkbookStorageKey,
  normalizeWorkbookVersionKey,
  ExcelWorkbookModel,
} from "../../components/dashboard/workspace/financialModelData";
import {
  GENESIS_CHAIN_HASH,
  computeChangelogRecordHash,
  ChangelogEventType,
  ChangelogTriggerType,
  ChangelogNote,
  ChangelogCellDiff,
  ChangelogChainItem,
} from "./changelogChain";

export type {
  ChangelogEventType,
  ChangelogTriggerType,
  ChangelogNote,
  ChangelogCellDiff,
  ChangelogChainItem,
};

export interface VersionComparisonRow {
  rowNum: number;
  metric: string;
  cellRef: string;
  isHeader?: boolean;
  v1: string;
  v2: string;
  v1Formula: string;
  v2Formula: string;
  hasChanged: boolean;
  delta?: string;
  isNegative?: boolean;
  changeDetail?: ModelChangeDetail;
}

export interface ModelChangeDetail extends ChangelogCellDiff {
  cellId: string;
  metric: string;
  sheet: string;
  oldValue: string;
  newValue: string;
  oldFormula?: string;
  newFormula?: string;
  delta: string;
  isNegative?: boolean;
  reason: string;
  citation?: string;
}

export interface WorkspaceVersion {
  id: string; // e.g. "RELIANCE-v3"
  versionTag: string; // "v3" or "v3.0"
  versionNumber: number; // 3
  fileName: string; // "RELIANCE_Model_v3.xlsx"
  title: string;
  createdAt: string;
  author: string;
  status: "baseline" | "committed" | "active" | "pending_review" | "accepted" | "rejected";
  targetPrice?: number;
  priorTargetPrice?: number;
  wacc?: number;
  summary?: string;
  changes?: ModelChangeDetail[];
  recordHash?: string;
  previousHash?: string;
}

export interface ChangeEventItem extends ChangelogChainItem {
  id: string;
  sequenceNumber?: number;
  eventType?: ChangelogEventType;
  versionTag: string;
  date: string;
  isoTimestamp?: string;
  title: string;
  trigger: {
    type: ChangelogTriggerType;
    source: string;
    filingRef?: string;
    exchange?: string;
  };
  actor: {
    name: string;
    role: string;
    sebiRegNo?: string;
  };
  recordHash: string;
  previousHash: string;
  isVerifiedChain: boolean;
  hashVersion?: number;
  changes: ModelChangeDetail[];
  valuationImpact?: {
    priorTP: string;
    newTP: string;
    deltaPct: string;
    priorWacc?: string;
    newWacc?: string;
  };
  notes?: ChangelogNote[];
  evidencePackMarkdown?: string;
}

// ─── Default Seed Changelogs per Ticker ────────────────────────────────────────

const SEED_CHANGELOGS: Record<string, ChangeEventItem[]> = {
  RELIANCE: [
    {
      id: "cl-reliance-v2",
      versionTag: "v2.0",
      date: "Oct 25, 2025 · 16:42 IST",
      title: "Q2FY26 Financial Results Model Recalibration",
      trigger: {
        type: "filing",
        source: "BSE Filing: Q2FY26 Financial Results & Management Commentary",
        filingRef: "BSE-500325-Q2FY26-A",
        exchange: "BSE/NSE",
      },
      actor: {
        name: "Vikram Malhotra",
        role: "Lead Equity Research Analyst",
        sebiRegNo: "INH000084321",
      },
      recordHash: "f7d9a1c438be29d10842bfd210543e8a71926c4598072134e6b52a10df81e954",
      previousHash: "a1c4f8092be543918a2094cbe8719265438be29d10842bfd210543e8a71926c4",
      isVerifiedChain: true,
      changes: [
        {
          cellId: "Assumptions!B2",
          metric: "Jio ARPU (₹/subscriber/month)",
          sheet: "Assumptions",
          oldValue: "₹181.70",
          newValue: "₹195.10",
          delta: "+7.37%",
          isNegative: false,
          reason: "Headline tariff hikes taken across uncapped 5G tiers flowing through to blended revenue.",
          citation: "RELIANCE_Q2FY26_Results.pdf, Page 4, Table 1.3",
        },
        {
          cellId: "Assumptions!B3",
          metric: "Jio Active Subscriber Base (Mn)",
          sheet: "Assumptions",
          oldValue: "482.0",
          newValue: "498.5",
          delta: "+16.5 Mn",
          isNegative: false,
          reason: "Net subscriber additions accelerated post festive bundle campaigns and 5G FWA JioAirFiber ramp.",
          citation: "RELIANCE_Q2FY26_Results.pdf, Page 5, Operating Metrics",
        },
        {
          cellId: "Assumptions!B4",
          metric: "Retail Store Footprint Growth (YoY)",
          sheet: "Assumptions",
          oldValue: "12.0%",
          newValue: "14.5%",
          delta: "+250 bps",
          isNegative: false,
          reason: "Store additions across Tier 2-4 markets with grocery and fashion square footage expansion.",
          citation: "RELIANCE_Q2FY26_Results.pdf, Page 9",
        },
        {
          cellId: "DCF Valuation!B8",
          metric: "Blended Cost of Capital (WACC)",
          sheet: "DCF Valuation",
          oldValue: "11.2%",
          newValue: "11.2%",
          delta: "0 bps",
          isNegative: false,
          reason: "Benchmark yield curve stable at 7.05%; Beta maintained at 1.05.",
          citation: "RBI Monetary Policy Review / Bloomberg Terminal",
        },
      ],
      valuationImpact: {
        priorTP: "₹1,077",
        newTP: "₹1,140",
        deltaPct: "+5.85%",
      },
      evidencePackMarkdown: `# INSTITUTIONAL EVIDENCE PACK: RELIANCE INDUSTRIES LIMITED (RELIANCE)
**Filing Event:** Q2 FY26 Results & Concall Commentary | **Exchange Ref:** BSE-500325-Q2FY26-A
**Model Version:** v2.0 (Committed) | **Timestamp:** 2025-10-25T16:42:00Z
**Attestation:** Vikram Malhotra (SEBI Reg No: INH000084321)
**Chain Hash:** f7d9a1c438be29d10842bfd210543e8a71926c4598072134e6b52a10df81e954
**Parent Hash:** a1c4f8092be543918a2094cbe8719265438be29d10842bfd210543e8a71926c4

## 1. Executive Model Recalibration
- Jio ARPU revised upward from ₹181.70 to ₹195.10 (+7.37%) based on official tariff realization.
- Active subscriber base reached 498.5 Mn (+16.5 Mn QoQ).
- DCF Intrinsic Fair Value revised to ₹1,140 (+5.85%).`,
    },
    {
      id: "cl-reliance-v1",
      versionTag: "v1.0",
      date: "Jul 15, 2025 · 11:15 IST",
      title: "Q1FY26 Results Ingestion & Base Forecast Setup",
      trigger: {
        type: "filing",
        source: "BSE Filing: Q1FY26 Audited Financials",
        filingRef: "BSE-500325-Q1FY26-A",
        exchange: "BSE/NSE",
      },
      actor: {
        name: "Vikram Malhotra",
        role: "Lead Equity Research Analyst",
        sebiRegNo: "INH000084321",
      },
      recordHash: "a1c4f8092be543918a2094cbe8719265438be29d10842bfd210543e8a71926c4",
      previousHash: "0000000000000000000000000000000000000000000000000000000000000000",
      isVerifiedChain: true,
      changes: [
        {
          cellId: "Assumptions!B2",
          metric: "Jio ARPU (₹/subscriber/month)",
          sheet: "Assumptions",
          oldValue: "₹178.50",
          newValue: "₹181.70",
          delta: "+₹3.20 (+1.8%)",
          isNegative: false,
          reason: "Base year subscriber mix improvement and pre-hike baseline calibration.",
          citation: "Q1FY26_Audited_Results.pdf, Page 3",
        },
      ],
      valuationImpact: {
        priorTP: "₹1,020",
        newTP: "₹1,077",
        deltaPct: "+5.59%",
      },
    },
  ],
  INFY: [
    {
      id: "cl-infy-v2",
      versionTag: "v2.0",
      date: "Oct 25, 2025 · 16:42 IST",
      title: "Q2FY26 Financial Results Model Recalibration",
      trigger: {
        type: "filing",
        source: "BSE Filing: Q2FY26 Financial Results & Management Commentary",
        filingRef: "BSE-500209-Q2FY26-A",
        exchange: "BSE/NSE",
      },
      actor: {
        name: "Vikram Malhotra",
        role: "Lead Equity Research Analyst",
        sebiRegNo: "INH000084321",
      },
      recordHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      previousHash: "8f4810061e5bb8be53556488d927d3b5b5c904fa4b0cb901618f3a38cb5d6e32",
      isVerifiedChain: true,
      changes: [
        {
          cellId: "Assumptions!B5",
          metric: "FY26E Constant Currency Rev Growth",
          sheet: "Assumptions",
          oldValue: "6.2%",
          newValue: "4.1%",
          delta: "-210 bps",
          isNegative: true,
          reason: "Management lower bound revision post discretionary spending pause in BFSI.",
          citation: "Q2FY26_Results.pdf, Page 4, Table 1.2",
        },
        {
          cellId: "Assumptions!B6",
          metric: "Target Operating Margin %",
          sheet: "Assumptions",
          oldValue: "21.5%",
          newValue: "20.8%",
          delta: "-70 bps",
          isNegative: true,
          reason: "Impact of staggered offshore compensation revision and subcontractor retention cost.",
          citation: "Q2FY26_Results.pdf, Page 7, Table 2.4",
        },
      ],
      valuationImpact: {
        priorTP: "₹1,840",
        newTP: "₹1,680",
        deltaPct: "-8.7%",
      },
    },
    {
      id: "cl-infy-v1",
      versionTag: "v1.0",
      date: "Jul 15, 2025 · 11:15 IST",
      title: "Q1FY26 Results Ingestion & Base Forecast Setup",
      trigger: {
        type: "filing",
        source: "BSE Filing: Q1FY26 Audited Financials",
        filingRef: "BSE-500209-Q1FY26-A",
        exchange: "BSE/NSE",
      },
      actor: {
        name: "Vikram Malhotra",
        role: "Lead Equity Research Analyst",
        sebiRegNo: "INH000084321",
      },
      recordHash: "8f4810061e5bb8be53556488d927d3b5b5c904fa4b0cb901618f3a38cb5d6e32",
      previousHash: "0000000000000000000000000000000000000000000000000000000000000000",
      isVerifiedChain: true,
      changes: [
        {
          cellId: "Assumptions!B5",
          metric: "FY26E Constant Currency Rev Growth",
          sheet: "Assumptions",
          oldValue: "5.5%",
          newValue: "6.2%",
          delta: "+70 bps",
          isNegative: false,
          reason: "Slight beat on Q1 deal momentum in cloud transformation.",
          citation: "Q1FY26_Results.pdf, Page 2",
        },
      ],
      valuationImpact: {
        priorTP: "₹1,780",
        newTP: "₹1,840",
        deltaPct: "+3.4%",
      },
    },
  ],
  NESTLEIND: [
    {
      id: "cl-nestleind-v2",
      versionTag: "v2.0",
      date: "Oct 25, 2025 · 16:42 IST",
      title: "Q2FY26 Financial Results Model Recalibration",
      trigger: {
        type: "filing",
        source: "BSE Filing: Q2FY26 Financial Results & Management Commentary",
        filingRef: "BSE-500790-Q2FY26-A",
        exchange: "BSE/NSE",
      },
      actor: {
        name: "Vikram Malhotra",
        role: "Lead Equity Research Analyst",
        sebiRegNo: "INH000084321",
      },
      recordHash: "c4f8092be543918a2094cbe8719265438be29d10842bfd210543e8a71926c4f7",
      previousHash: "8f4810061e5bb8be53556488d927d3b5b5c904fa4b0cb901618f3a38cb5d6e32",
      isVerifiedChain: true,
      changes: [
        {
          cellId: "Assumptions!B2",
          metric: "Domestic Sales Growth (YoY)",
          sheet: "Assumptions",
          oldValue: "3.2%",
          newValue: "4.5%",
          delta: "+130 bps",
          isNegative: false,
          reason: "Volume recovery in prepared dishes and sustained outperformance of out-of-home beverage vending solutions.",
          citation: "NESTLEIND_Q2FY26_Results.pdf, Page 3",
        },
        {
          cellId: "Assumptions!B3",
          metric: "Cocoa & Coffee Input Cost Pressure (% Margin Impact)",
          sheet: "Assumptions",
          oldValue: "-180 bps",
          newValue: "-130 bps",
          delta: "+50 bps",
          isNegative: false,
          reason: "Forward hedging contracts and packaging material deflation offset elevated global commodity prices.",
          citation: "NESTLEIND_Q2FY26_Results.pdf, Page 4",
        },
        {
          cellId: "Assumptions!B4",
          metric: "RURBAN Village Direct Coverage",
          sheet: "Assumptions",
          oldValue: "190,000",
          newValue: "205,000",
          delta: "+15,000 villages",
          isNegative: false,
          reason: "Aggressive rural distribution expansion unlocking incremental market penetration for core packs.",
          citation: "NESTLEIND_Q2FY26_Results.pdf, Page 6",
        },
      ],
      valuationImpact: {
        priorTP: "₹2,240",
        newTP: "₹2,580",
        deltaPct: "+15.18%",
      },
    },
  ],
};

// ─── Version Retrieval & Creation ─────────────────────────────────────────────

export type SectorTemplateId =
  | "3_statement_dcf"
  | "banking_residual_income"
  | "conglomerate_sotp"
  | "it_saas_arr"
  | "fmcg_brand_model"
  | "custom_upload";

export type CurrencyDisplayUnit = "INR_Cr" | "INR_Lakhs" | "USD_Mn";

export interface WorkspaceConfig {
  sectorTemplate: SectorTemplateId;
  currencyUnit: CurrencyDisplayUnit;
  defaultSubTab: "workbook" | "changelog" | "notes";
  defaultWorkbookMode: "grid" | "diff";
  visibleTabs: {
    workbook: boolean;
    changelog: boolean;
    notes: boolean;
  };
  defaultSidebarOpen: boolean;
  researchTags: string[];
}

export interface WorkspaceTreeCustomization {
  customFiles: WorkspaceFileNode[];
  customFolders: WorkspaceFileNode[];
  replacedNodes: Record<string, { name: string; isTemplate: boolean; modified: boolean }>;
  deletedNodeIds: string[];
  movedNodeMap: Record<string, string>;
  renamedNodes: Record<string, string>;
  customDocContents: Record<string, string>;
}

export const SECTOR_TEMPLATE_DEFINITIONS: Record<
  SectorTemplateId,
  {
    id: SectorTemplateId;
    label: string;
    shortLabel: string;
    description: string;
    fileSuffix: string;
    sheets: string[];
  }
> = {
  "3_statement_dcf": {
    id: "3_statement_dcf",
    label: "3-Statement + DCF (Industrials / General)",
    shortLabel: "3-Statement DCF",
    description: "P&L, Balance Sheet, Cash Flow & WACC/DCF valuation assumptions",
    fileSuffix: "3Statement_DCF.xlsx",
    sheets: ["P&L", "Balance Sheet", "Cash Flow", "Assumptions"],
  },
  banking_residual_income: {
    id: "banking_residual_income",
    label: "Banking / NBFC (P/BV & RoE)",
    shortLabel: "Banking & NBFC",
    description: "NII, NIM, Credit Costs, GNPA/NNPA, CASA & Residual Income P/BV",
    fileSuffix: "Banking_NBFC_Model.xlsx",
    sheets: ["P&L (NII)", "Balance Sheet", "Asset Quality & Provisions", "Assumptions"],
  },
  conglomerate_sotp: {
    id: "conglomerate_sotp",
    label: "Conglomerate SOTP (Multi-Segment)",
    shortLabel: "Conglomerate SOTP",
    description: "Division EV/EBITDA valuation bridges, HoldCo discount & Net Debt",
    fileSuffix: "SOTP_Valuation_Model.xlsx",
    sheets: ["SOTP Valuation", "Segment Breakdown", "Consolidated P&L", "Assumptions"],
  },
  it_saas_arr: {
    id: "it_saas_arr",
    label: "IT Services / SaaS (TCV & ARR)",
    shortLabel: "IT / SaaS",
    description: "Deal TCV, Utilization, Attrition, CC Revenue Growth & Free Cash Flow",
    fileSuffix: "IT_SaaS_Model.xlsx",
    sheets: ["Revenue & TCV", "Margin & Utilization", "Cash Flow & Payouts", "Assumptions"],
  },
  fmcg_brand_model: {
    id: "fmcg_brand_model",
    label: "FMCG / Consumer (Volume & Brand)",
    shortLabel: "FMCG / Consumer",
    description: "Volume vs Realization growth, Gross Margin, A&P Spend & Working Capital",
    fileSuffix: "FMCG_Brand_Model.xlsx",
    sheets: ["P&L", "Volume vs Pricing", "Working Capital & OCF", "Assumptions"],
  },
  custom_upload: {
    id: "custom_upload",
    label: "Custom Proprietary Excel Workbook",
    shortLabel: "Custom Workbook",
    description: "Preserves analyst-uploaded spreadsheet tabs, formulas, and layout",
    fileSuffix: "Custom_Model.xlsx",
    sheets: ["P&L", "Balance Sheet", "Cash Flow", "Assumptions"],
  },
};

export const DEFAULT_RESEARCH_TAGS = [
  "#thesis",
  "#mgmt-meet",
  "#concall",
  "#channel-check",
  "#margins",
  "#valuation",
  "#risks",
];

// In-memory fallback stores for non-browser / SSR / test environments
const memoryVersionStore: Record<string, WorkspaceVersion[]> = {};
const memoryChangelogStore: Record<string, ChangeEventItem[]> = {};
const memoryWorkbookStore: Record<string, ExcelWorkbookModel> = {};
const memoryNotesStore: Record<string, WorkspaceNote[]> = {};
const memoryConfigStore: Record<string, WorkspaceConfig> = {};
const memoryTreeCustomizationStore: Record<string, WorkspaceTreeCustomization> = {};

/**
 * Resets in-memory stores (useful for testing and workspace purges)
 */
export function resetWorkspaceStores(ticker?: string) {
  if (ticker) {
    const cleanTicker = ticker.toUpperCase();
    delete memoryVersionStore[cleanTicker];
    delete memoryChangelogStore[cleanTicker];
    delete memoryWorkbookStore[cleanTicker];
    delete memoryNotesStore[cleanTicker];
    delete memoryConfigStore[cleanTicker];
    delete memoryTreeCustomizationStore[cleanTicker];
  } else {
    for (const key of Object.keys(memoryVersionStore)) delete memoryVersionStore[key];
    for (const key of Object.keys(memoryChangelogStore)) delete memoryChangelogStore[key];
    for (const key of Object.keys(memoryWorkbookStore)) delete memoryWorkbookStore[key];
    for (const key of Object.keys(memoryNotesStore)) delete memoryNotesStore[key];
    for (const key of Object.keys(memoryConfigStore)) delete memoryConfigStore[key];
    for (const key of Object.keys(memoryTreeCustomizationStore)) delete memoryTreeCustomizationStore[key];
  }
}

/**
 * Returns all active versions for a given ticker (v1, v2, v3, etc.)
 */
export function getWorkspaceVersions(ticker: string): WorkspaceVersion[] {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  if (typeof window === "undefined") {
    if (memoryVersionStore[cleanTicker]) {
      return memoryVersionStore[cleanTicker];
    }
    const defaultVersions: WorkspaceVersion[] = [
      {
        id: `${cleanTicker}-v1`,
        versionTag: "v1",
        versionNumber: 1,
        fileName: `${cleanTicker}_3Statement_DCF.xlsx`,
        title: "Initial Forecast & Base DCF Model",
        createdAt: "2025-07-15T11:15:00Z",
        author: "Vikram Malhotra (SEBI RA)",
        status: "baseline",
      },
      {
        id: `${cleanTicker}-v2`,
        versionTag: "v2",
        versionNumber: 2,
        fileName: `${cleanTicker}_Model_v2.xlsx`,
        title: "Q2FY26 Filing Ingestion & Recalibration",
        createdAt: "2025-10-25T16:42:00Z",
        author: "Vikram Malhotra (SEBI RA)",
        status: "committed",
      },
    ];
    memoryVersionStore[cleanTicker] = defaultVersions;
    return defaultVersions;
  }

  try {
    const saved = localStorage.getItem(`equigen_model_versions_${cleanTicker}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (_e) {}

  // Initial default baseline v1 and v2
  const initialVersions: WorkspaceVersion[] = [
    {
      id: `${cleanTicker}-v1`,
      versionTag: "v1",
      versionNumber: 1,
      fileName: `${cleanTicker}_3Statement_DCF.xlsx`,
      title: "Initial Forecast & Base DCF Model",
      createdAt: "2025-07-15T11:15:00Z",
      author: "Vikram Malhotra (SEBI RA)",
      status: "baseline",
    },
    {
      id: `${cleanTicker}-v2`,
      versionTag: "v2",
      versionNumber: 2,
      fileName: `${cleanTicker}_Model_v2.xlsx`,
      title: "Q2FY26 Filing Ingestion & Recalibration",
      createdAt: "2025-10-25T16:42:00Z",
      author: "Vikram Malhotra (SEBI RA)",
      status: "committed",
    },
  ];

  try {
    localStorage.setItem(`equigen_model_versions_${cleanTicker}`, JSON.stringify(initialVersions));
  } catch (_e) {}

  return initialVersions;
}

/**
 * Creates a new model version (e.g. v3, v4) across the entire workspace,
 * logs a SHA-256 hash-chained entry to the SEBI Audit Change Log,
 * updates the interactive spreadsheet grid, and dispatches real-time events.
 */
export function createWorkspaceVersion(
  ticker: string,
  params: {
    versionTag?: string; // Optional override, defaults to next version (e.g. "v3")
    title: string;
    summary?: string;
    author?: string;
    targetPrice?: number;
    priorTargetPrice?: number;
    wacc?: number;
    filingRef?: string;
    triggerSource?: string;
    changes: ModelChangeDetail[];
    evidenceMarkdown?: string;
  }
): { version: WorkspaceVersion; changelogEvent: ChangeEventItem } {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const currentVersions = getWorkspaceVersions(cleanTicker);

  // Compute next version number
  const nextNum = currentVersions.length + 1;
  const versionTag = params.versionTag || `v${nextNum}`;
  const now = new Date();
  const formattedDate = now.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }) + ` · ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} IST`;

  // Cryptographic SHA-256 hash chaining
  const isoTimestamp = now.toISOString();
  const currentEvents = getWorkspaceChangelog(cleanTicker);
  const parentHash = currentEvents[0]?.recordHash || GENESIS_CHAIN_HASH;

  const priorTP = params.priorTargetPrice || (cleanTicker === "RELIANCE" ? 1140 : 1680);
  const newTP = params.targetPrice || (cleanTicker === "RELIANCE" ? 1243 : 1850);
  const deltaPct = parseFloat((((newTP - priorTP) / priorTP) * 100).toFixed(2));
  const deltaSign = deltaPct >= 0 ? "+" : "";
  const valuationImpact = {
    priorTP: `₹${priorTP.toLocaleString("en-IN")}`,
    newTP: `₹${newTP.toLocaleString("en-IN")}`,
    deltaPct: `${deltaSign}${deltaPct}%`,
  };
  const triggerSource = params.triggerSource || `Corporate Action & IPO SOTP Recalibration`;
  const actorName = params.author || "EquiGen AI Agent & Vikram Malhotra";

  const recordHash = computeChangelogRecordHash({
    previousHash: parentHash,
    ticker: cleanTicker,
    versionTag: `${versionTag}.0`,
    eventType: "version_commit",
    title: params.title,
    actorName,
    triggerSource,
    isoTimestamp,
    changes: params.changes,
    valuationImpact,
  });

  // 1. New Workspace Version Object
  const newVersion: WorkspaceVersion = {
    id: `${cleanTicker}-${versionTag.toLowerCase()}`,
    versionTag,
    versionNumber: nextNum,
    fileName: `${cleanTicker}_Model_${versionTag.toLowerCase()}.xlsx`,
    title: params.title,
    createdAt: now.toISOString(),
    author: params.author || "EquiGen Autonomous Agent (Attested)",
    status: "committed",
    targetPrice: newTP,
    priorTargetPrice: priorTP,
    wacc: params.wacc,
    summary: params.summary,
    changes: params.changes,
    recordHash,
    previousHash: parentHash,
  };

  const updatedVersions = [...currentVersions, newVersion];

  // 2. New ChangeLog Timeline Audit Item
  const newEvent: ChangeEventItem = {
    id: `cl-${cleanTicker.toLowerCase()}-${versionTag.toLowerCase()}-${now.getTime()}`,
    sequenceNumber: (currentEvents[0]?.sequenceNumber || currentEvents.length) + 1,
    eventType: "version_commit",
    versionTag: `${versionTag}.0`,
    date: formattedDate,
    isoTimestamp,
    title: params.title,
    trigger: {
      type: "filing",
      source: triggerSource,
      filingRef: params.filingRef || `BSE-CORP-${cleanTicker}-${now.getFullYear()}`,
      exchange: "BSE/NSE",
    },
    actor: {
      name: actorName,
      role: "Lead Equity Research Analyst",
      sebiRegNo: "INH000084321",
    },
    recordHash,
    previousHash: parentHash,
    isVerifiedChain: true,
    hashVersion: 2,
    changes: params.changes,
    valuationImpact,
    evidencePackMarkdown:
      params.evidenceMarkdown ||
      `# INSTITUTIONAL EVIDENCE PACK: ${cleanTicker} (${versionTag.toUpperCase()} MODEL)
**Event:** ${params.title} | **Timestamp:** ${now.toISOString()}
**Chain Hash:** ${recordHash}
**Parent Hash:** ${parentHash}
**SEBI Provenance:** Cryptographically attested model version revision.

## Model Variance Summary
${params.changes.map((c) => `- **${c.metric}** (${c.sheet}): ${c.oldValue} → ${c.newValue} (${c.delta}) — *${c.reason}*`).join("\n")}

### Implied Intrinsic Value
- **Fair Value Target Price:** ₹${newTP.toLocaleString("en-IN")} (${deltaSign}${deltaPct}%)`,
  };

  const updatedEvents = [newEvent, ...currentEvents];

  // 3. Mutate Interactive Excel Grid cells in memory
  const wb = getWorkspaceWorkbook(cleanTicker);
  if (wb["DCF Valuation"]?.data) {
    if (newTP && wb["DCF Valuation"].data["B16"]) {
      wb["DCF Valuation"].data["B16"].value = newTP;
      wb["DCF Valuation"].data["B16"].isAiModified = true;
      wb["DCF Valuation"].data["B16"].aiDelta = `${deltaSign}${deltaPct}%`;
    }
    if (params.wacc && wb["DCF Valuation"].data["B8"]) {
      wb["DCF Valuation"].data["B8"].value = params.wacc;
      wb["DCF Valuation"].data["B8"].isAiModified = true;
    }
  }

  if (wb["Assumptions"]?.data) {
    params.changes.forEach((change) => {
      const cellCoordMatch = change.cellId.match(/(?:Assumptions!)?([A-Z]+\d+)/i);
      const cellCoord = cellCoordMatch ? cellCoordMatch[1].toUpperCase() : null;
      if (cellCoord && wb["Assumptions"].data[cellCoord]) {
        wb["Assumptions"].data[cellCoord].value = change.newValue;
        wb["Assumptions"].data[cellCoord].isAiModified = true;
        wb["Assumptions"].data[cellCoord].aiDelta = change.delta;
      }
    });
  }
  memoryWorkbookStore[cleanTicker] = wb;

  // In non-browser / SSR / test environments, update in-memory stores
  if (typeof window === "undefined") {
    memoryVersionStore[cleanTicker] = updatedVersions;
    memoryChangelogStore[cleanTicker] = updatedEvents;
    if (typeof fetch === "function") {
      fetch(`/api/workspace/${encodeURIComponent(cleanTicker)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          versionTag,
          title: params.title,
          targetPrice: newTP,
          priorTargetPrice: priorTP,
          wacc: params.wacc,
          summary: params.summary,
          changes: params.changes,
        }),
      }).catch(() => {});
      fetch(`/api/workspace/${encodeURIComponent(cleanTicker)}/changelog`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "record", event: newEvent }),
      }).catch(() => {});
    }
    return { version: newVersion, changelogEvent: newEvent };
  }

  // Persist to localStorage if running in browser
  try {
    localStorage.setItem(`equigen_model_versions_${cleanTicker}`, JSON.stringify(updatedVersions));
    localStorage.setItem(`equigen_changelog_${cleanTicker}`, JSON.stringify(updatedEvents));
    localStorage.setItem(`equigen_excel_grid_${cleanTicker}`, JSON.stringify(wb));

    // Notify other components via window events
    window.dispatchEvent(
      new CustomEvent("equigen:workspace-updated", {
        detail: { ticker: cleanTicker, version: newVersion, changelog: newEvent },
      })
    );
    window.dispatchEvent(new Event("storage"));

    // Background sync to database persistence API
    if (typeof fetch === "function") {
      fetch(`/api/workspace/${encodeURIComponent(cleanTicker)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          versionTag,
          title: params.title,
          targetPrice: newTP,
          priorTargetPrice: priorTP,
          wacc: params.wacc,
          summary: params.summary,
          changes: params.changes,
        }),
      }).catch(() => {});

      fetch(`/api/workspace/${encodeURIComponent(cleanTicker)}/changelog`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "record", event: newEvent }),
      }).catch(() => {});
    }
  } catch (e) {
    console.warn("[WorkspaceManager] Failed to persist new model version:", e);
  }

  return { version: newVersion, changelogEvent: newEvent };
}

/**
 * Retrieves the SEBI RA changelog timeline events for a company
 */
export function getWorkspaceChangelog(ticker: string): ChangeEventItem[] {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const defaultList = SEED_CHANGELOGS[cleanTicker] || SEED_CHANGELOGS.INFY;

  if (typeof window === "undefined") {
    if (memoryChangelogStore[cleanTicker]) {
      return memoryChangelogStore[cleanTicker];
    }
    memoryChangelogStore[cleanTicker] = defaultList;
    return defaultList;
  }

  try {
    const saved = localStorage.getItem(`equigen_changelog_${cleanTicker}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (_e) {}

  return defaultList;
}

export interface AppendChangelogEventParams {
  eventType: ChangelogEventType;
  versionTag?: string;
  title: string;
  triggerType: ChangelogTriggerType;
  triggerSource: string;
  filingRef?: string;
  exchange?: string;
  actorName?: string;
  actorRole?: string;
  actorSebiRegNo?: string;
  changes: ModelChangeDetail[];
  valuationImpact?: ChangeEventItem["valuationImpact"];
  evidencePackMarkdown?: string;
  syncToServer?: boolean;
}

function formatChangelogDisplayDate(now: Date): string {
  return (
    now.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }) + ` · ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} IST`
  );
}

function persistChangelogEvents(
  cleanTicker: string,
  updatedEvents: ChangeEventItem[],
  dispatchedEvent?: ChangeEventItem
) {
  if (typeof window === "undefined") {
    memoryChangelogStore[cleanTicker] = updatedEvents;
    return;
  }
  try {
    localStorage.setItem(`equigen_changelog_${cleanTicker}`, JSON.stringify(updatedEvents));
    window.dispatchEvent(
      new CustomEvent("equigen:workspace-updated", {
        detail: { ticker: cleanTicker, changelog: dispatchedEvent },
      })
    );
    window.dispatchEvent(new Event("storage"));
  } catch (e) {
    console.warn("[WorkspaceManager] Failed to persist changelog events:", e);
  }
}

/**
 * Appends an immutable, SHA-256 hash-chained audit event (Copilot Apply, Undo, Manual Edit,
 * What-If Calibration, Rollback, or Supervisory Sign-off) to the company's Change Log ledger.
 */
export function appendWorkspaceChangelogEvent(
  ticker: string,
  params: AppendChangelogEventParams
): ChangeEventItem {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const currentEvents = getWorkspaceChangelog(cleanTicker);
  const now = new Date();
  const isoTimestamp = now.toISOString();
  const parentHash = currentEvents[0]?.recordHash || GENESIS_CHAIN_HASH;
  const nextSeq = (currentEvents[0]?.sequenceNumber || currentEvents.length) + 1;
  const versionTag =
    params.versionTag ||
    `${currentEvents[0]?.versionTag?.replace(/\.\d+$/, "") || "v2"}.${nextSeq}`;
  const actorName = params.actorName || "Research Analyst";

  const recordHash = computeChangelogRecordHash({
    previousHash: parentHash,
    ticker: cleanTicker,
    versionTag,
    eventType: params.eventType,
    title: params.title,
    actorName,
    triggerSource: params.triggerSource,
    isoTimestamp,
    changes: params.changes,
    valuationImpact: params.valuationImpact,
  });

  const newEvent: ChangeEventItem = {
    id: `cl-${cleanTicker.toLowerCase()}-${params.eventType}-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
    sequenceNumber: nextSeq,
    eventType: params.eventType,
    versionTag,
    date: formatChangelogDisplayDate(now),
    isoTimestamp,
    title: params.title,
    trigger: {
      type: params.triggerType,
      source: params.triggerSource,
      filingRef: params.filingRef,
      exchange: params.exchange || (params.triggerType === "ai_copilot" ? "Workspace Copilot" : "Analyst Desk"),
    },
    actor: {
      name: actorName,
      role: params.actorRole || (params.triggerType === "ai_copilot" ? "AI Copilot + Analyst Review" : "Equity Research Analyst"),
      sebiRegNo: params.actorSebiRegNo,
    },
    recordHash,
    previousHash: parentHash,
    isVerifiedChain: true,
    hashVersion: 2,
    changes: params.changes,
    valuationImpact: params.valuationImpact,
    evidencePackMarkdown: params.evidencePackMarkdown,
  };

  const updatedEvents = [newEvent, ...currentEvents].slice(0, 250);
  persistChangelogEvents(cleanTicker, updatedEvents, newEvent);

  if (params.syncToServer !== false && typeof window !== "undefined" && typeof fetch === "function") {
    fetch(`/api/workspace/${encodeURIComponent(cleanTicker)}/changelog`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "record", event: newEvent }),
    }).catch(() => {});
  }

  return newEvent;
}

/**
 * Attaches an immutable supervisory or compliance annotation to a specific changelog entry.
 */
export function annotateWorkspaceChangelogEvent(
  ticker: string,
  eventId: string,
  noteInput: { note: string; author?: string; role?: string; sebiRegNo?: string }
): ChangelogNote | null {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const trimmed = noteInput.note.trim();
  if (!trimmed) return null;

  const currentEvents = getWorkspaceChangelog(cleanTicker);
  const idx = currentEvents.findIndex((e) => e.id === eventId);
  if (idx === -1) return null;

  const newNote: ChangelogNote = {
    id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    author: noteInput.author || "Supervisory Analyst",
    role: noteInput.role || "Research Reviewer",
    sebiRegNo: noteInput.sebiRegNo,
    note: trimmed,
    createdAt: new Date().toISOString(),
  };

  const updatedTarget: ChangeEventItem = {
    ...currentEvents[idx],
    notes: [...(currentEvents[idx].notes || []), newNote],
  };
  const updatedEvents = currentEvents.map((e, i) => (i === idx ? updatedTarget : e));
  persistChangelogEvents(cleanTicker, updatedEvents, updatedTarget);

  if (typeof window !== "undefined" && typeof fetch === "function") {
    fetch(`/api/workspace/${encodeURIComponent(cleanTicker)}/changelog`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "annotate", eventId, note: newNote }),
    }).catch(() => {});
  }

  return newNote;
}

/**
 * Performs an audit-safe forward rollback: restores pre-change cell values/formulas
 * in the active Excel workbook and appends a new SHA-256 `rollback` revision event.
 */
export function rollbackWorkspaceToEvent(
  ticker: string,
  eventId: string,
  actor?: { name?: string; role?: string; sebiRegNo?: string }
): ChangeEventItem | null {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const currentEvents = getWorkspaceChangelog(cleanTicker);
  const targetEvent = currentEvents.find((e) => e.id === eventId);
  if (!targetEvent || !targetEvent.changes || targetEvent.changes.length === 0) {
    return null;
  }

  const wb = getWorkspaceWorkbook(cleanTicker);
  const revertedChanges: ModelChangeDetail[] = [];

  for (const ch of targetEvent.changes) {
    const bangIdx = ch.cellId.indexOf("!");
    const sheetName = bangIdx > 0 ? ch.cellId.slice(0, bangIdx) : ch.sheet || "Assumptions";
    const coord = (bangIdx > 0 ? ch.cellId.slice(bangIdx + 1) : ch.cellId).trim().toUpperCase();
    const sheet = wb[sheetName];
    if (sheet && sheet.data && /^[A-Z]+\d+$/.test(coord)) {
      const existing = sheet.data[coord] || { value: "" };
      const numericParse = Number(String(ch.oldValue).replace(/[₹$€£,\s]/g, ""));
      const restoredVal =
        !ch.oldFormula && ch.oldValue !== "" && !isNaN(numericParse) && /^[-+]?[\d,.₹$€£\s]+$/.test(ch.oldValue)
          ? numericParse
          : ch.oldValue;
      sheet.data[coord] = {
        ...existing,
        value: restoredVal,
        formula: ch.oldFormula,
        isAiModified: false,
        aiDelta: undefined,
      };
      revertedChanges.push({
        cellId: `${sheetName}!${coord}`,
        metric: ch.metric,
        sheet: sheetName,
        oldValue: existing.value != null ? String(existing.value) : ch.newValue,
        newValue: ch.oldValue,
        oldFormula: existing.formula,
        newFormula: ch.oldFormula,
        delta: "Rolled Back",
        isNegative: false,
        reason: `Rolled back change from ${targetEvent.versionTag} (${targetEvent.title})`,
        citation: `Audit Rollback · Ref ${targetEvent.recordHash.slice(0, 12)}`,
      });
    }
  }

  if (revertedChanges.length === 0) return null;

  memoryWorkbookStore[cleanTicker] = wb;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`equigen_excel_grid_${cleanTicker}`, JSON.stringify(wb));
      localStorage.setItem(getWorkbookStorageKey(cleanTicker, "v2"), JSON.stringify(wb));
    } catch {}
  }

  return appendWorkspaceChangelogEvent(cleanTicker, {
    eventType: "rollback",
    title: `Audit Rollback of ${targetEvent.versionTag}: ${targetEvent.title}`,
    triggerType: "governance",
    triggerSource: `Point-in-Time Rollback of SHA-256 Event ${targetEvent.recordHash.slice(0, 12)}…`,
    filingRef: `ROLLBACK-${targetEvent.versionTag.toUpperCase()}`,
    exchange: "Audit Ledger",
    actorName: actor?.name || "Lead Analyst (Rollback)",
    actorRole: actor?.role || "Supervisory Analyst",
    actorSebiRegNo: actor?.sebiRegNo,
    changes: revertedChanges,
  });
}

/**
 * Fetches server-persisted changelog events and merges cleanly with local events.
 */
export async function syncWorkspaceChangelogFromServer(
  ticker: string
): Promise<ChangeEventItem[]> {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const localEvents = getWorkspaceChangelog(cleanTicker);
  if (typeof fetch !== "function") {
    return localEvents;
  }

  try {
    const res = await fetch(`/api/workspace/${encodeURIComponent(cleanTicker)}/changelog`);
    if (!res.ok) return localEvents;
    const data = (await res.json()) as { events?: ChangeEventItem[] };
    if (!Array.isArray(data.events) || data.events.length === 0) {
      return localEvents;
    }

    const byKey = new Map<string, ChangeEventItem>();
    for (const ev of data.events) {
      byKey.set(ev.recordHash || ev.id, ev);
    }
    for (const ev of localEvents) {
      const k = ev.recordHash || ev.id;
      if (!byKey.has(k)) {
        byKey.set(k, ev);
      } else if (ev.notes && ev.notes.length > (byKey.get(k)?.notes?.length || 0)) {
        byKey.set(k, { ...byKey.get(k)!, notes: ev.notes });
      }
    }

    const merged = Array.from(byKey.values()).sort((a, b) => {
      const ta = a.isoTimestamp ? Date.parse(a.isoTimestamp) : 0;
      const tb = b.isoTimestamp ? Date.parse(b.isoTimestamp) : 0;
      if (ta && tb && ta !== tb) return tb - ta;
      return (b.sequenceNumber || 0) - (a.sequenceNumber || 0);
    });

    try {
      localStorage.setItem(`equigen_changelog_${cleanTicker}`, JSON.stringify(merged));
    } catch {}
    return merged;
  } catch {
    return localEvents;
  }
}

/**
 * Fetches server-persisted model versions from PostgreSQL Prisma and merges cleanly with local cache.
 */
export async function syncWorkspaceVersionsFromServer(
  ticker: string
): Promise<WorkspaceVersion[]> {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const localVersions = getWorkspaceVersions(cleanTicker);
  if (typeof fetch !== "function") {
    return localVersions;
  }

  try {
    const res = await fetch(`/api/workspace/${encodeURIComponent(cleanTicker)}`);
    if (!res.ok) return localVersions;
    const data = (await res.json()) as {
      versions?: Array<{
        id: string;
        versionTag: string;
        versionNumber: number;
        title: string;
        author: string;
        status: string;
        targetPrice?: number | null;
        wacc?: number | null;
        recordHash?: string | null;
        previousHash?: string | null;
        createdAt: string;
      }>;
    };

    if (!Array.isArray(data.versions) || data.versions.length === 0) {
      return localVersions;
    }

    const byTag = new Map<string, WorkspaceVersion>();
    for (const v of localVersions) {
      byTag.set(v.versionTag.toLowerCase(), v);
    }

    for (const sv of data.versions) {
      const tagKey = sv.versionTag.toLowerCase();
      const mapped: WorkspaceVersion = {
        id: sv.id,
        versionTag: sv.versionTag,
        versionNumber: sv.versionNumber,
        fileName: `${cleanTicker}_Model_${sv.versionTag}.xlsx`,
        title: sv.title,
        author: sv.author,
        status: (sv.status as WorkspaceVersion["status"]) || "committed",
        targetPrice: sv.targetPrice != null ? sv.targetPrice : undefined,
        wacc: sv.wacc != null ? sv.wacc : undefined,
        createdAt: sv.createdAt,
        recordHash: sv.recordHash || undefined,
        previousHash: sv.previousHash || undefined,
      };

      if (!byTag.has(tagKey)) {
        byTag.set(tagKey, mapped);
      } else {
        const existing = byTag.get(tagKey)!;
        byTag.set(tagKey, {
          ...mapped,
          changes: existing.changes || mapped.changes,
          summary: existing.summary || mapped.summary,
        });
      }
    }

    const merged = Array.from(byTag.values()).sort((a, b) => a.versionNumber - b.versionNumber);

    memoryVersionStore[cleanTicker] = merged;
    try {
      localStorage.setItem(`equigen_model_versions_${cleanTicker}`, JSON.stringify(merged));
    } catch {}

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("equigen:model-versions-updated", {
          detail: { ticker: cleanTicker, versions: merged },
        })
      );
    }

    return merged;
  } catch {
    return localVersions;
  }
}

/**
 * Formally accepts and adopts a model version (e.g. v3) as the canonical active baseline.
 * Writes a cryptographically signed SEBI RA audit log entry.
 */
export function acceptWorkspaceVersion(
  ticker: string,
  versionTag: string,
  author?: string
): { version: WorkspaceVersion; changelogEvent: ChangeEventItem } {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const versions = getWorkspaceVersions(cleanTicker);
  const targetTag = versionTag.toLowerCase();

  const foundIdx = versions.findIndex((v) => v.versionTag.toLowerCase() === targetTag);
  if (foundIdx === -1) {
    throw new Error(`Version ${versionTag} not found for ${cleanTicker}`);
  }

  const acceptedVer: WorkspaceVersion = {
    ...versions[foundIdx],
    status: "accepted",
  };

  const updatedVersions = versions.map((v, idx) => {
    if (idx === foundIdx) return acceptedVer;
    if (v.status === "active") return { ...v, status: "committed" as const };
    return v;
  });

  const now = new Date();
  if (typeof window === "undefined") {
    memoryVersionStore[cleanTicker] = updatedVersions;
  } else {
    try {
      localStorage.setItem(`equigen_model_versions_${cleanTicker}`, JSON.stringify(updatedVersions));
    } catch (e) {
      console.warn("[WorkspaceManager] Failed to persist accepted version:", e);
    }
  }

  const acceptEvent = appendWorkspaceChangelogEvent(cleanTicker, {
    eventType: "version_accept",
    versionTag: `${versionTag}.0`,
    title: `SEBI RA Sign-off: Model ${versionTag.toUpperCase()} Formally Accepted & Adopted`,
    triggerType: "governance",
    triggerSource: "Supervisory Analyst / Research Director Model Acceptance Sign-off",
    filingRef: `SEBI-RA-VER-${versionTag.toUpperCase()}-${now.getFullYear()}`,
    exchange: "SEBI Compliance Ledger",
    actorName: author || "Vikram Malhotra (SEBI RA)",
    actorRole: "Lead Equity Research Analyst",
    actorSebiRegNo: "INH000084321",
    changes: acceptedVer.changes || [],
    valuationImpact:
      acceptedVer.targetPrice && acceptedVer.priorTargetPrice
        ? {
            priorTP: `₹${acceptedVer.priorTargetPrice.toLocaleString("en-IN")}`,
            newTP: `₹${acceptedVer.targetPrice.toLocaleString("en-IN")}`,
            deltaPct: `${acceptedVer.targetPrice >= acceptedVer.priorTargetPrice ? "+" : ""}${(((acceptedVer.targetPrice - acceptedVer.priorTargetPrice) / acceptedVer.priorTargetPrice) * 100).toFixed(2)}%`,
          }
        : undefined,
  });

  return { version: acceptedVer, changelogEvent: acceptEvent };
}

/**
 * Rejects and reverts a model version (e.g. v3), rolling the active model back to the prior version (e.g. v2).
 * Writes a SEBI compliance audit event documenting the rejection reasoning.
 */
export function rejectWorkspaceVersion(
  ticker: string,
  versionTag: string,
  reason?: string,
  author?: string
): { revertedToVersion: WorkspaceVersion; changelogEvent: ChangeEventItem } {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const versions = getWorkspaceVersions(cleanTicker);
  const targetTag = versionTag.toLowerCase();

  const foundIdx = versions.findIndex((v) => v.versionTag.toLowerCase() === targetTag);
  if (foundIdx === -1) {
    throw new Error(`Version ${versionTag} not found for ${cleanTicker}`);
  }

  const rejectedVer: WorkspaceVersion = {
    ...versions[foundIdx],
    status: "rejected",
    summary: reason ? `Rejected: ${reason}` : versions[foundIdx].summary,
  };

  // Revert back to the preceding version
  const fallbackIdx = Math.max(0, foundIdx - 1);
  const revertedToVersion: WorkspaceVersion = {
    ...versions[fallbackIdx],
    status: "committed",
  };

  const updatedVersions = versions.map((v, idx) => {
    if (idx === foundIdx) return rejectedVer;
    if (idx === fallbackIdx) return revertedToVersion;
    return v;
  });

  const now = new Date();

  // Restore cell values in workbook before appending rollback event
  const wb = getWorkspaceWorkbook(cleanTicker);
  if (rejectedVer.changes) {
    if (revertedToVersion.targetPrice && wb["DCF Valuation"]?.data?.["B16"]) {
      wb["DCF Valuation"].data["B16"].value = revertedToVersion.targetPrice;
      wb["DCF Valuation"].data["B16"].isAiModified = false;
    }
    if (revertedToVersion.wacc && wb["DCF Valuation"]?.data?.["B8"]) {
      wb["DCF Valuation"].data["B8"].value = revertedToVersion.wacc;
    }
    rejectedVer.changes.forEach((change) => {
      const cellCoordMatch = change.cellId.match(/(?:Assumptions!)?([A-Z]+\d+)/i);
      const cellCoord = cellCoordMatch ? cellCoordMatch[1].toUpperCase() : null;
      if (cellCoord && wb["Assumptions"]?.data?.[cellCoord]) {
        wb["Assumptions"].data[cellCoord].value = change.oldValue;
        wb["Assumptions"].data[cellCoord].isAiModified = false;
      }
    });
    memoryWorkbookStore[cleanTicker] = wb;
  }

  if (typeof window === "undefined") {
    memoryVersionStore[cleanTicker] = updatedVersions;
  } else {
    try {
      localStorage.setItem(`equigen_model_versions_${cleanTicker}`, JSON.stringify(updatedVersions));
      localStorage.setItem(`equigen_excel_grid_${cleanTicker}`, JSON.stringify(wb));
    } catch (e) {
      console.warn("[WorkspaceManager] Failed to persist rejected version:", e);
    }
  }

  const rejectEvent = appendWorkspaceChangelogEvent(cleanTicker, {
    eventType: "version_reject",
    versionTag: `${versionTag}.0`,
    title: `Model ${versionTag.toUpperCase()} Rejected — Reverted to ${revertedToVersion.versionTag.toUpperCase()}`,
    triggerType: "governance",
    triggerSource: reason || "Reviewer Discretion: Model Recalibration Assumptions Declined",
    filingRef: `REJECTION-AUDIT-${versionTag.toUpperCase()}-${now.getFullYear()}`,
    exchange: "SEBI Compliance Ledger",
    actorName: author || "Vikram Malhotra (SEBI RA)",
    actorRole: "Lead Equity Research Analyst",
    actorSebiRegNo: "INH000084321",
    changes: (rejectedVer.changes || []).map((c) => ({
      ...c,
      delta: "Reverted",
      reason: `Reverted to ${revertedToVersion.versionTag.toUpperCase()} baseline: ${c.oldValue}`,
    })),
    valuationImpact: revertedToVersion.targetPrice
      ? {
          priorTP: rejectedVer.targetPrice ? `₹${rejectedVer.targetPrice.toLocaleString("en-IN")}` : "N/A",
          newTP: `₹${revertedToVersion.targetPrice.toLocaleString("en-IN")}`,
          deltaPct: "Reverted",
        }
      : undefined,
  });

  return { revertedToVersion, changelogEvent: rejectEvent };
}

export interface VersionComparisonData {
  baseVersion: string;
  targetVersion: string;
  targetPrice: {
    baseline: number;
    updated: number;
    delta: number;
    deltaPct: number;
  };
  sheets: Record<
    string,
    {
      modifiedCount: number;
      rows: VersionComparisonRow[];
    }
  >;
  proposals: Array<{
    id: string;
    targetAddress: string;
    sheet: string;
    cellRef: string;
    metricName: string;
    baselineValue: string | number;
    proposedValue: string | number;
    uncertainty: "low" | "medium" | "high";
    origin: string;
    rationale: string;
    citations: Array<{
      document: string;
      page: number;
      table: string;
      excerpt: string;
    }>;
  }>;
}

/**
 * Returns dynamic sheet rows, cell deltas, and driver proposals comparing any two versions
 * (e.g. v1 vs v2, v2 vs v3, v1 vs v3).
 */
export function getWorkspaceVersionComparison(
  ticker: string,
  baseTag: string,
  targetTag: string
): VersionComparisonData {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const versions = getWorkspaceVersions(cleanTicker);
  const cleanBase = (baseTag || "v1").toLowerCase();
  const cleanTarget = (targetTag || "v2").toLowerCase();

  const baseVer = versions.find((v) => v.versionTag.toLowerCase() === cleanBase) || versions[0];
  const targetVer =
    versions.find((v) => v.versionTag.toLowerCase() === cleanTarget) || versions[versions.length - 1];

  // Specific Reliance high-fidelity comparisons (v2 vs v3, v1 vs v3)
  if (cleanTicker === "RELIANCE" && (cleanTarget === "v3" || cleanBase === "v3")) {
    const isV2VsV3 = cleanBase === "v2" && cleanTarget === "v3";
    const baseArpu = isV2VsV3 ? "₹195.10" : "₹181.70";
    const baseArpuFormula = isV2VsV3 ? "=Headline_Tariff_Hike_v2" : "=Base_ARPU_v1";
    const targetArpu = "₹208.50";
    const targetArpuFormula = "=Jio_5G_Uncapped_Monetization_v3";
    const arpuDelta = isV2VsV3 ? "+6.87%" : "+14.75%";

    const baseWacc = "11.2%";
    const targetWacc = "10.8%";
    const waccDelta = "-40 bps";

    const baseTp = isV2VsV3 ? 1077 : 1020;
    const targetTp = targetVer.targetPrice || 1243;
    const tpDelta = targetTp - baseTp;
    const tpDeltaPct = parseFloat(((tpDelta / baseTp) * 100).toFixed(2));

    return {
      baseVersion: cleanBase,
      targetVersion: cleanTarget,
      targetPrice: {
        baseline: baseTp,
        updated: targetTp,
        delta: tpDelta,
        deltaPct: tpDeltaPct,
      },
      sheets: {
        Assumptions: {
          modifiedCount: 4,
          rows: [
            {
              rowNum: 1,
              metric: "RELIANCE INDUSTRIES OPERATIONAL & SEGMENT ASSUMPTIONS",
              cellRef: "A1",
              isHeader: true,
              v1: "",
              v2: "",
              v1Formula: "",
              v2Formula: "",
              hasChanged: false,
            },
            {
              rowNum: 2,
              metric: "Jio ARPU (₹/subscriber/month)",
              cellRef: "B2",
              v1: baseArpu,
              v2: targetArpu,
              v1Formula: baseArpuFormula,
              v2Formula: targetArpuFormula,
              hasChanged: true,
              delta: arpuDelta,
              isNegative: false,
              changeDetail: {
                cellId: "Assumptions!B2",
                metric: "Jio ARPU (₹/subscriber/month)",
                sheet: "Assumptions",
                oldValue: baseArpu,
                newValue: targetArpu,
                delta: arpuDelta,
                isNegative: false,
                reason: "Post-IPO 5G uncapped tier monetization & tariff hike realization.",
                citation: "Jio Infocomm Draft Red Herring Prospectus (DRHP) / SOTP",
              },
            },
            {
              rowNum: 3,
              metric: "Jio Active Subscriber Base (Mn)",
              cellRef: "B3",
              v1: isV2VsV3 ? "498.5" : "482.0",
              v2: "515.0",
              v1Formula: "=Subscribers_v2",
              v2Formula: "=Subscribers_v3",
              hasChanged: true,
              delta: isV2VsV3 ? "+16.5 Mn" : "+33.0 Mn",
              isNegative: false,
              changeDetail: {
                cellId: "Assumptions!B3",
                metric: "Jio Active Subscriber Base (Mn)",
                sheet: "Assumptions",
                oldValue: isV2VsV3 ? "498.5" : "482.0",
                newValue: "515.0",
                delta: isV2VsV3 ? "+16.5 Mn" : "+33.0 Mn",
                isNegative: false,
                reason: "Accelerated rural 5G AirFiber adoption and wireless churn reduction.",
                citation: "Reliance Telecom Performance Schedule",
              },
            },
            {
              rowNum: 4,
              metric: "Retail Store Footprint Growth (YoY)",
              cellRef: "B4",
              v1: "14.5%",
              v2: "14.5%",
              v1Formula: "=Retail_Footprint_v2",
              v2Formula: "=Retail_Footprint_v2",
              hasChanged: false,
            },
            {
              rowNum: 5,
              metric: "Blended Cost of Capital (WACC)",
              cellRef: "B5",
              v1: baseWacc,
              v2: targetWacc,
              v1Formula: "=Ke*Equity_Wt + Kd*(1-Tax)*Debt_Wt_v2",
              v2Formula: "=Ke*Equity_Wt + Kd*(1-Tax)*Debt_Wt_v3",
              hasChanged: true,
              delta: waccDelta,
              isNegative: false,
              changeDetail: {
                cellId: "Assumptions!B5",
                metric: "Blended Cost of Capital (WACC)",
                sheet: "Assumptions",
                oldValue: baseWacc,
                newValue: targetWacc,
                delta: waccDelta,
                isNegative: false,
                reason: "Deleveraging from IPO OFS proceeds reducing parent net debt and interest coverage spread.",
                citation: "Consolidated Balance Sheet Post-OFS",
              },
            },
            {
              rowNum: 6,
              metric: "Consolidated Net Debt (₹ Cr)",
              cellRef: "B6",
              v1: isV2VsV3 ? "₹1,16,213 Cr" : "₹1,24,000 Cr",
              v2: "₹56,000 Cr",
              v1Formula: "=Total_Debt - Cash_v2",
              v2Formula: "=Total_Debt - Cash_v3",
              hasChanged: true,
              delta: "-₹60,213 Cr (-51.8%)",
              isNegative: false,
              changeDetail: {
                cellId: "Assumptions!B6",
                metric: "Consolidated Net Debt (₹ Cr)",
                sheet: "Assumptions",
                oldValue: isV2VsV3 ? "₹1,16,213 Cr" : "₹1,24,000 Cr",
                newValue: "₹56,000 Cr",
                delta: "-₹60,213 Cr (-51.8%)",
                isNegative: false,
                reason: "Net debt paydown funded by Jio public offering proceeds.",
                citation: "SEBI Compliance Archive / RIL DRHP Statement",
              },
            },
          ],
        },
        "P&L": {
          modifiedCount: 3,
          rows: [
            {
              rowNum: 1,
              metric: "CONSOLIDATED STATEMENT OF PROFIT & LOSS (₹ Cr)",
              cellRef: "A1",
              isHeader: true,
              v1: "",
              v2: "",
              v1Formula: "",
              v2Formula: "",
              hasChanged: false,
            },
            {
              rowNum: 2,
              metric: "Revenue from Operations / Gross Turnover",
              cellRef: "C2",
              v1: "2,54,623",
              v2: "2,62,800",
              v1Formula: "=Disclosed_Statutory_Actual",
              v2Formula: "=Post_IPO_Forecast_Actual",
              hasChanged: true,
              delta: "+3.21%",
              isNegative: false,
              changeDetail: {
                cellId: "P&L!C2",
                metric: "Revenue from Operations / Gross Turnover",
                sheet: "P&L",
                oldValue: "₹2,54,623 Cr",
                newValue: "₹2,62,800 Cr",
                delta: "+3.21%",
                isNegative: false,
                reason: "Post-IPO revenue uplift from uncapped 5G monetization.",
                citation: "Consolidated Segment P&L",
              },
            },
            {
              rowNum: 3,
              metric: "Operating Profit (EBITDA)",
              cellRef: "C3",
              v1: "45,885",
              v2: "48,200",
              v1Formula: "=EBITDA_v2",
              v2Formula: "=EBITDA_v3",
              hasChanged: true,
              delta: "+5.05%",
              isNegative: false,
              changeDetail: {
                cellId: "P&L!C3",
                metric: "Operating Profit (EBITDA)",
                sheet: "P&L",
                oldValue: "₹45,885 Cr",
                newValue: "₹48,200 Cr",
                delta: "+5.05%",
                isNegative: false,
                reason: "Operating leverage expansion across digital services.",
                citation: "Consolidated Segment P&L",
              },
            },
          ],
        },
      },
      proposals: [
        {
          id: "prop_ril_v3_1",
          targetAddress: "Assumptions!B2",
          sheet: "Assumptions",
          cellRef: "B2",
          metricName: "Jio ARPU (₹/subscriber/month)",
          baselineValue: baseArpu,
          proposedValue: targetArpu,
          uncertainty: "low",
          origin: "JIO_IPO_SOTP",
          rationale: "Post-IPO uncapped 5G tier monetization & tariff hike realization.",
          citations: [
            {
              document: "Reliance_Jio_DRHP.pdf",
              page: 14,
              table: "Table 1.4: Blended ARPU",
              excerpt: "Blended monthly ARPU escalated to ₹208.50 supported by 5G premium monetization.",
            },
          ],
        },
        {
          id: "prop_ril_v3_2",
          targetAddress: "Assumptions!B5",
          sheet: "Assumptions",
          cellRef: "B5",
          metricName: "Blended Cost of Capital (WACC)",
          baselineValue: baseWacc,
          proposedValue: targetWacc,
          uncertainty: "low",
          origin: "CORPORATE_ACTION",
          rationale: "Deleveraging from IPO OFS proceeds reducing parent net debt and interest coverage spread.",
          citations: [
            {
              document: "RIL_Balance_Sheet_Post_OFS.pdf",
              page: 8,
              table: "Table 2: Capital Structure",
              excerpt: "Net debt paydown of ₹60,213 Cr compresses WACC to 10.8%.",
            },
          ],
        },
        {
          id: "prop_ril_v3_3",
          targetAddress: "Assumptions!B6",
          sheet: "Assumptions",
          cellRef: "B6",
          metricName: "Consolidated Net Debt (₹ Cr)",
          baselineValue: isV2VsV3 ? "₹1,16,213 Cr" : "₹1,24,000 Cr",
          proposedValue: "₹56,000 Cr",
          uncertainty: "low",
          origin: "BALANCE_SHEET_DELEVERAGING",
          rationale: "Net debt paydown funded by Jio public offering proceeds.",
          citations: [
            {
              document: "RIL_Balance_Sheet_Post_OFS.pdf",
              page: 3,
              table: "Net Debt Reconciliation",
              excerpt: "Parent net debt reduced to ₹56,000 Cr post listing OFS receipt.",
            },
          ],
        },
      ],
    };
  }

  // Default dynamic baseline vs target comparison
  const basePrice = baseVer.targetPrice || 1077;
  const targetPrice = targetVer.targetPrice || 1243;
  const delta = targetPrice - basePrice;
  const deltaPct = parseFloat(((delta / basePrice) * 100).toFixed(2));

  // Extract changes from targetVer
  const targetChanges = targetVer.changes || [];
  const modifiedCount = targetChanges.length;

  const rows: VersionComparisonRow[] = [
    {
      rowNum: 1,
      metric: `${cleanTicker} OPERATIONAL ASSUMPTIONS & DRIVERS`,
      cellRef: "A1",
      isHeader: true,
      v1: "",
      v2: "",
      v1Formula: "",
      v2Formula: "",
      hasChanged: false,
    },
  ];

  targetChanges.forEach((ch, idx) => {
    rows.push({
      rowNum: idx + 2,
      metric: ch.metric,
      cellRef: ch.cellId.split("!")[1] || `B${idx + 2}`,
      v1: ch.oldValue,
      v2: ch.newValue,
      v1Formula: `=${ch.metric.replace(/[^a-zA-Z0-9]/g, "_")}_${cleanBase}`,
      v2Formula: `=${ch.metric.replace(/[^a-zA-Z0-9]/g, "_")}_${cleanTarget}`,
      hasChanged: true,
      delta: ch.delta,
      isNegative: ch.isNegative || false,
      changeDetail: ch,
    });
  });

  return {
    baseVersion: cleanBase,
    targetVersion: cleanTarget,
    targetPrice: {
      baseline: basePrice,
      updated: targetPrice,
      delta,
      deltaPct,
    },
    sheets: {
      Assumptions: {
        modifiedCount,
        rows,
      },
    },
    proposals: targetChanges.map((ch, idx) => ({
      id: `prop_${cleanTicker}_${idx + 1}`,
      targetAddress: ch.cellId,
      sheet: ch.sheet,
      cellRef: ch.cellId.split("!")[1] || `B${idx + 2}`,
      metricName: ch.metric,
      baselineValue: ch.oldValue,
      proposedValue: ch.newValue,
      uncertainty: "low" as const,
      origin: "MODEL_REVISION",
      rationale: ch.reason,
      citations: [
        {
          document: ch.citation || `${cleanTicker}_Filing.pdf`,
          page: 1,
          table: "Key Drivers",
          excerpt: ch.reason,
        },
      ],
    })),
  };
}

// ─── Interactive Workbook & Grid Accessors ───────────────────────────────────

/**
 * Retrieves the full interactive spreadsheet workbook for a company ticker.
 */
export function getWorkspaceWorkbook(ticker: string, versionTag?: string): ExcelWorkbookModel {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const normalizedVersion = versionTag ? normalizeWorkbookVersionKey(versionTag) : undefined;

  if (typeof window !== "undefined") {
    try {
      if (normalizedVersion) {
        const versionedKey = getWorkbookStorageKey(cleanTicker, normalizedVersion);
        const cachedVersioned = localStorage.getItem(versionedKey);
        if (cachedVersioned) {
          return JSON.parse(cachedVersioned);
        }
      }
      const cached = localStorage.getItem(`equigen_excel_grid_${cleanTicker}`);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (_e) {}
  }

  if (!normalizedVersion && memoryWorkbookStore[cleanTicker]) {
    return memoryWorkbookStore[cleanTicker];
  }

  const generated = normalizedVersion
    ? generateVersionedExcelWorkbook(cleanTicker, normalizedVersion)
    : generateCompanyExcelWorkbook(cleanTicker);
  if (!normalizedVersion) {
    memoryWorkbookStore[cleanTicker] = generated;
  }
  return generated;
}

/**
 * Mutates an interactive cell in the financial model workbook.
 */
export function updateWorkspaceCell(
  ticker: string,
  sheetName: string,
  cellAddress: string,
  value: string | number,
  formula?: string,
  reason?: string,
  citation?: { document: string; page?: number; quote?: string }
): {
  success: boolean;
  sheet: string;
  cell: string;
  previousValue?: string | number;
  newValue: string | number;
  formula?: string;
  isAiModified: boolean;
  workbookSummary: Record<string, { rowCount: number; colCount: number; modifiedCount: number }>;
} {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const wb = getWorkspaceWorkbook(cleanTicker);
  const targetSheet = wb[sheetName];
  if (!targetSheet) {
    throw new Error(
      `Sheet '${sheetName}' not found in workbook for ${cleanTicker}. Available sheets: ${Object.keys(wb).join(", ")}`
    );
  }

  const coord = cellAddress.toUpperCase();
  const prevCell = targetSheet.data[coord];
  const prevValue = prevCell?.value;

  targetSheet.data[coord] = {
    ...prevCell,
    value,
    formula: formula || prevCell?.formula,
    isAiModified: true,
    aiDelta: prevValue !== undefined ? `${value} (prev: ${prevValue})` : undefined,
    aiCitation: citation
      ? {
          filingRef: citation.document,
          document: citation.document,
          page: citation.page || 1,
          quote: citation.quote || reason || "External Model Recalibration",
        }
      : prevCell?.aiCitation,
  };

  targetSheet.modifiedCount = Object.values(targetSheet.data).filter((c) => c.isAiModified).length;
  memoryWorkbookStore[cleanTicker] = wb;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`equigen_excel_grid_${cleanTicker}`, JSON.stringify(wb));
      window.dispatchEvent(
        new CustomEvent("equigen:grid-cell-updated", {
          detail: { ticker: cleanTicker, sheetName, cellAddress: coord, value },
        })
      );
    } catch (_e) {}
  }

  const workbookSummary: Record<string, { rowCount: number; colCount: number; modifiedCount: number }> = {};
  for (const [k, v] of Object.entries(wb)) {
    workbookSummary[k] = {
      rowCount: v.rowCount,
      colCount: v.colCount,
      modifiedCount: v.modifiedCount,
    };
  }

  return {
    success: true,
    sheet: sheetName,
    cell: coord,
    previousValue: prevValue,
    newValue: value,
    formula: formula || prevCell?.formula,
    isAiModified: true,
    workbookSummary,
  };
}

// ─── Researcher Notes Management ──────────────────────────────────────────────

export interface WorkspaceNote {
  id: string;
  title: string;
  date: string;
  content: string;
  tags: string[];
}

const SEED_NOTES: Record<string, WorkspaceNote[]> = {
  RELIANCE: [
    {
      id: "note-ril-1",
      title: "Jio 5G Monetization & ARPU Trajectory",
      date: "Oct 25, 2025",
      content:
        "Jio tariff hike flowing into blended ARPU. 5G uncapped data plan monetization expected to drive 7-8% ARPU growth over FY26-27E. Retail footprint expansion steady at 14.5% YoY. Refer to @Assumptions!B2.",
      tags: ["#telecom", "#jio", "#arpu", "#valuation"],
    },
    {
      id: "note-ril-2",
      title: "Deleveraging & Capital Allocation Post-IPO",
      date: "Oct 20, 2025",
      content:
        "Post-IPO OFS proceeds expected to significantly de-lever parent balance sheet. Net debt paydown compresses blended WACC towards 10.8%.",
      tags: ["#balance-sheet", "#ipo", "#wacc"],
    },
  ],
  INFY: [
    {
      id: "note-infy-1",
      title: "Q2 Concall Notes",
      date: "Oct 15, 2025",
      content:
        "Management guided for cautious recovery in H2FY26. Attrition stable at 12.9%. Deal wins at $2.4B TCV for the quarter — sequential improvement. Large deal pipeline robust. Margin headwinds from wage hike cycle expected to ease by Q4FY26.",
      tags: ["#concall", "#q2fy26", "#margins"],
    },
    {
      id: "note-infy-2",
      title: "Mgmt Meeting Oct '25",
      date: "Oct 20, 2025",
      content:
        "CFO confident on medium-term margin trajectory. AI-led productivity gains being monetised from FY27E. Cloud migration wave still significant backlog. Refer to @Assumptions!B6 for calibrated margin assumption.",
      tags: ["#mgmt-meet", "#margins", "#ai"],
    },
  ],
};

function notifyWorkspaceUpdated(ticker: string) {
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(
        new CustomEvent("equigen:workspace-updated", { detail: { ticker } })
      );
    } catch (_e) {}
  }
}

export function getDefaultWorkspaceConfig(ticker: string): WorkspaceConfig {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  let starterTemplate: SectorTemplateId = "3_statement_dcf";

  if (typeof window !== "undefined") {
    try {
      const legacy = localStorage.getItem(`equigen_starter_template_${cleanTicker}`);
      if (legacy && legacy in SECTOR_TEMPLATE_DEFINITIONS) {
        starterTemplate = legacy as SectorTemplateId;
      }
    } catch (_e) {}
  }

  if (
    starterTemplate === "3_statement_dcf" &&
    (cleanTicker === "HDFCBANK" || cleanTicker === "ICICIBANK" || cleanTicker === "SBIN")
  ) {
    starterTemplate = "banking_residual_income";
  }

  return {
    sectorTemplate: starterTemplate,
    currencyUnit: "INR_Cr",
    defaultSubTab: "workbook",
    defaultWorkbookMode: "grid",
    visibleTabs: {
      workbook: true,
      changelog: true,
      notes: true,
    },
    defaultSidebarOpen: true,
    researchTags: [...DEFAULT_RESEARCH_TAGS],
  };
}

export function getWorkspaceConfig(ticker: string): WorkspaceConfig {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const defaults = getDefaultWorkspaceConfig(cleanTicker);

  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(`equigen_ws_config_${cleanTicker}`);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<WorkspaceConfig>;
        return {
          ...defaults,
          ...parsed,
          visibleTabs: {
            ...defaults.visibleTabs,
            ...(parsed.visibleTabs || {}),
            workbook: true,
          },
          researchTags:
            Array.isArray(parsed.researchTags) && parsed.researchTags.length > 0
              ? parsed.researchTags
              : defaults.researchTags,
        };
      }
    } catch (_e) {}
  }

  return memoryConfigStore[cleanTicker] || defaults;
}

export function saveWorkspaceConfig(
  ticker: string,
  updates: Partial<WorkspaceConfig>
): WorkspaceConfig {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const current = getWorkspaceConfig(cleanTicker);
  const next: WorkspaceConfig = {
    ...current,
    ...updates,
    visibleTabs: {
      ...current.visibleTabs,
      ...(updates.visibleTabs || {}),
      workbook: true,
    },
    researchTags: updates.researchTags || current.researchTags,
  };

  memoryConfigStore[cleanTicker] = next;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`equigen_ws_config_${cleanTicker}`, JSON.stringify(next));
      localStorage.setItem(`equigen_starter_template_${cleanTicker}`, next.sectorTemplate);
    } catch (_e) {}
    notifyWorkspaceUpdated(cleanTicker);
  }

  return next;
}

export function resetWorkspaceConfig(ticker: string): WorkspaceConfig {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  delete memoryConfigStore[cleanTicker];

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(`equigen_ws_config_${cleanTicker}`);
      localStorage.removeItem(`equigen_starter_template_${cleanTicker}`);
    } catch (_e) {}
  }

  const defaults = getDefaultWorkspaceConfig(cleanTicker);
  notifyWorkspaceUpdated(cleanTicker);
  return defaults;
}

const EMPTY_TREE_CUSTOMIZATION: WorkspaceTreeCustomization = {
  customFiles: [],
  customFolders: [],
  replacedNodes: {},
  deletedNodeIds: [],
  movedNodeMap: {},
  renamedNodes: {},
  customDocContents: {},
};

export function getWorkspaceTreeCustomization(ticker: string): WorkspaceTreeCustomization {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(`equigen_ws_tree_${cleanTicker}`);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<WorkspaceTreeCustomization>;
        return {
          ...EMPTY_TREE_CUSTOMIZATION,
          ...parsed,
          customFiles: Array.isArray(parsed.customFiles) ? parsed.customFiles : [],
          customFolders: Array.isArray(parsed.customFolders) ? parsed.customFolders : [],
          replacedNodes: parsed.replacedNodes || {},
          deletedNodeIds: Array.isArray(parsed.deletedNodeIds) ? parsed.deletedNodeIds : [],
          movedNodeMap: parsed.movedNodeMap || {},
          renamedNodes: parsed.renamedNodes || {},
          customDocContents: parsed.customDocContents || {},
        };
      }
    } catch (_e) {}
  }

  return memoryTreeCustomizationStore[cleanTicker] || { ...EMPTY_TREE_CUSTOMIZATION };
}

export function saveWorkspaceTreeCustomization(
  ticker: string,
  updates: Partial<WorkspaceTreeCustomization>
): WorkspaceTreeCustomization {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const current = getWorkspaceTreeCustomization(cleanTicker);
  const next: WorkspaceTreeCustomization = {
    ...current,
    ...updates,
  };

  memoryTreeCustomizationStore[cleanTicker] = next;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`equigen_ws_tree_${cleanTicker}`, JSON.stringify(next));
    } catch (_e) {}
    notifyWorkspaceUpdated(cleanTicker);
  }

  return next;
}

export function resetWorkspaceTreeCustomization(ticker: string): WorkspaceTreeCustomization {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const fresh: WorkspaceTreeCustomization = {
    customFiles: [],
    customFolders: [],
    replacedNodes: {},
    deletedNodeIds: [],
    movedNodeMap: {},
    renamedNodes: {},
    customDocContents: {},
  };
  delete memoryTreeCustomizationStore[cleanTicker];

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(`equigen_ws_tree_${cleanTicker}`);
    } catch (_e) {}
    notifyWorkspaceUpdated(cleanTicker);
  }

  return fresh;
}

export function getWorkspaceNotes(ticker: string): WorkspaceNote[] {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(`equigen_notes_${cleanTicker}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_e) {}
  }

  if (memoryNotesStore[cleanTicker]) {
    return memoryNotesStore[cleanTicker];
  }

  const initial = SEED_NOTES[cleanTicker] || [
    {
      id: `note-${cleanTicker.toLowerCase()}-init`,
      title: `${cleanTicker} Initial Research Thesis`,
      date: "Oct 2025",
      content: `Core research thesis for ${cleanTicker}. Multi-quarter return on equity compounding and balance sheet resilience.`,
      tags: ["#thesis", "#fundamentals"],
    },
  ];
  memoryNotesStore[cleanTicker] = initial;
  return initial;
}

export function createWorkspaceNote(
  ticker: string,
  title: string,
  content: string,
  tags?: string[]
): WorkspaceNote {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const current = getWorkspaceNotes(cleanTicker);
  const now = new Date();
  const formattedDate = now.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const extractedTags = tags && tags.length > 0 ? tags : (content.match(/#[a-zA-Z0-9_-]+/g) || ["#thesis"]);

  const newNote: WorkspaceNote = {
    id: `note_${Date.now()}`,
    title: title.trim() || `${cleanTicker} Research Note`,
    date: formattedDate,
    content: content.trim(),
    tags: Array.from(new Set(extractedTags)),
  };

  const updated = [newNote, ...current];
  memoryNotesStore[cleanTicker] = updated;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`equigen_notes_${cleanTicker}`, JSON.stringify(updated));
    } catch (_e) {}
    notifyWorkspaceUpdated(cleanTicker);
  }

  return newNote;
}

export function updateWorkspaceNote(
  ticker: string,
  noteId: string,
  patch: { title?: string; content?: string; tags?: string[] }
): WorkspaceNote | null {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const current = getWorkspaceNotes(cleanTicker);
  let updatedNote: WorkspaceNote | null = null;

  const updated = current.map((n) => {
    if (n.id !== noteId) return n;
    const nextContent = patch.content !== undefined ? patch.content.trim() : n.content;
    const nextTags =
      patch.tags !== undefined
        ? patch.tags
        : patch.content !== undefined
        ? Array.from(new Set(nextContent.match(/#[a-zA-Z0-9_-]+/g) || n.tags))
        : n.tags;

    updatedNote = {
      ...n,
      title: patch.title !== undefined ? patch.title.trim() || n.title : n.title,
      content: nextContent,
      tags: nextTags,
    };
    return updatedNote;
  });

  if (!updatedNote) return null;

  memoryNotesStore[cleanTicker] = updated;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`equigen_notes_${cleanTicker}`, JSON.stringify(updated));
    } catch (_e) {}
    notifyWorkspaceUpdated(cleanTicker);
  }

  return updatedNote;
}

export function deleteWorkspaceNote(ticker: string, noteId: string): boolean {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const current = getWorkspaceNotes(cleanTicker);
  const updated = current.filter((n) => n.id !== noteId);
  const deleted = updated.length < current.length;
  memoryNotesStore[cleanTicker] = updated;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`equigen_notes_${cleanTicker}`, JSON.stringify(updated));
    } catch (_e) {}
    if (deleted) notifyWorkspaceUpdated(cleanTicker);
  }

  return deleted;
}

// ─── Workspace File Hierarchy ─────────────────────────────────────────────────

export interface WorkspaceFileNode {
  id: string;
  name: string;
  kind: "folder" | "workbook" | "sheet" | "filing" | "doc" | "note";
  version?: string;
  versionStatus?: "baseline" | "committed" | "active" | "pending_review" | "accepted" | "rejected";
  children?: WorkspaceFileNode[];
  modified?: boolean;
  added?: boolean;
  deleted?: boolean;
  updatedAt?: string;
  isTemplate?: boolean;
  isCustom?: boolean;
}

export const ROOT_FOLDER_TARGET = "__ROOT__";

function containsNodeInSubtree(node: WorkspaceFileNode, targetId: string): boolean {
  if (node.id === targetId) return true;
  if (!node.children) return false;
  return node.children.some((child) => containsNodeInSubtree(child, targetId));
}

/**
 * Returns true if moving `sourceNodeId` into `targetFolderId` would place a folder
 * inside itself or one of its own descendants.
 */
export function wouldCreateFolderCycle(
  tree: WorkspaceFileNode[],
  sourceNodeId: string,
  targetFolderId: string
): boolean {
  if (!sourceNodeId || !targetFolderId || targetFolderId === ROOT_FOLDER_TARGET) {
    return false;
  }
  if (sourceNodeId === targetFolderId) return true;
  const findNode = (nodes: WorkspaceFileNode[]): WorkspaceFileNode | null => {
    for (const n of nodes) {
      if (n.id === sourceNodeId) return n;
      if (n.children) {
        const found = findNode(n.children);
        if (found) return found;
      }
    }
    return null;
  };
  const sourceNode = findNode(tree);
  if (!sourceNode) return false;
  return containsNodeInSubtree(sourceNode, targetFolderId);
}

/**
 * Moves a file or folder into another folder (or top-level root via ROOT_FOLDER_TARGET),
 * preventing folder cycles and sheet detachment.
 */
export function moveWorkspaceNode(
  ticker: string,
  sourceNodeId: string,
  targetFolderId: string
): WorkspaceTreeCustomization {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const current = getWorkspaceTreeCustomization(cleanTicker);
  const tree = getWorkspaceFileTree(cleanTicker);
  if (wouldCreateFolderCycle(tree, sourceNodeId, targetFolderId)) {
    return current;
  }
  return saveWorkspaceTreeCustomization(cleanTicker, {
    movedNodeMap: { ...current.movedNodeMap, [sourceNodeId]: targetFolderId },
  });
}

export function getWorkspaceFileTree(ticker: string): WorkspaceFileNode[] {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const versions = getWorkspaceVersions(cleanTicker);
  const notes = getWorkspaceNotes(cleanTicker);
  const config = getWorkspaceConfig(cleanTicker);
  const custom = getWorkspaceTreeCustomization(cleanTicker);

  const tmpl =
    SECTOR_TEMPLATE_DEFINITIONS[config.sectorTemplate] ||
    SECTOR_TEMPLATE_DEFINITIONS["3_statement_dcf"];

  const v1Sheets: WorkspaceFileNode[] = tmpl.sheets.map((sName, idx) => ({
    id: `${cleanTicker}-v1-s${idx}`,
    name: sName,
    kind: "sheet",
  }));

  const modelChildren: WorkspaceFileNode[] = [
    {
      id: `${cleanTicker}-v1`,
      name: `${cleanTicker}_${tmpl.fileSuffix}`,
      kind: "workbook",
      version: "v1",
      versionStatus: "baseline",
      isTemplate: config.sectorTemplate !== "custom_upload",
      children: v1Sheets,
    },
  ];

  versions
    .filter((v) => v.versionNumber > 1)
    .forEach((ver) => {
      const vTag = ver.versionTag.toLowerCase();
      modelChildren.push({
        id: `${cleanTicker}-${vTag}`,
        name: ver.fileName || `${cleanTicker}_Model_${vTag}.xlsx`,
        kind: "workbook",
        version: vTag,
        versionStatus: ver.status,
        modified: true,
        children: [
          { id: `${cleanTicker}-${vTag}-pl`, name: tmpl.sheets[0] || "P&L", kind: "sheet", modified: true },
          { id: `${cleanTicker}-${vTag}-bs`, name: tmpl.sheets[1] || "Balance Sheet", kind: "sheet" },
          { id: `${cleanTicker}-${vTag}-cf`, name: tmpl.sheets[2] || "Cash Flow", kind: "sheet", modified: true },
          { id: `${cleanTicker}-${vTag}-ass`, name: tmpl.sheets[3] || "Assumptions", kind: "sheet", modified: true },
        ],
      });
    });

  const baseTree: WorkspaceFileNode[] = [
    {
      id: `${cleanTicker}-models`,
      name: "Models",
      kind: "folder",
      children: modelChildren,
    },
    {
      id: `${cleanTicker}-filings`,
      name: "Filings",
      kind: "folder",
      children: [
        { id: `${cleanTicker}-f1`, name: "Q2FY26_Results.pdf", kind: "filing", updatedAt: "2025-10-15" },
        { id: `${cleanTicker}-f2`, name: "Annual_Report_FY25.pdf", kind: "filing", updatedAt: "2025-06-01" },
      ],
    },
    {
      id: `${cleanTicker}-docs`,
      name: "Research Docs",
      kind: "folder",
      children: [
        { id: `${cleanTicker}-d1`, name: `${cleanTicker}_Thesis_Draft.docx`, kind: "doc" },
        { id: `${cleanTicker}-d2`, name: "Evidence_Pack.pdf", kind: "filing" },
      ],
    },
    {
      id: `${cleanTicker}-notes`,
      name: "Notes",
      kind: "folder",
      children: notes.map((n) => ({
        id: n.id,
        name: n.title,
        kind: "note" as const,
        updatedAt: n.date,
      })),
    },
  ];

  const deletedSet = new Set(custom.deletedNodeIds);

  const mapNode = (node: WorkspaceFileNode): WorkspaceFileNode | null => {
    if (deletedSet.has(node.id)) return null;
    let current: WorkspaceFileNode = { ...node };
    if (custom.replacedNodes[node.id]) {
      current = {
        ...current,
        ...custom.replacedNodes[node.id],
      };
    }
    if (custom.renamedNodes[node.id]) {
      current.name = custom.renamedNodes[node.id];
    }
    if (current.children) {
      current.children = current.children
        .map(mapNode)
        .filter((n): n is WorkspaceFileNode => n !== null);
    }
    return current;
  };

  const mappedBase = baseTree
    .map(mapNode)
    .filter((n): n is WorkspaceFileNode => n !== null);

  const allNodesMap: Record<string, WorkspaceFileNode> = {};
  const cloneWithoutMovedChildren = (nodes: WorkspaceFileNode[]): WorkspaceFileNode[] => {
    const kept: WorkspaceFileNode[] = [];
    for (const n of nodes) {
      const cloned: WorkspaceFileNode = {
        ...n,
        ...(n.children ? { children: cloneWithoutMovedChildren(n.children) } : {}),
      };
      if (n.kind !== "sheet") {
        allNodesMap[n.id] = cloned;
      }
      if (!custom.movedNodeMap[n.id]) {
        kept.push(cloned);
      }
    }
    return kept;
  };
  // Attach parsed sheet children for custom uploaded Excel workbooks when available
  let uploadedSheetNames: string[] = [];
  if (typeof window !== "undefined") {
    try {
      const metaRaw = localStorage.getItem(`equigen_uploaded_excel_meta_${cleanTicker}`);
      if (metaRaw) {
        const meta = JSON.parse(metaRaw) as { sheetNames?: unknown };
        if (Array.isArray(meta.sheetNames)) {
          uploadedSheetNames = meta.sheetNames.filter((s): s is string => typeof s === "string");
        }
      }
    } catch (_e) {}
  }

  const withCustomWorkbookChildren = (file: WorkspaceFileNode): WorkspaceFileNode => {
    const resolvedName = custom.renamedNodes[file.id] || file.name;
    const isExcelFile =
      file.kind === "workbook" || /\.(xlsx|xls)$/i.test(resolvedName);
    if (
      isExcelFile &&
      (!file.children || file.children.length === 0) &&
      uploadedSheetNames.length > 0
    ) {
      return {
        ...file,
        name: resolvedName,
        children: uploadedSheetNames.map((sName) => ({
          id: `${file.id}-sheet-${sName}`,
          name: sName,
          kind: "sheet" as const,
        })),
      };
    }
    return {
      ...file,
      name: resolvedName,
    };
  };

  const mappedCustomFiles = custom.customFiles
    .filter((f) => !deletedSet.has(f.id))
    .map(withCustomWorkbookChildren);

  const visibleCustomFolders: WorkspaceFileNode[] = custom.customFolders
    .filter((f) => !deletedSet.has(f.id))
    .map((cf) => ({
      ...cf,
      name: custom.renamedNodes[cf.id] || cf.name,
      children: [...(cf.children || [])],
    }));

  // Register all canonical nodes in allNodesMap before stripping moved items from their default parents
  const rootBaseFolders = cloneWithoutMovedChildren(mappedBase);
  const rootCustomFolders = cloneWithoutMovedChildren(visibleCustomFolders);
  const unmovedCustomFiles = cloneWithoutMovedChildren(mappedCustomFiles);

  const allRootFolders: WorkspaceFileNode[] = [...rootBaseFolders, ...rootCustomFolders];
  const rootExtraNodes: WorkspaceFileNode[] = [];

  unmovedCustomFiles.forEach((cf) => {
    let dest: WorkspaceFileNode | undefined = allRootFolders.find((folder) => {
      if (folder.id.endsWith("-filings") && cf.kind === "filing") return true;
      if (folder.id.endsWith("-docs") && cf.kind === "doc") return true;
      if (folder.id.endsWith("-models") && cf.kind === "workbook") return true;
      return false;
    });
    if (!dest) dest = allNodesMap[`${cleanTicker}-filings`] || allRootFolders[0];
    if (dest) {
      dest.children = dest.children || [];
      dest.children.push(cf);
    } else {
      rootExtraNodes.push(cf);
    }
  });

  Object.entries(custom.movedNodeMap).forEach(([nodeId, targetFolderId]) => {
    const nodeToMove = allNodesMap[nodeId];
    if (!nodeToMove || deletedSet.has(nodeId)) return;

    if (targetFolderId === ROOT_FOLDER_TARGET) {
      if (nodeToMove.kind === "folder") {
        if (!allRootFolders.some((f) => f.id === nodeId)) {
          allRootFolders.push(nodeToMove);
        }
      } else if (!rootExtraNodes.some((n) => n.id === nodeId)) {
        rootExtraNodes.push(nodeToMove);
      }
      return;
    }

    const targetFolder = allNodesMap[targetFolderId];
    if (
      targetFolder &&
      targetFolder.kind === "folder" &&
      !containsNodeInSubtree(nodeToMove, targetFolderId)
    ) {
      targetFolder.children = targetFolder.children || [];
      if (!targetFolder.children.some((c) => c.id === nodeId)) {
        targetFolder.children.push(nodeToMove);
      }
    }
  });

  return [...allRootFolders, ...rootExtraNodes];
}

// ─── Grounded Evidence Pack Provider ──────────────────────────────────────────

export function getWorkspaceEvidencePack(
  ticker: string,
  versionTag?: string,
  cellId?: string
): {
  ticker: string;
  versionTag?: string;
  cellId?: string;
  statutoryDocument?: string;
  exchangeFilingRef?: string;
  verifiedPage?: number;
  verbatimExcerpt?: string;
  variance?: string;
  evidencePackMarkdown: string;
} {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const events = getWorkspaceChangelog(cleanTicker);
  const targetTag = versionTag ? versionTag.toLowerCase() : events[0]?.versionTag.toLowerCase() || "v2.0";

  const event =
    events.find(
      (e) =>
        e.versionTag.toLowerCase() === targetTag ||
        e.versionTag.toLowerCase() === `${targetTag}.0` ||
        e.versionTag.toLowerCase().replace(".0", "") === targetTag
    ) || events[0];

  let statutoryDocument = "Reliance Industries Limited Q2 FY26 Earnings Transcript";
  let exchangeFilingRef = "BSE-500325-Q2FY26-A";
  let verifiedPage = 8;
  let verbatimExcerpt = '"Jio ARPU increased to ₹195.1 per subscriber per month supported by improved tariff mix."';
  let variance = "+7.4%";

  if (cellId) {
    const cleanCell = cellId.toUpperCase().replace("ASSUMPTIONS!", "");
    if (cleanCell === "B2" || cleanCell === "C2") {
      statutoryDocument = "Reliance Industries Limited Q2 FY26 Earnings Transcript";
      exchangeFilingRef = "BSE-500325-Q2FY26-A";
      verifiedPage = 8;
      verbatimExcerpt = '"Jio ARPU increased to ₹195.1 per subscriber per month supported by improved tariff mix."';
      variance = "+7.4%";
    } else if (cleanCell === "B3" || cleanCell === "C3") {
      statutoryDocument = "Reliance Industries Limited Q2 FY26 Operating Schedule";
      exchangeFilingRef = "BSE-500325-Q2FY26-A";
      verifiedPage = 5;
      verbatimExcerpt = '"Added 16.5 million net active subscribers during the quarter."';
      variance = "+16.5 Mn";
    } else if (cleanCell === "B4" || cleanCell === "C4") {
      statutoryDocument = "Reliance Industries Limited Q2 FY26 Earnings Transcript";
      exchangeFilingRef = "BSE-500325-Q2FY26-A";
      verifiedPage = 8;
      verbatimExcerpt = '"Added 450 stores during the quarter, taking total footprint to 71.5 million sq. ft."';
      variance = "+250 bps";
    } else {
      const matchChange = event?.changes.find((c) => c.cellId.toUpperCase().includes(cleanCell));
      if (matchChange) {
        statutoryDocument = matchChange.citation || `${cleanTicker} Statutory Regulatory Filing`;
        verbatimExcerpt = matchChange.reason;
        variance = matchChange.delta;
      }
    }
  }

  const evidenceMarkdown =
    event?.evidencePackMarkdown ||
    `# INSTITUTIONAL EVIDENCE PACK: ${cleanTicker}\n\n**Exchange Ref:** ${exchangeFilingRef}\n**Excerpt:** ${verbatimExcerpt}\n**Attestation:** Vikram Malhotra (SEBI RA)`;

  return {
    ticker: cleanTicker,
    versionTag: targetTag,
    cellId,
    statutoryDocument,
    exchangeFilingRef,
    verifiedPage,
    verbatimExcerpt,
    variance,
    evidencePackMarkdown: evidenceMarkdown,
  };
}

// ─── 5W Change Log & Audit Formatting Utilities ────────────────────────────────

export interface AuditTrailMatch {
  versionTag: string;
  date: string;
  actor: { name: string; role: string; sebiRegNo?: string };
  trigger: { source: string; filingRef?: string };
  recordHash: string;
  previousHash: string;
  isVerifiedChain: boolean;
  cellChange?: ModelChangeDetail;
  valuationImpact?: { priorTP: string; newTP: string; deltaPct: string };
  fiveW: {
    who: string;
    what: string;
    why: string;
    when: string;
    where: string;
  };
}

/**
 * Searches and filters the SEBI RA 5W change log audit trail by ticker, cell coordinate,
 * metric name, version tag, or actor to pinpoint exactly who changed what, why, when, and where.
 */
export function queryWorkspaceAuditTrail(
  ticker: string,
  query?: { metricOrCell?: string; versionTag?: string; actor?: string }
): AuditTrailMatch[] {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const list = getWorkspaceChangelog(cleanTicker);
  const matches: AuditTrailMatch[] = [];

  const filterMetric = query?.metricOrCell?.toLowerCase().trim();
  const filterVersion = query?.versionTag?.toLowerCase().trim();
  const filterActor = query?.actor?.toLowerCase().trim();

  for (const event of list) {
    if (filterVersion && !event.versionTag.toLowerCase().includes(filterVersion)) {
      continue;
    }
    if (
      filterActor &&
      !event.actor.name.toLowerCase().includes(filterActor) &&
      !event.actor.role.toLowerCase().includes(filterActor) &&
      !(event.actor.sebiRegNo || "").toLowerCase().includes(filterActor)
    ) {
      continue;
    }

    if (event.changes && event.changes.length > 0) {
      for (const c of event.changes) {
        if (
          filterMetric &&
          !c.metric.toLowerCase().includes(filterMetric) &&
          !c.cellId.toLowerCase().includes(filterMetric) &&
          !c.sheet.toLowerCase().includes(filterMetric)
        ) {
          continue;
        }

        const cellRef = c.cellId.includes("!") ? c.cellId : `${c.sheet}!${c.cellId}`;
        matches.push({
          versionTag: event.versionTag,
          date: event.date,
          actor: event.actor,
          trigger: { source: event.trigger.source, filingRef: event.trigger.filingRef },
          recordHash: event.recordHash,
          previousHash: event.previousHash,
          isVerifiedChain: event.isVerifiedChain,
          cellChange: c,
          valuationImpact: event.valuationImpact,
          fiveW: {
            who: `${event.actor.name} (${event.actor.role}${event.actor.sebiRegNo ? `, SEBI Reg: ${event.actor.sebiRegNo}` : ""})`,
            what: `${c.metric}: ${c.oldValue} -> ${c.newValue} (${c.delta})`,
            why: `${event.title}. Trigger: ${event.trigger.source}${event.trigger.filingRef ? ` [${event.trigger.filingRef}]` : ""}. Rationale: ${c.reason}${c.citation ? ` (Citation: ${c.citation})` : ""}`,
            when: event.date,
            where: cellRef,
          },
        });
      }
    } else if (!filterMetric) {
      matches.push({
        versionTag: event.versionTag,
        date: event.date,
        actor: event.actor,
        trigger: { source: event.trigger.source, filingRef: event.trigger.filingRef },
        recordHash: event.recordHash,
        previousHash: event.previousHash,
        isVerifiedChain: event.isVerifiedChain,
        valuationImpact: event.valuationImpact,
        fiveW: {
          who: `${event.actor.name} (${event.actor.role}${event.actor.sebiRegNo ? `, SEBI Reg: ${event.actor.sebiRegNo}` : ""})`,
          what: `Model Version Event: ${event.title}`,
          why: `Trigger: ${event.trigger.source}${event.trigger.filingRef ? ` [${event.trigger.filingRef}]` : ""}`,
          when: event.date,
          where: "Multi-Statement Model",
        },
      });
    }
  }

  return matches;
}

/**
 * Renders the immutable SEBI RA Change Log and 5W Audit Trail into structured Markdown.
 */
export function formatWorkspaceChangelogMarkdown(ticker: string, events?: ChangeEventItem[]): string {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const list = events || getWorkspaceChangelog(cleanTicker);
  if (!list || list.length === 0) {
    return `### 10. Immutable SEBI RA Audit Ledger & 5W Model Change Log\nNo audit events recorded for ${cleanTicker}.`;
  }

  const allVerified = list.every((e) => e.isVerifiedChain);
  const sections: string[] = [
    `### 10. Immutable SEBI RA Audit Ledger & 5W Model Change Log (Cryptographically Verified SHA-256 Chain)`,
    `- **Coverage Ticker**: ${cleanTicker}`,
    `- **Total Version Events**: ${list.length}`,
    `- **Cryptographic Integrity**: ${allVerified ? "100% Verified Valid (Zero Tampering Detected)" : "Verification Pending"}`,
    `- **Regulatory Standard**: SEBI (Research Analysts) Regulations, 2014 & Rule 19/20 Compliance`,
    "",
    "#### Verified 5W Audit Summary Table",
    "| Version | Date & Time (When) | Attesting Actor (Who) | SEBI Reg No | Metric & Recalibration (What) | Cell Address (Where) | Statutory Rationale & Trigger (Why) | Cryptographic Hash (SHA-256) |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];

  for (const event of list) {
    const actorStr = `${event.actor.name} (${event.actor.role})`;
    const sebiReg = event.actor.sebiRegNo || "INH000084321";
    const shortHash = event.recordHash ? `${event.recordHash.slice(0, 8)}...${event.recordHash.slice(-6)}` : "GENESIS";

    if (event.changes && event.changes.length > 0) {
      for (const change of event.changes) {
        const what = `${change.metric}: ${change.oldValue} → ${change.newValue} (${change.delta})`;
        const where = change.cellId.includes("!") ? change.cellId : `${change.sheet}!${change.cellId}`;
        const why = `${event.title} (${event.trigger.source}). ${change.reason}`;
        sections.push(
          `| ${event.versionTag} | ${event.date} | ${actorStr} | ${sebiReg} | ${what} | ${where} | ${why.replace(/\|/g, "-")} | \`${shortHash}\` |`
        );
      }
    } else {
      sections.push(
        `| ${event.versionTag} | ${event.date} | ${actorStr} | ${sebiReg} | Model Acceptance / Review | All Sheets | ${event.title.replace(/\|/g, "-")} | \`${shortHash}\` |`
      );
    }
  }

  sections.push("");
  sections.push("#### Detailed 5W Event Records");

  for (const event of list) {
    sections.push(`##### Version ${event.versionTag}: ${event.title}`);
    sections.push(`- **WHO (Attesting Analyst / Reviewer)**: ${event.actor.name}, ${event.actor.role} (SEBI Reg: ${event.actor.sebiRegNo || "INH000084321"})`);
    sections.push(`- **WHEN (Filing & Recalibration Timestamp)**: ${event.date}`);
    sections.push(`- **WHY (Corporate Trigger & Statutory Filing)**: ${event.trigger.source}${event.trigger.filingRef ? ` [Filing Ref: ${event.trigger.filingRef}]` : ""}`);
    if (event.valuationImpact) {
      sections.push(`- **VALUATION IMPACT**: Prior TP: ${event.valuationImpact.priorTP} → New TP: ${event.valuationImpact.newTP} (${event.valuationImpact.deltaPct})`);
    }
    sections.push(`- **PROVENANCE (Cryptographic Hash Seal)**: \`${event.recordHash}\` (Parent Hash: \`${event.previousHash}\`) — Status: **${event.isVerifiedChain ? "VERIFIED VALID" : "UNVERIFIED"}**`);

    if (event.changes && event.changes.length > 0) {
      sections.push(`- **WHAT & WHERE (Cell-by-Cell Grounded Changes)**:`);
      for (const c of event.changes) {
        sections.push(`  * **${c.metric}** at \`${c.sheet}!${c.cellId}\`: Changed from **${c.oldValue}** to **${c.newValue}** (${c.delta})`);
        sections.push(`    - *Economic Rationale*: ${c.reason}`);
        if (c.citation) {
          sections.push(`    - *Statutory Citation*: ${c.citation}`);
        }
      }
    }
    sections.push("");
  }

  return sections.join("\n");
}


/**
 * Renders active multi-statement financial model workspace state into structured Markdown.
 */
export function formatWorkspaceModelSummaryMarkdown(ticker: string): string {
  const cleanTicker = (ticker || "RELIANCE").toUpperCase();
  const versions = getWorkspaceVersions(cleanTicker);
  const workbook = getWorkspaceWorkbook(cleanTicker);

  const sections: string[] = [
    `### 11. Active Multi-Statement Workspace Financial Model State`,
    `- **Company Ticker**: ${cleanTicker}`,
    `- **Active Baseline Version**: ${versions.find((v) => v.status === "committed" || v.status === "active")?.versionTag || "v2"}`,
    `- **Model Versions in Workspace**:`,
  ];

  for (const v of versions) {
    sections.push(
      `  * **${v.versionTag.toUpperCase()}** (${v.status.toUpperCase()}): "${v.title}" — Author: ${v.author}${v.targetPrice ? ` | TP: ₹${v.targetPrice}` : ""}${v.wacc ? ` | WACC: ${v.wacc}%` : ""}`
    );
  }

  sections.push("");
  sections.push(`- **Interactive Workbook Sheets**:`);
  for (const [sheetName, sheet] of Object.entries(workbook)) {
    sections.push(`  * **${sheetName}**: ${sheet.rowCount} rows x ${sheet.colCount} cols (${sheet.modifiedCount} modified cells)`);
  }

  // Key Assumptions Snapshot
  const assumptionsSheet = workbook["Assumptions"];
  if (assumptionsSheet?.data) {
    sections.push("");
    sections.push(`- **Key Active Operational Drivers (Assumptions Sheet)**:`);
    for (let r = 2; r <= 8; r++) {
      const metricCell = assumptionsSheet.data[`A${r}`];
      const valCell = assumptionsSheet.data[`B${r}`];
      if (metricCell && valCell) {
        sections.push(`  * **${metricCell.value}**: ${valCell.value}${valCell.isAiModified ? " (Recalibrated)" : ""}`);
      }
    }
  }

  return sections.join("\n");
}

function formatWorkbookSheetsDetailedMarkdown(
  workbook: ExcelWorkbookModel,
  maxCharsPerWorkbook = 13500
): string {
  const sheetEntries = Object.entries(workbook || {});
  if (sheetEntries.length === 0) return "No sheets found in workbook.";

  const lines: string[] = [
    `- **Sheet Tabs (${sheetEntries.length}, in order)**: ${sheetEntries.map(([name]) => `\`${name}\``).join(" → ")}`,
  ];

  // Guarantee every single sheet gets a dedicated share of the budget so early sheets
  // (e.g. Read Me, Assumptions) never starve later sheets (Income Statement, Balance Sheet, Cash Flow, DCF Valuation).
  const perSheetBudget = Math.max(850, Math.floor((maxCharsPerWorkbook - 150) / sheetEntries.length));

  for (const [sheetName, sheet] of sheetEntries) {
    if (!sheet || typeof sheet !== "object" || !sheet.data) continue;
    const cols = Array.isArray(sheet.columns) && sheet.columns.length > 0 ? sheet.columns : ["A", "B", "C", "D", "E"];

    let formulaCount = 0;
    const crossSheetRefs = new Set<string>();
    const formulaSamples: string[] = [];
    const rowMap = new Map<number, string[]>();

    for (const [coord, cell] of Object.entries(sheet.data)) {
      if (!cell) continue;
      const match = coord.match(/^([A-Z]+)(\d+)$/i);
      if (!match) continue;
      const rowNum = parseInt(match[2], 10);
      const valStr = cell.value !== undefined && cell.value !== null ? String(cell.value).trim() : "";
      const formStr = cell.formula ? String(cell.formula).trim() : "";
      if (!valStr && !formStr) continue;

      if (formStr) {
        formulaCount++;
        const refMatches = formStr.match(/(?:'([^']+)'|([A-Za-z0-9_&.\- ]+))!/g);
        if (refMatches) {
          for (const rm of refMatches) {
            crossSheetRefs.add(rm.replace(/!$/, "").replace(/^'|'$/g, "").trim());
          }
        }
        if (formulaSamples.length < 5) {
          formulaSamples.push(`${coord}:${formStr}`);
        }
      }

      const cellSummary = formStr ? `${coord}=${valStr || "0"}(${formStr})` : `${coord}:${valStr}`;
      if (!rowMap.has(rowNum)) rowMap.set(rowNum, []);
      rowMap.get(rowNum)!.push(cellSummary);
    }

    const sortedRowNums = Array.from(rowMap.keys()).sort((a, b) => a - b);
    const refsStr =
      crossSheetRefs.size > 0
        ? ` | Cross-sheet refs: ${Array.from(crossSheetRefs).join(", ")}`
        : "";
    const sheetHeader = `\n#### Sheet: "${sheetName}" (${sortedRowNums.length} populated rows × ${cols.length} cols [${cols.join(",")}] | Formulas: ${formulaCount}${refsStr})`;
    lines.push(sheetHeader);

    let sheetUsed = sheetHeader.length;
    if (formulaSamples.length > 0) {
      const sampleLine = `  - Sample Formulas: ${formulaSamples.join(" ; ")}`;
      lines.push(sampleLine);
      sheetUsed += sampleLine.length;
    }

    if (sortedRowNums.length === 0) {
      lines.push("  (Empty sheet — no populated cells)");
      continue;
    }

    let rowsAdded = 0;
    for (const rNum of sortedRowNums) {
      const rawCells = rowMap.get(rNum)!;
      // Deduplicate consecutive identical merged-cell values on the same row (e.g. A1 and B1 merged title)
      const dedupedCells: string[] = [];
      let prevValOnly: string | null = null;
      for (const entry of rawCells) {
        const colonIdx = entry.indexOf(":");
        const eqIdx = entry.indexOf("=");
        const sepIdx = colonIdx !== -1 && (eqIdx === -1 || colonIdx < eqIdx) ? colonIdx : eqIdx;
        const valOnly = sepIdx !== -1 ? entry.slice(sepIdx + 1) : entry;
        if (prevValOnly !== null && valOnly === prevValOnly && !entry.includes("(")) {
          continue;
        }
        dedupedCells.push(entry);
        prevValOnly = valOnly;
      }

      const rowLine = `  - R${rNum}: ${dedupedCells.slice(0, 24).join(" | ")}${dedupedCells.length > 24 ? ` (+${dedupedCells.length - 24} cols)` : ""}`;
      if (sheetUsed + rowLine.length > perSheetBudget && rowsAdded >= 4) {
        lines.push(`  ... (${sortedRowNums.length - rowsAdded} more rows in "${sheetName}")`);
        break;
      }
      lines.push(rowLine);
      sheetUsed += rowLine.length;
      rowsAdded++;
    }
  }

  return lines.join("\n");
}

/**
 * Builds a complete live markdown snapshot of the user's browser Workspace
 * (including uploaded Excel workbooks, sheet structure, formulas, file tree,
 * custom folders/docs, notes, workspace settings, and 5W Change Log) so Agent
 * Chat and Workspace Copilot have full live visibility into uploaded models.
 */
export function buildLiveWorkspaceContextMarkdown(
  primaryTicker?: string,
  maxChars = 18000,
  activeVersionTag?: string
): string {
  const discoveredTickers = new Set<string>();
  const cleanPrimary = primaryTicker?.trim().toUpperCase();
  if (cleanPrimary) {
    discoveredTickers.add(cleanPrimary);
  }

  if (typeof localStorage !== "undefined" && typeof localStorage.length === "number" && typeof localStorage.key === "function") {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (key.startsWith("equigen_uploaded_excel_meta_")) {
          discoveredTickers.add(key.replace("equigen_uploaded_excel_meta_", "").toUpperCase());
        } else if (key.startsWith("equigen_starter_template_") && localStorage.getItem(key) === "custom_upload") {
          discoveredTickers.add(key.replace("equigen_starter_template_", "").toUpperCase());
        } else if (key.startsWith("equigen_excel_grid_") && !cleanPrimary) {
          discoveredTickers.add(key.replace("equigen_excel_grid_", "").toUpperCase());
        }
      }
    } catch (_e) {}
  }

  if (discoveredTickers.size === 0) {
    return "";
  }

  const parts: string[] = [];

  for (const t of discoveredTickers) {
    const config = getWorkspaceConfig(t);
    const tmpl =
      SECTOR_TEMPLATE_DEFINITIONS[config.sectorTemplate] ||
      SECTOR_TEMPLATE_DEFINITIONS["3_statement_dcf"];
    const tree = getWorkspaceFileTree(t);
    const customTree = getWorkspaceTreeCustomization(t);
    const notes = getWorkspaceNotes(t);

    let uploadedMeta: { fileName?: string; uploadedAt?: string; sheetNames?: string[] } | null = null;
    if (typeof localStorage !== "undefined") {
      try {
        const rawMeta = localStorage.getItem(`equigen_uploaded_excel_meta_${t}`);
        if (rawMeta) uploadedMeta = JSON.parse(rawMeta);
      } catch (_e) {}
    }

    const sectionLines: string[] = [
      `## LIVE WORKSPACE SNAPSHOT: ${t}`,
      `- **Sector Template**: ${tmpl.label} (\`${config.sectorTemplate}\`) | **Reporting Unit**: \`${config.currencyUnit}\``,
    ];

    if (uploadedMeta?.fileName) {
      sectionLines.push(
        `- **Uploaded Custom Excel Workbook**: \`${uploadedMeta.fileName}\` (Uploaded: ${uploadedMeta.uploadedAt || "recently"} | Worksheets: ${(uploadedMeta.sheetNames || []).join(", ")})`
      );
    }

    // File Tree Hierarchy
    sectionLines.push(`- **Workspace File Tree**:`);
    for (const folder of tree) {
      const childSummary = (folder.children || [])
        .map((c) => {
          const subSheets = c.children?.length ? ` [${c.children.map((s) => s.name).join(", ")}]` : "";
          return `${c.name}${subSheets}`;
        })
        .join("; ");
      sectionLines.push(`  * **${folder.name}/**: ${childSummary || "(empty)"}`);
    }

    // Active Workbook Grid Contents (including uploaded Excel files!)
    const workbook = getWorkspaceWorkbook(
      t,
      !cleanPrimary || t === cleanPrimary ? activeVersionTag : undefined
    );
    sectionLines.push("");
    sectionLines.push(`### Active Workbook Layout, Formulas & Cell Contents (${t})`);
    sectionLines.push(
      formatWorkbookSheetsDetailedMarkdown(workbook, discoveredTickers.size > 1 ? 6500 : 13500)
    );

    // Notes
    if (notes.length > 0) {
      sectionLines.push("");
      sectionLines.push(`### Workspace Notes (${notes.length})`);
      for (const n of notes.slice(0, 6)) {
        sectionLines.push(`- **${n.title}** (${n.date}) [${n.tags.join(" ")}]: ${n.content.slice(0, 300)}`);
      }
    }

    // Custom Uploaded Text/MD/CSV Documents
    const docEntries = Object.entries(customTree.customDocContents || {});
    if (docEntries.length > 0) {
      sectionLines.push("");
      sectionLines.push(`### Uploaded Research Documents Content`);
      for (const [docId, docText] of docEntries.slice(0, 3)) {
        const matchedFile = customTree.customFiles.find((f) => f.id === docId);
        sectionLines.push(`- **${matchedFile?.name || docId}**:\n\`\`\`\n${docText.slice(0, 1000)}\n\`\`\``);
      }
    }

    // Include 5W Changelog summary for primary ticker (keep compact if uploaded workbook took primary budget)
    if (!cleanPrimary || t === cleanPrimary) {
      const changelogMd = formatWorkspaceChangelogMarkdown(t);
      if (changelogMd) {
        sectionLines.push("");
        sectionLines.push(changelogMd.slice(0, 3000));
      }
    }

    parts.push(sectionLines.join("\n"));
  }

  const combined = parts.join("\n\n---\n\n");
  return combined.length > maxChars
    ? `${combined.slice(0, maxChars)}\n... [Workspace snapshot truncated at ${maxChars} chars]`
    : combined;
}



