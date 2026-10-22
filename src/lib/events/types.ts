/**
 * Event Types & Interfaces — planv1.md (Week 2 Data Foundation & Critical Alerts)
 *
 * Defines the core contracts for corporate event ingestion, deterministic
 * critical event categorization, and multi-tenant coverage monitoring.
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

export interface PilotCompany {
  ticker: string;
  companyName: string;
  isin: string;
  bseCode: string;
  nseCode: string;
  sector: "Industrials" | "Consumer" | "Banking" | "NBFC";
  industry: string;
  pillar: "industrial_consumer" | "financial_sector";
}

export interface RawExchangeAnnouncement {
  id: string;                    // Exchange announcement sequence / notice ID
  exchange: "BSE" | "NSE";
  scripCode: string;              // BSE Scrip Code or NSE Symbol
  companyName: string;
  headline: string;
  category: string;              // Raw category as reported by exchange
  description?: string;
  attachmentUrl?: string;        // PDF filing link
  filingTime: string;            // ISO timestamp from exchange
  raw?: unknown;
}

export interface ProcessedMarketEvent {
  id: string;
  exchange: "BSE" | "NSE";
  eventSourceId: string;
  ticker: string;
  bseCode: string;
  nseCode?: string;
  isin: string;
  companyName: string;
  headline: string;
  category: string;
  description?: string;
  pdfUrl?: string;
  filingTime: Date;
  detectedTime: Date;
  isCritical: boolean;
  criticalCategory?: CriticalCategory;
  verified: boolean;             // true for exchange filings, false for web news
  source: "exchange_filing" | "news";
  hash: string;                  // SHA-256 deduplication key
  rawPayload?: Record<string, unknown>;
}

export interface EventSource {
  name: string;
  exchange: "BSE" | "NSE";
  /**
   * Fetches recent announcements published by the exchange.
   * If scripCodes are provided, limits results to those tickers/codes.
   */
  fetchRecentAnnouncements(options?: {
    scripCodes?: string[];
    since?: Date;
    limit?: number;
  }): Promise<RawExchangeAnnouncement[]>;
}

export interface IngestionResult {
  totalFetched: number;
  newEvents: number;
  duplicateEvents: number;
  criticalEvents: number;
  errors: string[];
}
