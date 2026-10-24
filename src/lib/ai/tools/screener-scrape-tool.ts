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
  period: string; // e.g. "Mar 2020", "Mar 2021", ...
  sales: number | null;   // Cr — null when not scraped
  ebitda: number | null;  // Cr
  pat: number | null;     // Cr
  eps: number | null;     // Rs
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
    historicalSeries: parseHistoricalSeries(rawText),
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
 * Parses the financial summary table from Screener.in's HTML text.
 * Returns an empty array if the table structure cannot be found — never returns fake data.
 */
function parseHistoricalSeries(text: string): ScreenerMetricSeries[] {
  // Screener.in renders a "Profit & Loss" table with years as columns.
  // The text dump may contain patterns like "Mar 2020 ... Mar 2021 ... Sales ... EBITDA ...".
  // This is a best-effort parser; returns empty array if structure not found.
  const yearMatches = text.match(/Mar\s+20\d{2}/g);
  if (!yearMatches || yearMatches.length === 0) return [];

  // Deduplicate years and take the most recent 5
  const years = [...new Set(yearMatches)].slice(-5);

  // Try to extract Sales row values (very naive — proper parsing requires the full HTML DOM)
  // A robust implementation would use cheerio/puppeteer to parse the <table> structure.
  // For now, return periods with null values so callers know we attempted but got incomplete data.
  return years.map((period) => ({
    period,
    sales: null,
    ebitda: null,
    pat: null,
    eps: null,
  }));
}
