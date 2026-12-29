import { NextRequest, NextResponse } from "next/server";
import { fetchNseLiveQuote } from "@/lib/ai/tools/nse-quote-tool";
import { fetchBseCompanyFinancials } from "@/lib/ai/tools/bse-financial-data-tool";
import { fetchYahooFinancials } from "@/lib/ai/tools/yahoo-financials-tool";
import { fetchQuoteWithActiveProvider } from "@/lib/market-data/provider-registry";
import { requireTenantSession, isTenantFailure } from "@/lib/utils/tenant";
import { rateLimit } from "@/lib/utils/rate-limit";
import {
  getCachedOrFetchQuote,
  getMarketTtls,
  invalidateQuoteCache,
  CachedQuote,
} from "@/lib/market-data/quote-cache";

export const dynamic = "force-dynamic";

export type QuoteItem = CachedQuote;

/**
 * Resolves a live quote preferring direct official Indian exchange endpoints (NSE & BSE).
 */
async function resolveLiveQuote(
  cleanTicker: string,
  preferredExchange?: "NSE" | "BSE",
  orgId?: string | null,
): Promise<QuoteItem> {
  // 0. If the tenant configured a BYOK Financial Data Provider, try it first
  if (orgId) {
    const byokQuote = await fetchQuoteWithActiveProvider({
      orgId,
      ticker: cleanTicker,
      preferredExchange,
    });
    if (byokQuote) {
      return byokQuote;
    }
  }

  // 1. Direct Official NSE India API (Primary for Indian Large & Mid-caps)
  if (preferredExchange !== "BSE") {
    try {
      const nse = await fetchNseLiveQuote(cleanTicker);
      if (nse && typeof nse.currentPrice === "number" && nse.currentPrice > 0) {
        return {
          ticker: cleanTicker,
          exchange: "NSE",
          currentPrice: nse.currentPrice,
          change1D: nse.change1D,
          marketCapCr: nse.marketCapCr,
          trailingPE: null,
          priceToBook: null,
          fiftyTwoWeekHigh: nse.fiftyTwoWeekHigh,
          fiftyTwoWeekLow: nse.fiftyTwoWeekLow,
          fetchedAt: nse.fetchedAt,
          isLiveData: true,
          dataSource: "nse_direct",
        };
      }
    } catch (err) {
      console.warn(`[MarketQuoteAPI] Direct NSE quote failed for ${cleanTicker}:`, err instanceof Error ? err.message : String(err));
    }
  }

  // 2. Direct Official BSE India API (Primary for BSE-only / secondary for dual-listed)
  try {
    const bse = await fetchBseCompanyFinancials(cleanTicker);
    if (bse && typeof bse.currentPrice === "number" && bse.currentPrice > 0) {
      return {
        ticker: cleanTicker,
        exchange: "BSE",
        currentPrice: bse.currentPrice,
        change1D: null,
        marketCapCr: bse.marketCapCr,
        trailingPE: bse.peRatio ?? null,
        priceToBook: bse.pbRatio ?? null,
        fiftyTwoWeekHigh: bse.high52W ?? null,
        fiftyTwoWeekLow: bse.low52W ?? null,
        fetchedAt: new Date().toISOString(),
        isLiveData: true,
        dataSource: "bse_direct",
      };
    }
  } catch (err) {
    console.warn(`[MarketQuoteAPI] Direct BSE quote failed for ${cleanTicker}:`, err instanceof Error ? err.message : String(err));
  }

  // 3. Fallback: Yahoo Finance Gateway
  const fin = await fetchYahooFinancials(cleanTicker, { exchange: preferredExchange });
  return {
    ticker: cleanTicker,
    exchange: fin.exchange || preferredExchange || "NSE",
    currentPrice: fin.currentPrice ?? null,
    change1D: fin.change1D ?? null,
    marketCapCr: fin.marketCapCr ?? null,
    trailingPE: fin.trailingPE ?? null,
    priceToBook:
      fin.bookValuePerShare && fin.currentPrice && fin.bookValuePerShare > 0
        ? Math.round((fin.currentPrice / fin.bookValuePerShare) * 100) / 100
        : null,
    fiftyTwoWeekHigh: fin.fiftyTwoWeekHigh ?? null,
    fiftyTwoWeekLow: fin.fiftyTwoWeekLow ?? null,
    fetchedAt: fin.fetchedAt || new Date().toISOString(),
    isLiveData: fin.isLiveData === true,
    dataSource: fin.dataSource || "live_exchange",
  };
}

/**
 * GET /api/market/quote
 * Fetches real-time price, 1D change, market cap, and valuation multiples
 * directly from NSE India or BSE India with in-memory caching and coalescing.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawTickers = searchParams.get("tickers") || searchParams.get("ticker");

    if (!rawTickers) {
      return NextResponse.json(
        { error: "Query parameter 'ticker' or 'tickers' is required." },
        { status: 400 }
      );
    }

    const tickerList = rawTickers
      .split(",")
      .map((t: string) => t.trim().toUpperCase())
      .filter(Boolean);

    if (tickerList.length === 0) {
      return NextResponse.json(
        { error: "No valid tickers provided." },
        { status: 400 }
      );
    }

    const rawExchange = searchParams.get("exchange") || searchParams.get("preferredExchange");
    const exchange = rawExchange === "BSE" || rawExchange === "NSE" ? rawExchange : undefined;
    const requestedRefresh = searchParams.get("refresh") === "true";

    // Never trust raw x-org-id on this middleware-exempt route: verify session JWT.
    const sessionRes = await requireTenantSession(req);
    const orgId = !isTenantFailure(sessionRes) ? sessionRes.orgId : null;
    const cacheScope = orgId || "public";

    const { cacheControlHeader } = getMarketTtls();

    // Only authenticated sessions may force-invalidate cache, subject to rate limiting.
    if (requestedRefresh && orgId) {
      const refreshLimit = rateLimit(`quote-refresh:${orgId}`, 20, 60_000);
      if (refreshLimit.allowed) {
        for (const t of tickerList) {
          invalidateQuoteCache(t, exchange, cacheScope);
        }
      }
    }

    // Single ticker path for 100% backward compatibility
    if (tickerList.length === 1 && !searchParams.get("tickers")) {
      const cleanTicker = tickerList[0];
      const quote = await getCachedOrFetchQuote(
        cleanTicker,
        exchange,
        () => resolveLiveQuote(cleanTicker, exchange, orgId),
        cacheScope
      );

      return NextResponse.json(quote, {
        status: 200,
        headers: {
          "Cache-Control": orgId ? "private, no-store" : cacheControlHeader,
        },
      });
    }

    // Batch tickers path: uses request coalescing and cache for each ticker
    const quoteResults = await Promise.allSettled(
      tickerList.map((t: string) =>
        getCachedOrFetchQuote(
          t,
          exchange,
          () => resolveLiveQuote(t, exchange, orgId),
          cacheScope
        )
      )
    );

    const quotes: Record<string, QuoteItem> = {};
    for (const r of quoteResults) {
      if (r.status === "fulfilled" && r.value) {
        quotes[r.value.ticker] = r.value;
      }
    }

    return NextResponse.json(
      {
        quotes,
        fetchedAt: new Date().toISOString(),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": orgId ? "private, no-store" : cacheControlHeader,
        },
      }
    );
  } catch (error) {
    console.error("[MarketQuoteAPI] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch live market quote." },
      { status: 500 }
    );
  }
}
