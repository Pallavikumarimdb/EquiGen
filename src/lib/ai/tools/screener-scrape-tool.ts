/**
 * Screener Scraping Tool — Phase 12 (plan4.md)
 *
 * Scrapes Screener.in company pages to extract 10-year financial metrics,
 * valuation multiples (P/E, EV/EBITDA, P/B), promoter holding trends, and shareholding pattern.
 *
 * FIX: Removed generateHistoricalSeriesFallback() which returned fake financial numbers.
 * When live scraping fails, the tool now returns a clearly-labelled empty/null result
 * so callers can distinguish "data not available" from "real data".
 */

import { webScraperClient } from "@/lib/scraping/puppeteer-client";

export interface ScreenerMetricSeries {
  period: string; // e.g. "Mar 2022", "Mar 2023", "Mar 2024", "Mar 2025", "Mar 2026", "TTM"
  sales: number | null;   // Cr
  ebitda: number | null;  // Cr (Operating Profit / Financing Profit)
  ebitdaMarginPercent?: number | null; // % (OPM % / Financing Margin %)
  pat: number | null;     // Cr (Net Profit)
  eps: number | null;     // Rs
  cfo?: number | null;    // Cr (Cash from Operating Activity)
  equity?: number | null; // Cr (Net Worth: Equity Capital + Reserves)
  borrowings?: number | null; // Cr
  totalAssets?: number | null; // Cr
}

export interface ScreenerWorkingCapital {
  debtorDays: number | null;
  inventoryDays: number | null;
  daysPayable: number | null;
  cashConversionCycle: number | null;
  workingCapitalDays: number | null;
  rocePercent: number | null;
}

export interface ScreenerBalanceSheetSummary {
  equityCapitalCr: number | null;
  reservesCr: number | null;
  netWorthCr: number | null;
  borrowingsCr: number | null;
  otherLiabilitiesCr: number | null;
  totalLiabilitiesCr: number | null;
  fixedAssetsCr: number | null;
  cwipCr: number | null;
  investmentsCr: number | null;
  otherAssetsCr: number | null;
  totalAssetsCr: number | null;
}

export interface ScreenerShareholding {
  promoters: number | null; // %
  fii: number | null;       // %
  dii: number | null;       // %
  public: number | null;    // %
}

export interface ScreenerProfile {
  ticker: string;
  companyName: string;
  /** null when live scrape failed — callers must handle this */
  currentPrice: number | null;
  marketCapCr: number | null;
  peRatio: number | null;
  bookValue: number | null;
  pbRatio: number | null;
  rocePercent: number | null;
  roePercent: number | null;
  dividendYieldPercent: number | null;
  faceValue?: number | null;
  high52W?: number | null;
  low52W?: number | null;
  sharesOutstandingCr?: number | null;
  historicalSeries: ScreenerMetricSeries[];
  workingCapital?: ScreenerWorkingCapital | null;
  balanceSheet?: ScreenerBalanceSheetSummary | null;
  shareholding: ScreenerShareholding;
  fetchedAt: string;
  /** true when data was retrieved from live scrape; false if the scrape failed */
  isLiveData: boolean;
  scrapeError?: string;
}

export async function fetchScreenerProfile(
  ticker: string,
  runId?: string
): Promise<ScreenerProfile> {
  const upperTicker = ticker
    .toUpperCase()
    .replace(/\.NS$|\.BO$/, "")
    .replace(/^BSE:|^NSE:/, "")
    .trim();
  const fetchedAt = new Date().toISOString();

  const emptyProfile: ScreenerProfile = {
    ticker: upperTicker,
    companyName: upperTicker,
    currentPrice: null,
    marketCapCr: null,
    peRatio: null,
    bookValue: null,
    pbRatio: null,
    rocePercent: null,
    roePercent: null,
    dividendYieldPercent: null,
    faceValue: null,
    high52W: null,
    low52W: null,
    sharesOutstandingCr: null,
    historicalSeries: [],
    workingCapital: null,
    balanceSheet: null,
    shareholding: {
      promoters: null,
      fii: null,
      dii: null,
      public: null,
    },
    fetchedAt,
    isLiveData: false,
    scrapeError: undefined,
  };

  if (process.env.ENABLE_SCREENER_SCRAPE !== "true") {
    return {
      ...emptyProfile,
      scrapeError:
        "Screener scraper is disabled by default (uses BSE/NSE filings and BYOK feeds). Set ENABLE_SCREENER_SCRAPE=true for local dev opt-in.",
    };
  }

  const urlsToTry = [
    `https://www.screener.in/company/${upperTicker}/consolidated/`,
    `https://www.screener.in/company/${upperTicker}/`,
  ];

  let rawHtml = "";
  let rawText = "";
  let lastError: string | undefined;

  for (const url of urlsToTry) {
    try {
      const scrapeRes = await webScraperClient.fetchUrl(url, {
        runId,
        sourceType: "screener",
      });
      if (scrapeRes.html && scrapeRes.html.includes("top-ratios")) {
        rawHtml = scrapeRes.html;
        rawText = scrapeRes.text ?? "";
        break;
      }
      if (!rawHtml && scrapeRes.html && scrapeRes.html.length > 500) {
        rawHtml = scrapeRes.html;
        rawText = scrapeRes.text ?? "";
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.warn(`[ScreenerScrapeTool] Attempt for ${url} failed:`, lastError);
    }
  }

  if (!rawHtml || rawHtml.trim().length < 200) {
    return {
      ...emptyProfile,
      scrapeError: lastError ?? "Screener page returned insufficient content (may require login or CAPTCHA resolution).",
    };
  }

  // Parse structured metrics from Screener's #top-ratios list
  const ratioMap = parseTopRatiosHtml(rawHtml);

  const currentPrice =
    typeof ratioMap["Current Price"] === "number"
      ? ratioMap["Current Price"]
      : extractNumberAfter(rawText, "Current Price");

  const marketCap =
    typeof ratioMap["Market Cap"] === "number"
      ? ratioMap["Market Cap"]
      : extractNumberAfter(rawText, "Market Cap");

  const peRatio =
    typeof ratioMap["Stock P/E"] === "number"
      ? ratioMap["Stock P/E"]
      : extractNumberAfter(rawText, "Stock P/E");

  const bookValue =
    typeof ratioMap["Book Value"] === "number"
      ? ratioMap["Book Value"]
      : extractNumberAfter(rawText, "Book Value");

  const roce =
    typeof ratioMap["ROCE"] === "number"
      ? ratioMap["ROCE"]
      : extractNumberAfter(rawText, "ROCE");

  const roe =
    typeof ratioMap["ROE"] === "number"
      ? ratioMap["ROE"]
      : extractNumberAfter(rawText, "ROE");

  const divYield =
    typeof ratioMap["Dividend Yield"] === "number"
      ? ratioMap["Dividend Yield"]
      : extractNumberAfter(rawText, "Dividend Yield");

  const faceValue =
    typeof ratioMap["Face Value"] === "number"
      ? ratioMap["Face Value"]
      : extractNumberAfter(rawText, "Face Value");

  const highLow = ratioMap["High / Low"];
  let high52W: number | null = null;
  let low52W: number | null = null;
  if (Array.isArray(highLow) && highLow.length >= 2) {
    high52W = highLow[0];
    low52W = highLow[1];
  }

  const pbRatio =
    currentPrice && bookValue && bookValue > 0
      ? parseFloat((currentPrice / bookValue).toFixed(2))
      : null;

  const sharesOutstandingCr =
    marketCap && currentPrice && currentPrice > 0
      ? parseFloat((marketCap / currentPrice).toFixed(1))
      : null;

  // Shareholding pattern
  const promoters = extractNumberAfter(rawText, "Promoters");
  const fii = extractNumberAfter(rawText, "FIIs");
  const dii = extractNumberAfter(rawText, "DIIs");
  const publicHolding = extractNumberAfter(rawText, "Public");

  // Parse structured statement tables (P&L, Balance Sheet, Cash Flow, Ratios)
  const tablesParsed = parseScreenerTables(rawHtml);

  return {
    ticker: upperTicker,
    companyName: upperTicker,
    currentPrice: currentPrice || null,
    marketCapCr: marketCap || null,
    peRatio: peRatio || null,
    bookValue: bookValue || null,
    pbRatio: pbRatio || null,
    rocePercent: roce || null,
    roePercent: roe || null,
    dividendYieldPercent: divYield || null,
    faceValue: faceValue || null,
    high52W,
    low52W,
    sharesOutstandingCr,
    historicalSeries: tablesParsed.historicalSeries,
    workingCapital: tablesParsed.workingCapital,
    balanceSheet: tablesParsed.balanceSheet,
    shareholding: {
      promoters: promoters || null,
      fii: fii || null,
      dii: dii || null,
      public: publicHolding || null,
    },
    fetchedAt,
    isLiveData: true,
  };
}

function parseTopRatiosHtml(html: string): Record<string, number | number[]> {
  const map: Record<string, number | number[]> = {};
  const topRatiosMatch = html.match(/<ul id="top-ratios"[\s\S]*?<\/ul>/i);
  if (!topRatiosMatch) return map;

  const items = topRatiosMatch[0].match(/<li[\s\S]*?<\/li>/gi) || [];
  for (const item of items) {
    const nameMatch = item.match(/<span class="name">([\s\S]*?)<\/span>/i);
    const numMatches = item.match(/<span class="number">([\s\S]*?)<\/span>/gi) || [];
    if (!nameMatch) continue;

    const name = nameMatch[1].replace(/<[^>]+>/g, "").trim();
    const numbers = numMatches
      .map((m) => {
        const clean = m.replace(/<[^>]+>/g, "").replace(/,/g, "").trim();
        return parseFloat(clean);
      })
      .filter((n) => !isNaN(n));

    if (numbers.length === 1) {
      map[name] = numbers[0];
    } else if (numbers.length > 1) {
      map[name] = numbers;
    }
  }
  return map;
}

function extractNumberAfter(text: string, label: string): number | null {
  const idx = text.indexOf(label);
  if (idx === -1) return null;
  const snippet = text.slice(idx + label.length, idx + label.length + 120);
  const match = snippet.match(/₹?\s*([\d,]+(?:\.\d+)?)\s*%?/);
  if (!match) return null;
  const val = parseFloat(match[1].replace(/,/g, ""));
  return isNaN(val) ? null : val;
}

/**
 * Parses financial tables (Profit & Loss, Balance Sheet, Cash Flow, Ratios)
 * from Screener.in's HTML to build authentic multi-year audited statement series.
 */
function parseScreenerTables(html: string): {
  historicalSeries: ScreenerMetricSeries[];
  workingCapital: ScreenerWorkingCapital | null;
  balanceSheet: ScreenerBalanceSheetSummary | null;
} {
  function parseTable(sectionId: string): { headers: string[]; rows: Record<string, (number | null)[]> } | null {
    const sectionRegex = new RegExp(`<section id="${sectionId}"[\\s\\S]*?<\\/section>`, "i");
    const sectionMatch = html.match(sectionRegex);
    if (!sectionMatch) return null;
    const tableMatch = sectionMatch[0].match(/<table[\s\S]*?<\/table>/i);
    if (!tableMatch) return null;
    const tableHtml = tableMatch[0];

    const theadMatch = tableHtml.match(/<thead[\s\S]*?<\/thead>/i);
    const headers: string[] = [];
    if (theadMatch) {
      const thMatches = theadMatch[0].match(/<th[\s\S]*?<\/th>/gi) || [];
      for (const th of thMatches) {
        const text = th.replace(/<[^>]+>/g, "").trim();
        if (text) headers.push(text);
      }
    }

    const tbodyMatch = tableHtml.match(/<tbody[\s\S]*?<\/tbody>/i);
    const rows: Record<string, (number | null)[]> = {};
    if (tbodyMatch) {
      const trMatches = tbodyMatch[0].match(/<tr[\s\S]*?<\/tr>/gi) || [];
      for (const tr of trMatches) {
        const tdMatches = tr.match(/<td[\s\S]*?<\/td>/gi) || [];
        if (tdMatches.length < 2) continue;
        const firstTd = tdMatches[0];
        if (!firstTd) continue;
        const rowName = firstTd.replace(/<[^>]+>/g, "").replace(/&nbsp;|\+/g, "").replace(/\s+/g, " ").trim();
        const values: (number | null)[] = [];
        for (let i = 1; i < tdMatches.length; i++) {
          const tdVal = tdMatches[i];
          if (!tdVal) {
            values.push(null);
            continue;
          }
          const valText = tdVal.replace(/<[^>]+>/g, "").replace(/,/g, "").replace(/%/g, "").trim();
          const parsed = parseFloat(valText);
          values.push(isNaN(parsed) ? null : parsed);
        }
        rows[rowName] = values;
      }
    }
    return { headers, rows };
  }

  const pl = parseTable("profit-loss");
  const bs = parseTable("balance-sheet");
  const cf = parseTable("cash-flow");
  const ratios = parseTable("ratios");

  const allSeries: ScreenerMetricSeries[] = [];
  if (pl && pl.headers.length > 0) {
    const salesRow = pl.rows["Sales"] || pl.rows["Revenue"] || [];
    const ebitdaRow = pl.rows["Operating Profit"] || pl.rows["Financing Profit"] || [];
    const opmRow = pl.rows["OPM %"] || pl.rows["Financing Margin %"] || [];
    const patRow = pl.rows["Net Profit"] || [];
    const epsRow = pl.rows["EPS in Rs"] || [];

    const bsHeaders = bs?.headers || [];
    const eqCapRow = bs?.rows["Equity Capital"] || [];
    const resRow = bs?.rows["Reserves"] || [];
    const debtRow = bs?.rows["Borrowings"] || bs?.rows["Borrowing"] || [];
    const assetsRow = bs?.rows["Total Assets"] || [];

    const cfHeaders = cf?.headers || [];
    const cfoRow = cf?.rows["Cash from Operating Activity"] || [];

    for (let i = 0; i < pl.headers.length; i++) {
      const period = pl.headers[i];
      if (!period) continue;

      const bsIdx = bsHeaders.indexOf(period);
      const eqCap = bsIdx !== -1 && eqCapRow[bsIdx] != null ? eqCapRow[bsIdx] : null;
      const res = bsIdx !== -1 && resRow[bsIdx] != null ? resRow[bsIdx] : null;
      const equity = (eqCap != null || res != null) ? (eqCap || 0) + (res || 0) : null;
      const borrowings = bsIdx !== -1 && debtRow[bsIdx] != null ? debtRow[bsIdx] : null;
      const totalAssets = bsIdx !== -1 && assetsRow[bsIdx] != null ? assetsRow[bsIdx] : null;

      const cfIdx = cfHeaders.indexOf(period);
      const cfo = cfIdx !== -1 && cfoRow[cfIdx] != null ? cfoRow[cfIdx] : null;

      allSeries.push({
        period,
        sales: salesRow[i] ?? null,
        ebitda: ebitdaRow[i] ?? null,
        ebitdaMarginPercent: opmRow[i] ?? null,
        pat: patRow[i] ?? null,
        eps: epsRow[i] ?? null,
        equity,
        borrowings,
        totalAssets,
        cfo,
      });
    }
  }

  // Deduplicate and take the most recent 5 periods (e.g. FY23, FY24, FY25, FY26, TTM)
  const historicalSeries = allSeries.slice(-5);

  let workingCapital: ScreenerWorkingCapital | null = null;
  if (ratios && ratios.headers.length > 0) {
    const getLatest = (key: string): number | null => {
      const foundKey = Object.keys(ratios.rows).find(
        (k) => k.toLowerCase() === key.toLowerCase() || k.toLowerCase().startsWith(key.toLowerCase())
      );
      if (!foundKey) return null;
      const arr = ratios.rows[foundKey];
      if (!Array.isArray(arr) || arr.length === 0) return null;
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i] != null) return arr[i];
      }
      return null;
    };

    workingCapital = {
      debtorDays: getLatest("Debtor Days"),
      inventoryDays: getLatest("Inventory Days"),
      daysPayable: getLatest("Days Payable"),
      cashConversionCycle: getLatest("Cash Conversion Cycle"),
      workingCapitalDays: getLatest("Working Capital Days"),
      rocePercent: getLatest("ROCE %"),
    };
  }

  let balanceSheet: ScreenerBalanceSheetSummary | null = null;
  if (bs && bs.headers.length > 0) {
    let lastIdx = bs.headers.length - 1;
    for (let i = bs.headers.length - 1; i >= 0; i--) {
      if (bs.rows["Total Assets"]?.[i] != null || bs.rows["Reserves"]?.[i] != null) {
        lastIdx = i;
        break;
      }
    }
    const eqCap = bs.rows["Equity Capital"]?.[lastIdx] ?? null;
    const res = bs.rows["Reserves"]?.[lastIdx] ?? null;
    const netWorth = (eqCap != null || res != null) ? (eqCap || 0) + (res || 0) : null;
    balanceSheet = {
      equityCapitalCr: eqCap,
      reservesCr: res,
      netWorthCr: netWorth,
      borrowingsCr: bs.rows["Borrowings"]?.[lastIdx] ?? bs.rows["Borrowing"]?.[lastIdx] ?? null,
      otherLiabilitiesCr: bs.rows["Other Liabilities"]?.[lastIdx] ?? null,
      totalLiabilitiesCr: bs.rows["Total Liabilities"]?.[lastIdx] ?? null,
      fixedAssetsCr: bs.rows["Fixed Assets"]?.[lastIdx] ?? null,
      cwipCr: bs.rows["CWIP"]?.[lastIdx] ?? null,
      investmentsCr: bs.rows["Investments"]?.[lastIdx] ?? null,
      otherAssetsCr: bs.rows["Other Assets"]?.[lastIdx] ?? null,
      totalAssetsCr: bs.rows["Total Assets"]?.[lastIdx] ?? null,
    };
  }

  return { historicalSeries, workingCapital, balanceSheet };
}
