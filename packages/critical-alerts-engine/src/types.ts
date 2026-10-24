/**
 * Core Domain Types for Critical Alerts Engine & Disclosures Feed.
 * Completely decoupled from any web UI or specific database framework.
 */

export type CriticalCategory =
  | "leadership_change"   // CEO, MD, CFO, Key Executive appointment / resignation
  | "auditor_resignation"  // Statutory auditor resignation, adverse opinion, disclaimer
  | "rating_downgrade"     // Credit rating downgrade or negative rating watch
  | "ma_delisting"         // M&A, scheme of arrangement, open offer, delisting
  | "regulatory_action"    // SEBI / RBI / IRDAI show-cause notice, penalty, inspection order
  | "fraud_default"        // Loan default, forensic audit order, NCLT insolvency admission
  | "promoter_stake"       // Promoter pledge invocation, significant open-market promoter sale
  | "fund_raise"           // QIP, preferential issue, rights issue, warrant conversion
  | "results_guidance";    // Financial results filing, margin / revenue guidance revisions

export type AlertSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "ROUTINE";

export interface CompanyReference {
  ticker: string;
  name: string;
  isin?: string;
  bseCode?: string;
  nseCode?: string;
  sector?: string;
  industry?: string;
}

export interface RawAnnouncement {
  id: string;
  exchange: "BSE" | "NSE" | "MEDIA";
  scripCode?: string;
  companyName: string;
  headline: string;
  category?: string;
  description?: string;
  attachmentUrl?: string;
  filingTime: Date | string;
  raw?: unknown;
}

export interface ProcessedAlertEvent {
  id: string;
  hash: string;
  exchange: "BSE" | "NSE" | "MEDIA";
  ticker: string;
  companyName: string;
  bseCode?: string;
  nseCode?: string;
  isin?: string;
  headline: string;
  category: string;
  description?: string;
  pdfUrl?: string;
  filingTime: Date;
  detectedTime: Date;
  isCritical: boolean;
  criticalCategory?: CriticalCategory;
  severity: AlertSeverity;
  ruleName?: string;
  relevanceScore: number; // 0 - 100
  lane: "priority" | "digest";
  sourceTier: "tier_1_exchange" | "tier_2_regulatory" | "tier_3_media";
  isCoveredCompany: boolean;
  rawPayload?: Record<string, unknown>;
}

/**
 * Analyst Coverage Filter:
 * Ensures analysts only receive alerts/news for the companies they choose to model
 * rather than being overwhelmed by all 5,000+ listed companies.
 */
export interface CoverageFilter {
  /** Target company tickers to monitor (e.g. ['RELIANCE', 'TCS', 'HDFCBANK']) */
  tickers?: string[];
  /** Optional ISIN codes to match */
  isins?: string[];
  /** Optional BSE scrip codes */
  bseCodes?: string[];
  /** If true, drops routine notices and only emits critical category disclosures */
  criticalOnly?: boolean;
  /** Minimum relevance score (0-100) to trigger dispatch (default: 40) */
  minRelevanceScore?: number;
  /** Only emit events matching these specific critical categories */
  allowedCategories?: CriticalCategory[];
}

/**
 * Normalized alert payload sent to notification sinks (Dashboard, WhatsApp, Telegram, etc.)
 */
export interface AlertNotification {
  alertId: string;
  ticker: string;
  companyName: string;
  headline: string;
  category: string;
  criticalCategory?: CriticalCategory;
  severity: AlertSeverity;
  summary: string;
  filingTime: string;
  pdfUrl?: string;
  exchange: string;
  relevanceScore: number;
  formattedMessage: string; // Ready-to-send WhatsApp / Telegram Markdown
}

/**
 * Pluggable Delivery Sink Interface (Observer Pattern)
 */
export interface INotificationSink {
  name: string;
  /** Returns true if this sink is ready/configured (e.g., API keys present) */
  isConfigured(): boolean;
  /** Dispatches a single alert notification to its destination */
  dispatch(notification: AlertNotification): Promise<void>;
  /** Optional batch dispatch */
  dispatchBatch?(notifications: AlertNotification[]): Promise<void>;
}

/**
 * Ingestion Source Interface
 */
export interface IAlertSource {
  name: string;
  fetchAnnouncements(filter?: CoverageFilter): Promise<RawAnnouncement[]>;
}
