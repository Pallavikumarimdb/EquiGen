import { getDecryptedApiKey } from "@/lib/utils/api-keys";
import { FINANCIAL_DATASET_PROVIDERS } from "@/lib/byok/providers";
import type { CachedQuote } from "@/lib/market-data/quote-cache";

export const ACTIVE_DATA_SOURCE_KEY = "active_data_source";

export interface FinancialDataAdapter {
  id: string;
  fetchQuote: (
    ticker: string,
    apiKey: string,
    preferredExchange?: "NSE" | "BSE",
  ) => Promise<CachedQuote | null>;
}

function toCr(rawMarketCap: unknown): number | null {
  const n = Number(rawMarketCap);
  if (!Number.isFinite(n) || n <= 0) return null;
  // Convert raw currency units (> 1e8) to Crores (1e7); otherwise assume already scaled
  return n > 1e8 ? Math.round(n / 1e7) : Math.round(n);
}

/**
 * Pluggable registry of Financial Dataset BYOK adapters.
 * To add a new data provider in the future:
 *   1. Add its metadata to BYOK_PROVIDERS in src/lib/byok/providers.ts
 *   2. Add its verification case in src/app/api/settings/keys/verify/route.ts
 *   3. Add its adapter here in DATA_PROVIDER_ADAPTERS
 */
export const DATA_PROVIDER_ADAPTERS: Record<string, FinancialDataAdapter> = {
  fmp: {
    id: "fmp",
    async fetchQuote(ticker, apiKey, preferredExchange) {
      const suffix = preferredExchange === "BSE" ? ".BO" : ".NS";
      const candidates = [`${ticker}${suffix}`, ticker];
      for (const sym of candidates) {
        const res = await fetch(
          `https://financialmodelingprep.com/api/v3/quote/${encodeURIComponent(sym)}?apikey=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(6000) },
        );
        if (!res.ok) continue;
        const arr = (await res.json().catch(() => null)) as Array<Record<string, unknown>> | null;
        const item = Array.isArray(arr) ? arr[0] : null;
        const price = Number(item?.price);
        if (Number.isFinite(price) && price > 0) {
          return {
            ticker,
            exchange: preferredExchange === "BSE" ? "BSE" : "NSE",
            currentPrice: price,
            change1D: Number.isFinite(Number(item?.changesPercentage))
              ? Number(item?.changesPercentage)
              : null,
            marketCapCr: toCr(item?.marketCap),
            trailingPE: Number.isFinite(Number(item?.pe)) ? Number(item?.pe) : null,
            priceToBook: null,
            fiftyTwoWeekHigh: Number.isFinite(Number(item?.yearHigh)) ? Number(item?.yearHigh) : null,
            fiftyTwoWeekLow: Number.isFinite(Number(item?.yearLow)) ? Number(item?.yearLow) : null,
            fetchedAt: new Date().toISOString(),
            isLiveData: true,
            dataSource: "fmp_byok",
          };
        }
      }
      return null;
    },
  },

  twelvedata: {
    id: "twelvedata",
    async fetchQuote(ticker, apiKey, preferredExchange) {
      const exch = preferredExchange === "BSE" ? "BSE" : "NSE";
      const candidates = [`${ticker}:${exch}`, ticker];
      for (const sym of candidates) {
        const res = await fetch(
          `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(sym)}&apikey=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(6000) },
        );
        if (!res.ok) continue;
        const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!data || data.status === "error") continue;
        const price = Number(data.close ?? data.price);
        if (Number.isFinite(price) && price > 0) {
          const fw = (data.fifty_two_week as Record<string, unknown> | undefined) || {};
          return {
            ticker,
            exchange: exch,
            currentPrice: price,
            change1D: Number.isFinite(Number(data.percent_change))
              ? Number(data.percent_change)
              : null,
            marketCapCr: null,
            trailingPE: null,
            priceToBook: null,
            fiftyTwoWeekHigh: Number.isFinite(Number(fw.high)) ? Number(fw.high) : null,
            fiftyTwoWeekLow: Number.isFinite(Number(fw.low)) ? Number(fw.low) : null,
            fetchedAt: new Date().toISOString(),
            isLiveData: true,
            dataSource: "twelvedata_byok",
          };
        }
      }
      return null;
    },
  },

  alphavantage: {
    id: "alphavantage",
    async fetchQuote(ticker, apiKey, preferredExchange) {
      const suffix = preferredExchange === "BSE" ? ".BSE" : ".NSE";
      const candidates = [`${ticker}${suffix}`, `${ticker}.BSE`, ticker];
      for (const sym of candidates) {
        const res = await fetch(
          `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(sym)}&apikey=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(6000) },
        );
        if (!res.ok) continue;
        const data = (await res.json().catch(() => null)) as {
          "Global Quote"?: Record<string, string>;
        } | null;
        const gq = data?.["Global Quote"];
        const price = Number(gq?.["05. price"]);
        if (Number.isFinite(price) && price > 0) {
          const pctStr = (gq?.["10. change percent"] || "").replace("%", "");
          return {
            ticker,
            exchange: preferredExchange === "BSE" ? "BSE" : "NSE",
            currentPrice: price,
            change1D: Number.isFinite(Number(pctStr)) ? Number(pctStr) : null,
            marketCapCr: null,
            trailingPE: null,
            priceToBook: null,
            fiftyTwoWeekHigh: Number.isFinite(Number(gq?.["03. high"]))
              ? Number(gq?.["03. high"])
              : null,
            fiftyTwoWeekLow: Number.isFinite(Number(gq?.["04. low"]))
              ? Number(gq?.["04. low"])
              : null,
            fetchedAt: new Date().toISOString(),
            isLiveData: true,
            dataSource: "alphavantage_byok",
          };
        }
      }
      return null;
    },
  },

  financialdatasets: {
    id: "financialdatasets",
    async fetchQuote(ticker, apiKey, preferredExchange) {
      const res = await fetch(
        `https://api.financialdatasets.ai/prices/snapshot/?ticker=${encodeURIComponent(ticker)}`,
        { headers: { "X-API-KEY": apiKey }, signal: AbortSignal.timeout(6000) },
      );
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as {
        snapshot?: Record<string, unknown>;
      } | null;
      const snap = data?.snapshot;
      const price = Number(snap?.price);
      if (!Number.isFinite(price) || price <= 0) return null;
      return {
        ticker,
        exchange: preferredExchange === "BSE" ? "BSE" : "NSE",
        currentPrice: price,
        change1D: Number.isFinite(Number(snap?.day_change_percent))
          ? Number(snap?.day_change_percent)
          : null,
        marketCapCr: toCr(snap?.market_cap),
        trailingPE: null,
        priceToBook: null,
        fiftyTwoWeekHigh: null,
        fiftyTwoWeekLow: null,
        fetchedAt: new Date().toISOString(),
        isLiveData: true,
        dataSource: "financialdatasets_byok",
      };
    },
  },

  kite: {
    id: "kite",
    async fetchQuote(ticker, apiKey, preferredExchange) {
      const exch = preferredExchange === "BSE" ? "BSE" : "NSE";
      const instrument = `${exch}:${ticker}`;
      const res = await fetch(
        `https://api.kite.trade/quote?i=${encodeURIComponent(instrument)}`,
        {
          headers: {
            "X-Kite-Version": "3",
            Authorization: `token ${apiKey}`,
          },
          signal: AbortSignal.timeout(6000),
        },
      );
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as {
        data?: Record<string, Record<string, unknown>>;
      } | null;
      const item = data?.data?.[instrument];
      const price = Number(item?.last_price);
      if (!Number.isFinite(price) || price <= 0) return null;
      const ohlc = (item?.ohlc as Record<string, unknown> | undefined) || {};
      const prevClose = Number(ohlc.close);
      const change1D =
        Number.isFinite(prevClose) && prevClose > 0
          ? Number((((price - prevClose) / prevClose) * 100).toFixed(2))
          : null;
      return {
        ticker,
        exchange: exch,
        currentPrice: price,
        change1D,
        marketCapCr: null,
        trailingPE: null,
        priceToBook: null,
        fiftyTwoWeekHigh: null,
        fiftyTwoWeekLow: null,
        fetchedAt: new Date().toISOString(),
        isLiveData: true,
        dataSource: "kite_byok",
      };
    },
  },
};

export async function getOrgActiveDataSource(orgId?: string | null): Promise<string> {
  if (!orgId) return "gov_official";
  try {
    const saved = await getDecryptedApiKey(orgId, ACTIVE_DATA_SOURCE_KEY);
    const validIds = new Set(FINANCIAL_DATASET_PROVIDERS.map((p) => p.id));
    if (saved && validIds.has(saved)) {
      return saved;
    }
  } catch {
    // Fall back to default free official feeds
  }
  return "gov_official";
}

export async function fetchQuoteWithActiveProvider(params: {
  orgId?: string | null;
  ticker: string;
  preferredExchange?: "NSE" | "BSE";
}): Promise<CachedQuote | null> {
  const activeId = await getOrgActiveDataSource(params.orgId);
  if (!params.orgId || activeId === "gov_official") {
    return null;
  }

  const adapter = DATA_PROVIDER_ADAPTERS[activeId];
  if (!adapter) return null;

  const apiKey = await getDecryptedApiKey(params.orgId, activeId);
  if (!apiKey) return null;

  try {
    return await adapter.fetchQuote(params.ticker, apiKey, params.preferredExchange);
  } catch (err) {
    console.warn(
      `[DataProviderRegistry] ${activeId} quote failed for ${params.ticker}:`,
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}
