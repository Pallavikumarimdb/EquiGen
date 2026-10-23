import { NextRequest, NextResponse } from "next/server";
import { fetchYahooFinancials } from "@/lib/ai/tools/yahoo-financials-tool";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

export const dynamic = "force-dynamic";

/**
 * GET /api/market/quote
 * Fetches real-time price, 1D change, market cap, and valuation multiples
 * for an Indian equity on NSE or BSE without running heavy AI swarms.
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

    // Single ticker path for 100% backward compatibility
    if (tickerList.length === 1 && !searchParams.get("tickers")) {
      const cleanTicker = tickerList[0];
      const fin = await fetchYahooFinancials(cleanTicker, { exchange });

      return NextResponse.json(
        {
          ticker: cleanTicker,
          exchange: fin.exchange || exchange || "NSE",
          currentPrice: fin.currentPrice,
          change1D: fin.change1D,
          marketCapCr: fin.marketCapCr,
          trailingPE: fin.trailingPE,
          priceToBook:
            fin.bookValuePerShare && fin.currentPrice && fin.bookValuePerShare > 0
              ? Math.round((fin.currentPrice / fin.bookValuePerShare) * 100) / 100
              : null,
          fiftyTwoWeekHigh: fin.fiftyTwoWeekHigh,
          fiftyTwoWeekLow: fin.fiftyTwoWeekLow,
          fetchedAt: fin.fetchedAt || new Date().toISOString(),
          isLiveData: fin.isLiveData === true,
          dataSource: fin.dataSource || "live_exchange",
        },
        {
          status: 200,
          headers: {
            "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
          },
        }
      );
    }

    // Batch tickers path
    const quoteResults = await Promise.allSettled(
      tickerList.map(async (t: string) => {
        const fin = await fetchYahooFinancials(t, { exchange });
        return {
          ticker: t,
          exchange: fin.exchange || exchange || "NSE",
          currentPrice: fin.currentPrice,
          change1D: fin.change1D,
          marketCapCr: fin.marketCapCr,
          trailingPE: fin.trailingPE,
          priceToBook:
            fin.bookValuePerShare && fin.currentPrice && fin.bookValuePerShare > 0
              ? Math.round((fin.currentPrice / fin.bookValuePerShare) * 100) / 100
              : null,
          fiftyTwoWeekHigh: fin.fiftyTwoWeekHigh,
          fiftyTwoWeekLow: fin.fiftyTwoWeekLow,
          isLiveData: fin.isLiveData === true,
        };
      })
    );

    const quotes: Record<string, unknown> = {};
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
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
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
