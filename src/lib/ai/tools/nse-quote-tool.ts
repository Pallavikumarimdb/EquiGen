/**
 * NSE Live Quote Tool — Direct Official Exchange API
 *
 * Fetches real-time price, 1D percent change, 52W range, and market cap
 * directly from NSE India's official API (https://www.nseindia.com/api/quote-equity).
 *
 * Completely bypasses third-party aggregators (Yahoo Finance) for Indian equities.
 */

import { getNseHeaders, invalidateNseSession } from "@/lib/scraping/nse-session";

export interface NseLiveQuote {
  ticker: string;
  companyName: string;
  exchange: "NSE";
  currentPrice: number;
  change1D: number;
  changeAmount: number;
  previousClose: number;
  open: number;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  marketCapCr: number | null;
  totalTradedVolume: number | null;
  issuedSharesCr: number | null;
  fetchedAt: string;
  isLiveData: true;
  dataSource: "nse_direct";
}

/**
 * Fetches real-time equity quote directly from NSE India.
 */
export async function fetchNseLiveQuote(ticker: string): Promise<NseLiveQuote | null> {
  const cleanSymbol = ticker.trim().toUpperCase().replace(/\.NS$/i, "").replace(/\.BO$/i, "");

  const executeFetch = async (headers: HeadersInit): Promise<Response> => {
    return fetch(`https://www.nseindia.com/api/quote-equity?symbol=${encodeURIComponent(cleanSymbol)}`, {
      headers,
      signal: AbortSignal.timeout(6000),
    });
  };

  try {
    let headers = await getNseHeaders();
    let res = await executeFetch(headers);

    // If 401 Unauthorized or cookie expired, invalidate session and retry once
    if (res.status === 401 || res.status === 403) {
      console.warn(`[NseQuote] NSE session expired (HTTP ${res.status}) for ${cleanSymbol} — re-bootstrapping session...`);
      invalidateNseSession();
      headers = await getNseHeaders();
      res = await executeFetch(headers);
    }

    if (!res.ok) {
      console.warn(`[NseQuote] NSE quote-equity HTTP ${res.status} for ${cleanSymbol}`);
      return null;
    }

    const json = await res.json();
    const priceInfo = json?.priceInfo;
    const securityInfo = json?.securityInfo;
    const info = json?.info;

    if (!priceInfo || typeof priceInfo.lastPrice !== "number" || priceInfo.lastPrice <= 0) {
      console.warn(`[NseQuote] Missing priceInfo in NSE response for ${cleanSymbol}`);
      return null;
    }

    const currentPrice = priceInfo.lastPrice;
    const previousClose = priceInfo.previousClose ?? currentPrice;
    const change1D =
      typeof priceInfo.pChange === "number"
        ? Math.round(priceInfo.pChange * 100) / 100
        : previousClose > 0
        ? Math.round(((currentPrice - previousClose) / previousClose) * 10000) / 100
        : 0;

    const issuedShares = typeof securityInfo?.issuedSize === "number" ? securityInfo.issuedSize : null;
    const issuedSharesCr = issuedShares ? Math.round((issuedShares / 1e7) * 10) / 10 : null;
    const marketCapCr =
      issuedSharesCr && currentPrice
        ? Math.round(currentPrice * issuedSharesCr)
        : null;

    const high52 = typeof priceInfo.weekHighLow?.max === "number" ? priceInfo.weekHighLow.max : null;
    const low52 = typeof priceInfo.weekHighLow?.min === "number" ? priceInfo.weekHighLow.min : null;

    console.log(
      `[NseQuote] ✓ LIVE NSE: ${cleanSymbol} ₹${currentPrice} (${change1D >= 0 ? "+" : ""}${change1D}%)` +
        (marketCapCr ? ` | MktCap ₹${marketCapCr.toLocaleString("en-IN")} Cr` : "")
    );

    return {
      ticker: cleanSymbol,
      companyName: info?.companyName || cleanSymbol,
      exchange: "NSE",
      currentPrice,
      change1D,
      changeAmount: priceInfo.change ?? 0,
      previousClose,
      open: priceInfo.open ?? currentPrice,
      fiftyTwoWeekHigh: high52,
      fiftyTwoWeekLow: low52,
      marketCapCr,
      totalTradedVolume: priceInfo.totalTradedVolume ?? null,
      issuedSharesCr,
      fetchedAt: new Date().toISOString(),
      isLiveData: true,
      dataSource: "nse_direct",
    };
  } catch (err) {
    console.warn(`[NseQuote] NSE direct quote fetch failed for ${cleanSymbol}:`, err instanceof Error ? err.message : String(err));
    return null;
  }
}
