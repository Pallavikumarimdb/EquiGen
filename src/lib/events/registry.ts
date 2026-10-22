/**
 * Pilot Companies Registry & Entity Resolution — planv1.md (Weeks 1 & 2)
 *
 * Provides:
 * 1. The official 10-pilot company universe across 2 core sectors (Industrials/Consumer & BFSI).
 * 2. Deterministic entity resolution by ISIN, BSE scrip code, NSE symbol, or company name.
 * 3. Deterministic SHA-256 event deduplication hash generator.
 * 4. Deterministic critical announcement classification rules (Rule W3-5: no LLM hallucination).
 */

import { createHash } from "node:crypto";
import type { CriticalCategory, PilotCompany } from "./types";

/**
 * 10 Pilot Companies chosen for the initial wedge (planv1.md W1-2):
 * - 5 Industrial / Consumer leaders
 * - 5 Banking / Financial Services (BFSI / NBFC) leaders
 */
export const PILOT_COMPANIES: readonly PilotCompany[] = [
  // ── Sector 1: Industrial / Consumer ─────────────────────────────────────────
  {
    ticker: "TATASTEEL",
    companyName: "Tata Steel Limited",
    isin: "INE081A01020",
    bseCode: "500470",
    nseCode: "TATASTEEL",
    sector: "Industrials",
    industry: "Steel & Heavy Metallurgy",
    pillar: "industrial_consumer",
  },
  {
    ticker: "TATAMOTORS",
    companyName: "Tata Motors Limited",
    isin: "INE155A01022",
    bseCode: "500570",
    nseCode: "TATAMOTORS",
    sector: "Industrials",
    industry: "Automobiles - Commercial & Passenger",
    pillar: "industrial_consumer",
  },
  {
    ticker: "RELIANCE",
    companyName: "Reliance Industries Limited",
    isin: "INE002A01018",
    bseCode: "500325",
    nseCode: "RELIANCE",
    sector: "Industrials",
    industry: "Conglomerate & Refining / Retail / Telecom",
    pillar: "industrial_consumer",
  },
  {
    ticker: "HINDUNILVR",
    companyName: "Hindustan Unilever Limited",
    isin: "INE030A01027",
    bseCode: "500696",
    nseCode: "HINDUNILVR",
    sector: "Consumer",
    industry: "Fast-Moving Consumer Goods (FMCG)",
    pillar: "industrial_consumer",
  },
  {
    ticker: "TITAN",
    companyName: "Titan Company Limited",
    isin: "INE280A01028",
    bseCode: "500114",
    nseCode: "TITAN",
    sector: "Consumer",
    industry: "Gems, Jewellery & Watches",
    pillar: "industrial_consumer",
  },

  // ── Sector 2: Financials / BFSI / NBFC ───────────────────────────────────────
  {
    ticker: "HDFCBANK",
    companyName: "HDFC Bank Limited",
    isin: "INE040A01034",
    bseCode: "500180",
    nseCode: "HDFCBANK",
    sector: "Banking",
    industry: "Private Commercial Banking",
    pillar: "financial_sector",
  },
  {
    ticker: "ICICIBANK",
    companyName: "ICICI Bank Limited",
    isin: "INE090A01021",
    bseCode: "532174",
    nseCode: "ICICIBANK",
    sector: "Banking",
    industry: "Private Commercial Banking",
    pillar: "financial_sector",
  },
  {
    ticker: "SBIN",
    companyName: "State Bank of India",
    isin: "INE062A01020",
    bseCode: "500112",
    nseCode: "SBIN",
    sector: "Banking",
    industry: "Public Commercial Banking",
    pillar: "financial_sector",
  },
  {
    ticker: "KOTAKBANK",
    companyName: "Kotak Mahindra Bank Limited",
    isin: "INE237A01028",
    bseCode: "500247",
    nseCode: "KOTAKBANK",
    sector: "Banking",
    industry: "Private Commercial Banking",
    pillar: "financial_sector",
  },
  {
    ticker: "BAJFINANCE",
    companyName: "Bajaj Finance Limited",
    isin: "INE296A01024",
    bseCode: "500034",
    nseCode: "BAJFINANCE",
    sector: "NBFC",
    industry: "Non-Banking Financial Services / Consumer Lending",
    pillar: "financial_sector",
  },
];

// Lookup indexes for fast O(1) resolution
const BY_ISIN = new Map<string, PilotCompany>();
const BY_BSE = new Map<string, PilotCompany>();
const BY_NSE = new Map<string, PilotCompany>();
const BY_TICKER = new Map<string, PilotCompany>();

for (const comp of PILOT_COMPANIES) {
  BY_ISIN.set(comp.isin.toUpperCase(), comp);
  BY_BSE.set(comp.bseCode, comp);
  BY_NSE.set(comp.nseCode.toUpperCase(), comp);
  BY_TICKER.set(comp.ticker.toUpperCase(), comp);
}

export interface EntityResolutionQuery {
  isin?: string | null;
  bseCode?: string | null;
  nseCode?: string | null;
  ticker?: string | null;
  companyName?: string | null;
}

/**
 * Resolves an entity query to a registered pilot company.
 * Order of precedence: ISIN > BSE Scrip Code > NSE Symbol > Ticker > Normalized Name.
 */
export function resolveCompany(query: EntityResolutionQuery): PilotCompany | null {
  if (query.isin) {
    const found = BY_ISIN.get(query.isin.trim().toUpperCase());
    if (found) return found;
  }

  if (query.bseCode) {
    const found = BY_BSE.get(query.bseCode.trim());
    if (found) return found;
  }

  if (query.nseCode) {
    const found = BY_NSE.get(query.nseCode.trim().toUpperCase());
    if (found) return found;
  }

  if (query.ticker) {
    const cleanTicker = query.ticker.trim().toUpperCase().replace(/\.(BO|NS)$/, "");
    const found = BY_TICKER.get(cleanTicker);
    if (found) return found;
  }

  if (query.companyName) {
    const cleanQuery = query.companyName
      .toLowerCase()
      .replace(/\b(limited|ltd|pvt|private|corporation|corp|inc|plc|co)\b/gi, "")
      .replace(/[^a-z0-9]/g, "")
      .trim();

    for (const comp of PILOT_COMPANIES) {
      const cleanComp = comp.companyName
        .toLowerCase()
        .replace(/\b(limited|ltd|pvt|private|corporation|corp|inc|plc|co)\b/gi, "")
        .replace(/[^a-z0-9]/g, "")
        .trim();

      if (cleanQuery && cleanComp && (cleanQuery.includes(cleanComp) || cleanComp.includes(cleanQuery))) {
        return comp;
      }
    }
  }

  return null;
}

/**
 * Computes a deterministic SHA-256 hash for deduplication.
 * Ensures the same exchange announcement is never ingested twice even if polled repeatedly.
 */
export function generateEventHash(input: {
  exchange: string;
  scripCode?: string | null;
  headline: string;
  filingTime: string | Date;
  attachmentUrl?: string | null;
}): string {
  const isoTime = input.filingTime instanceof Date
    ? input.filingTime.toISOString()
    : new Date(input.filingTime).toISOString();

  const normalized = [
    input.exchange.toUpperCase(),
    (input.scripCode || "").trim(),
    input.headline.trim().toLowerCase(),
    isoTime,
    (input.attachmentUrl || "").trim(),
  ].join("|");

  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

/**
 * Deterministic Critical Event Classifier (W3-5 in planv1.md)
 *
 * Evaluates exchange filing headlines and categories against critical institutional triggers:
 * 1. Leadership exits (CEO, MD, CFO, Key Managerial Personnel)
 * 2. Statutory auditor resignation / disqualification
 * 3. Credit rating downgrade
 * 4. M&A, Delisting, Open Offer
 * 5. SEBI / RBI / Regulatory enforcement orders
 * 6. Fraud, default, forensic audit, NCLT / IBC proceedings
 * 7. Large promoter pledge or major promoter stake divestment
 * 8. Capital raise (QIP, Rights issue, Preferential allotment)
 * 9. Quarterly financial results & revised earnings guidance
 */
export function classifyCriticalEvent(
  headline: string,
  category: string = "",
  description: string = "",
): { isCritical: boolean; category?: CriticalCategory; ruleName?: string } {
  const text = `${headline} ${category} ${description}`.toLowerCase();

  // 1. Auditor Resignation (highest institutional red flag)
  if (
    /auditor(\s+resignation|['’]?s\s+resignation|\s+resigns|\s+has\s+resigned)/i.test(text) ||
    /resignation\s+of\s+(statutory\s+)?auditor/i.test(text) ||
    /cessation\s+of\s+(statutory\s+)?auditor/i.test(text)
  ) {
    return { isCritical: true, category: "auditor_resignation", ruleName: "AUDITOR_RESIGNATION" };
  }

  // 2. Leadership Exits: CEO, CFO, MD, KMP
  if (
    /(resignation|cessation|appointment|demise)\s+of\s+(chief\s+executive\s+officer|ceo|managing\s+director|md|chief\s+financial\s+officer|cfo|whole[\s-]time\s+director)/i.test(text) ||
    /(ceo|cfo|managing\s+director|md)\s+(resigns|steps\s+down|resignation|appointed)/i.test(text) ||
    /change\s+in\s+(directorate|kmp|key\s+managerial\s+personnel)/i.test(text)
  ) {
    return { isCritical: true, category: "leadership_change", ruleName: "LEADERSHIP_CHANGE" };
  }

  // 3. Credit Rating Downgrade
  if (
    /rating\s+(downgrade|downgraded|revised\s+downward|negative\s+watch|watch\s+with\s+negative)/i.test(text) ||
    /downgrade\s+in\s+credit\s+rating/i.test(text) ||
    /credit\s+rating.*(downgrade|revised\s+to\s+negative)/i.test(text)
  ) {
    return { isCritical: true, category: "rating_downgrade", ruleName: "RATING_DOWNGRADE" };
  }

  // 4. Fraud, Defaults, Insolvency, Forensic Audits
  if (
    /(forensic\s+audit|loan\s+default|default\s+in\s+payment|nclt|insolvency|cirp|ibc\s+proceedings|admitted\s+under\s+insolvency)/i.test(text) ||
    /fraud|investigation\s+by\s+(sfo|cbi|ed)/i.test(text)
  ) {
    return { isCritical: true, category: "fraud_default", ruleName: "FRAUD_OR_DEFAULT" };
  }

  // 5. Regulatory Actions (SEBI / RBI / IRDAI)
  if (
    /(sebi|rbi|irdai|national\s+green\s+tribunal)\s+(order|penalty|adjudication|show[\s-]cause|prohibits|embargo)/i.test(text) ||
    /action\s+initiated\s+by\s+(regulatory|statutory)\s+authority/i.test(text)
  ) {
    return { isCritical: true, category: "regulatory_action", ruleName: "REGULATORY_ACTION" };
  }

  // 6. Mergers, Acquisitions, Delisting, Open Offers
  if (
    /(merger|demerger|scheme\s+of\s+arrangement|acquisition|open\s+offer|delisting\s+of\s+equity|amalgamation)/i.test(text)
  ) {
    return { isCritical: true, category: "ma_delisting", ruleName: "MA_OR_DELISTING" };
  }

  // 7. Promoter Pledges & Block Stakes
  if (
    /(promoter\s+pledge|invocation\s+of\s+pledge|release\s+of\s+pledged|revocation\s+of\s+pledge)/i.test(text) ||
    /(promoter\s+group\s+(sold|disposed|acquisition)\s+of\s+shares)/i.test(text)
  ) {
    return { isCritical: true, category: "promoter_stake", ruleName: "PROMOTER_STAKE" };
  }

  // 8. Fund Raises
  if (
    /(qip|qualified\s+institutions\s+placement|preferential\s+(allotment|issue)|rights\s+issue|issuance\s+of\s+ncds)/i.test(text)
  ) {
    return { isCritical: true, category: "fund_raise", ruleName: "FUND_RAISE" };
  }

  // 9. Financial Results / Guidance
  if (
    /(financial\s+results|unaudited\s+financial\s+results|audited\s+financial\s+results|outcome\s+of\s+board\s+meeting.*results)/i.test(text) ||
    /(revenue\s+guidance|ebitda\s+guidance|guidance\s+revision)/i.test(text)
  ) {
    return { isCritical: true, category: "results_guidance", ruleName: "RESULTS_GUIDANCE" };
  }

  return { isCritical: false };
}
