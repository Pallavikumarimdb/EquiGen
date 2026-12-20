import { getDecryptedApiKey } from "@/lib/utils/api-keys";
import { fetchNseLiveQuote } from "@/lib/ai/tools/nse-quote-tool";
import { fetchBseCompanyFinancials } from "@/lib/ai/tools/bse-financial-data-tool";

export interface DatasetQuoteResult {
  ticker: string;
  companyName: string;
  currentPrice: number | null;
  currency: string;
  changePercent: number | null;
  high52W: number | null;
  low52W: number | null;
  marketCapCr: number | null;
  peRatio: number | null;
  evEbitda: number | null;
  dividendYield: number | null;
  asOf: string;
  source: string;
}

async function fetchFromFinancialDatasetsApi(
  ticker: string,
  apiKey: string,
): Promise<DatasetQuoteResult | null> {
  const cleanTicker = ticker.trim().toUpperCase().replace(/\.(NS|BO)$/i, "");
  const res = await fetch(
    `https://api.financialdatasets.ai/prices/snapshot/?ticker=${encodeURIComponent(cleanTicker)}`,
    {
      headers: { "X-API-KEY": apiKey },
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!res.ok) return null;
  const json = await res.json();
  const snap = json?.snapshot;
  if (!snap || typeof snap.price !== "number") return null;

  return {
    ticker: cleanTicker,
    companyName: cleanTicker,
    currentPrice: snap.price,
    currency: "USD",
    changePercent:
      typeof snap.day_change_percent === "number" ? snap.day_change_percent : null,
    high52W: null,
    low52W: null,
    marketCapCr:
      typeof snap.market_cap === "number" ? Math.round(snap.market_cap / 1e7) : null,
    peRatio: null,
    evEbitda: null,
    dividendYield: null,
    asOf: snap.time || new Date().toISOString(),
    source: "Financial Datasets API (BYOK)",
  };
}

async function fetchFromFmpApi(
  ticker: string,
  apiKey: string,
): Promise<DatasetQuoteResult | null> {
  const cleanTicker = ticker.trim().toUpperCase();
  const res = await fetch(
    `https://financialmodelingprep.com/api/v3/quote/${encodeURIComponent(cleanTicker)}?apikey=${encodeURIComponent(apiKey)}`,
    { signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) return null;
  const arr = await res.json();
  const item = Array.isArray(arr) ? arr[0] : null;
  if (!item || typeof item.price !== "number") return null;

  return {
    ticker: item.symbol || cleanTicker,
    companyName: item.name || cleanTicker,
    currentPrice: item.price,
    currency: cleanTicker.endsWith(".NS") || cleanTicker.endsWith(".BO") ? "INR" : "USD",
    changePercent:
      typeof item.changesPercentage === "number" ? item.changesPercentage : null,
    high52W: typeof item.yearHigh === "number" ? item.yearHigh : null,
    low52W: typeof item.yearLow === "number" ? item.yearLow : null,
    marketCapCr:
      typeof item.marketCap === "number" ? Math.round(item.marketCap / 1e7) : null,
    peRatio: typeof item.pe === "number" ? item.pe : null,
    evEbitda: null,
    dividendYield: null,
    asOf: new Date().toISOString(),
    source: "Financial Modeling Prep (BYOK)",
  };
}

async function fetchFromTwelveDataApi(
  ticker: string,
  apiKey: string,
): Promise<DatasetQuoteResult | null> {
  const cleanTicker = ticker.trim().toUpperCase();
  const res = await fetch(
    `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(cleanTicker)}&apikey=${encodeURIComponent(apiKey)}`,
    { signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) return null;
  const item = await res.json();
  const price = item?.close ? parseFloat(item.close) : NaN;
  if (!Number.isFinite(price)) return null;

  return {
    ticker: item.symbol || cleanTicker,
    companyName: item.name || cleanTicker,
    currentPrice: price,
    currency: item.currency || "USD",
    changePercent: item.percent_change ? parseFloat(item.percent_change) : null,
    high52W: item.fifty_two_week?.high ? parseFloat(item.fifty_two_week.high) : null,
    low52W: item.fifty_two_week?.low ? parseFloat(item.fifty_two_week.low) : null,
    marketCapCr: null,
    peRatio: null,
    evEbitda: null,
    dividendYield: null,
    asOf: new Date().toISOString(),
    source: "TwelveData (BYOK)",
  };
}

/**
 * Resolves equity quote & core valuation snapshot using the organization's
 * BYOK Financial Dataset key first, then falling back to Official Exchange/Gov
 * statutory feeds (NSE/BSE).
 */
export async function fetchDatasetQuote(
  ticker: string,
  orgId?: string,
): Promise<DatasetQuoteResult | null> {
  if (orgId) {
    const fdKey = await getDecryptedApiKey(orgId, "financialdatasets").catch(() => null);
    if (fdKey) {
      const result = await fetchFromFinancialDatasetsApi(ticker, fdKey).catch(() => null);
      if (result) return result;
    }

    const fmpKey = await getDecryptedApiKey(orgId, "fmp").catch(() => null);
    if (fmpKey) {
      const result = await fetchFromFmpApi(ticker, fmpKey).catch(() => null);
      if (result) return result;
    }

    const tdKey = await getDecryptedApiKey(orgId, "twelvedata").catch(() => null);
    if (tdKey) {
      const result = await fetchFromTwelveDataApi(ticker, tdKey).catch(() => null);
      if (result) return result;
    }
  }

  // Day-1 Official Exchange & Gov statutory feeds (NSE + BSE)
  const nse = await fetchNseLiveQuote(ticker).catch(() => null);
  if (nse) {
    return {
      ticker: nse.ticker,
      companyName: nse.companyName,
      currentPrice: nse.currentPrice,
      currency: "INR",
      changePercent: nse.change1D,
      high52W: nse.fiftyTwoWeekHigh,
      low52W: nse.fiftyTwoWeekLow,
      marketCapCr: nse.marketCapCr,
      peRatio: null,
      evEbitda: null,
      dividendYield: null,
      asOf: nse.fetchedAt,
      source: "NSE Official Exchange API (Gov/Statutory)",
    };
  }

  const bse = await fetchBseCompanyFinancials(ticker).catch(() => null);
  if (bse && bse.currentPrice !== null) {
    return {
      ticker: bse.ticker,
      companyName: bse.companyName || bse.ticker,
      currentPrice: bse.currentPrice,
      currency: "INR",
      changePercent: null,
      high52W: bse.high52W,
      low52W: bse.low52W,
      marketCapCr: bse.marketCapCr,
      peRatio: bse.peRatio,
      evEbitda: null,
      dividendYield: bse.dividendYieldPercent,
      asOf: bse.fetchedAt,
      source: "BSE Official Exchange API (Gov/Statutory)",
    };
  }

  return null;
}
