/**
 * BSE Filings Tool — Phase 10 (plan4.md)
 *
 * Queries BSE India's public corporate filing APIs to discover
 * annual reports, quarterly results, and exchange announcements.
 *
 * Data source: BSE India public APIs (no auth required for public filings).
 * BSE API base: https://api.bseindia.com/BseIndAPI/api/
 */

export interface BseFiling {
  date: string;           // ISO date string
  type: string;           // "Annual Report" | "Quarterly Results" | "Press Release" | etc.
  title: string;
  url: string;            // Direct PDF/document URL
  sizeKb?: number;
  category: string;       // BSE category code
  scripCode: string;
}

export interface BseFilingsResult {
  scripCode: string;
  companyName: string;
  filings: BseFiling[];
  fetchedAt: string;      // ISO timestamp for provenance
}

/**
 * Known BSE scrip codes for major Indian companies (top 50 NSE tickers).
 * Expanded from 15 → 50 as part of RC-3 fix to reduce failed API lookups.
 * When a ticker is not in this map, the BSE search API is attempted.
 */
const TICKER_TO_SCRIP_CODE: Record<string, string> = {
  // Large-cap index constituents
  RELIANCE:    "500325",
  TATAMOTORS:  "500570",
  HDFCBANK:    "500180",
  INFY:        "500209",
  TCS:         "532540",
  WIPRO:       "507685",
  HINDUNILVR:  "500696",
  ICICIBANK:   "532174",
  KOTAKBANK:   "500247",
  BAJFINANCE:  "500034",
  MM:          "500520",   // Mahindra & Mahindra
  "M_M":       "500520",
  HEROMOTOCO:  "500182",
  MARUTI:      "532500",
  TATASTEEL:   "500470",
  SBIN:        "500112",
  // Technology
  HCLTECH:     "532281",
  LTIM:        "540005",
  TECHM:       "532755",
  MPHASIS:     "526299",
  PERSISTENT:  "533179",
  // Banking & Finance
  AXISBANK:    "532215",
  INDUSINDBK:  "532187",
  FEDERALBNK:  "500469",
  BANDHANBNK:  "541153",
  BAJAJFINSV:  "532978",
  CHOLAFIN:    "500878",
  // Pharma & Healthcare
  SUNPHARMA:   "524715",
  DRREDDY:     "500124",
  CIPLA:       "500087",
  LUPIN:       "500257",
  DIVISLAB:    "532488",
  APOLLOHOSP:  "508869",
  // Consumer & FMCG
  NESTLEIND:   "500790",
  BRITANNIA:   "500825",
  DABUR:       "500096",
  MARICO:      "531642",
  TITAN:       "500114",
  ASIANPAINT:  "500820",
  PIDILITIND:  "500331",
  // Industrials & Infra
  EICHERMOT:   "505200",
  BAJAJ_AUTO:  "532977",
  BAJAJAUT:    "532977",
  LT:          "500510",
  ADANIPORTS:  "532921",
  POWERGRID:   "532898",
  NTPC:        "532555",
  COALINDIA:   "533278",
  ONGC:        "500312",
  // Steel & Commodities
  JSWSTEEL:    "500228",
  HINDALCO:    "500440",
  VEDL:        "500295",
  GRASIM:      "500300",
  ULTRACEMCO:  "532538",
  // Telecom
  BHARTIARTL:  "532454",
  IDEA:        "532822",
  TATACOMM:    "500483",
  // Retail & FMCG
  DMART:       "540376",
  TRENT:       "500251",
  VBL:         "540180",
  COLPAL:      "500074",
  BERGEPAINT:  "509480",
  // Electrical & Cables
  POLYCAB:     "542652",
  HAVELLS:     "517354",
  KEI:         "517569",
  // Capital Goods & Defense
  BEL:         "500049",
  HAL:         "541154",
  SIEMENS:     "500550",
  ABB:         "500002",
  BHEL:        "500103",
  // Power & Energy
  TATAPOWER:   "500400",
  ADANIENT:    "512599",
  ADANIGREEN:  "541450",
  ADANIENSOL:  "539254",
  IOC:         "530965",
  BPCL:        "500547",
  GAIL:        "532155",
  // Financial & PSU
  PFC:         "532810",
  REC:         "532955",
  RECLTD:      "532955",
  IRFC:        "543257",
  CANBK:       "532483",
  BANKBARODA:  "532134",
  PNB:         "532461",
  IDFCFIRSTB:  "539437",
  AUBANK:      "540611",
  MUTHOOTFIN:  "533398",
  SHRIRAMFIN:  "511218",
  // Aviation & Travel
  INDIGO:      "539448",
  IRCTC:       "542830",
  // Real Estate & Cement
  DLF:         "532868",
  AMBUJACEM:   "500425",
  SHREECEM:    "500387",
  JINDALSTEL:  "532286",
  TVSMOTOR:    "532343",
  // New-age
  ETERNAL:     "543258",
  ZOMATO:      "543320",
  NYKAA:       "543384",
  PAYTM:       "543396",
  SWIGGY:      "544280",
  TATACONSUM:  "500800",
};

/**
 * Resolves a BSE scripCode from a ticker symbol via BSE search API.
 * Falls back to known mapping if API is unavailable.
 */
async function resolveScripCode(ticker: string): Promise<string | null> {
  // Check known mapping first (faster, no API call needed)
  const upper = ticker.toUpperCase();
  if (TICKER_TO_SCRIP_CODE[upper]) return TICKER_TO_SCRIP_CODE[upper];

  try {
    // BSE QuoteSearch API
    const url = `https://api.bseindia.com/BseIndAPI/api/DefaultData/w?Type=EQ&code=${encodeURIComponent(ticker)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://www.bseindia.com/",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    // BSE returns scripCode as "scripCode" or "Scrip_Cd"
    return data?.scripCode ?? data?.Scrip_Cd ?? null;
  } catch {
    return null;
  }
}

/**
 * Fetches corporate filings from BSE India for a given scrip code.
 * Returns announcement-level metadata with direct PDF URLs.
 */
export async function fetchBseFilings(
  ticker: string,
  options: {
    yearsBack?: number;
    categories?: string[]; // BSE categories: "Results" | "Annual Report" | "AGM/EGM" | etc.
    maxResults?: number;
  } = {}
): Promise<BseFilingsResult> {
  const { yearsBack = 4, categories, maxResults = 50 } = options;
  const fetchedAt = new Date().toISOString();

  const scripCode = await resolveScripCode(ticker);
  if (!scripCode) {
    // Return empty result with provenance — caller decides how to handle
    return {
      scripCode: "unknown",
      companyName: ticker,
      filings: [],
      fetchedAt,
    };
  }

  const fromDate = new Date();
  fromDate.setFullYear(fromDate.getFullYear() - yearsBack);
  const fromDateStr = fromDate.toISOString().split("T")[0].split("-").reverse().join("/"); // DD/MM/YYYY

  const toDateStr = new Date().toISOString().split("T")[0].split("-").reverse().join("/");

  try {
    // BSE Announcements API — public endpoint, no auth required
    const apiUrl = `https://api.bseindia.com/BseIndAPI/api/AnnSubCategoryGetData/w?strCat=-1&strPrevDate=${fromDateStr}&strScrip=${scripCode}&strSearch=P&strToDate=${toDateStr}&strType=C`;

    const res = await fetch(apiUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://www.bseindia.com/",
        "Origin": "https://www.bseindia.com",
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      throw new Error(`BSE API returned HTTP ${res.status}`);
    }

    const raw = await res.json();
    const announcements: Record<string, string>[] = raw?.Table ?? raw?.announcements ?? [];

    const filings: BseFiling[] = [];

    for (const ann of announcements.slice(0, maxResults)) {
      const cat = ann.CATEGORYNAME ?? ann.Category ?? "";
      const subcategory = ann.SUBCATNAME ?? ann.SubCategory ?? "";

      // Filter to financial reporting categories
      if (categories && !categories.some((c) => cat.toLowerCase().includes(c.toLowerCase()))) {
        continue;
      }

      // Build PDF URL from BSE's document server
      const attachId = ann.ATTACHMENTNAME ?? ann.AttachmentName ?? "";
      const pdfUrl = attachId
        ? `https://www.bseindia.com/xml-data/corpfiling/AttachLive/${attachId}`
        : "";

      filings.push({
        date: ann.NEWS_DT ?? ann.Date ?? "",
        type: subcategory || cat,
        title: ann.HEADLINE ?? ann.Subject ?? ann.title ?? subcategory,
        url: pdfUrl,
        category: cat,
        scripCode,
      });
    }

    // Also fetch Annual Reports specifically via the Annual Report API
    const arUrl = `https://api.bseindia.com/BseIndAPI/api/AnnualReports/w?scripcode=${scripCode}`;
    try {
      const arRes = await fetch(arUrl, {
        headers: { "User-Agent": "EquiGen-Research/1.0", "Referer": "https://www.bseindia.com/" },
        signal: AbortSignal.timeout(8000),
      });
      if (arRes.ok) {
        const arRaw = await arRes.json();
        const reports: Record<string, string>[] = arRaw?.Table ?? arRaw?.AnnualReports ?? [];
        for (const r of reports.slice(0, yearsBack)) {
          filings.push({
            date: r.Year ?? r.FYear ?? "",
            type: "Annual Report",
            title: `Annual Report ${r.Year ?? r.FYear ?? ""}`,
            url: r.AnnualReport_PDF ?? r.Link ?? r.url ?? "",
            category: "Annual Report",
            scripCode,
          });
        }
      }
    } catch {
      // Annual Reports sub-API failure is non-fatal
    }

    return {
      scripCode,
      companyName: ticker,
      filings,
      fetchedAt,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[BSEFilingsTool] Failed to fetch filings for ${ticker}: ${message}`);

    // Return empty result with provenance rather than throwing
    return {
      scripCode,
      companyName: ticker,
      filings: [],
      fetchedAt,
    };
  }
}

/**
 * Formats a BseFilingsResult as a Markdown table for agent consumption.
 */
export function formatBseFilingsMarkdown(result: BseFilingsResult): string {
  if (result.filings.length === 0) {
    return `**BSE Filings for ${result.companyName}** (ScripCode: ${result.scripCode})\n\n_No filings found for the requested period._\n\n_Data as of: ${result.fetchedAt}_`;
  }

  const rows = result.filings
    .slice(0, 20)
    .map((f) => `| ${f.date} | ${f.type} | ${f.title.slice(0, 60)} | [PDF](${f.url}) |`)
    .join("\n");

  return `**BSE Filings — ${result.companyName}** (ScripCode: ${result.scripCode})

| Date | Type | Title | Link |
|------|------|-------|------|
${rows}

_${result.filings.length} filing(s) found · Data as of: ${result.fetchedAt}_`;
}
