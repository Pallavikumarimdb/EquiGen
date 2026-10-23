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
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;

  try {
    const { searchParams } = new URL(req.url);
    const rawTicker = searchParams.get("ticker");

    if (!rawTicker) {
      return NextResponse.json(
        { error: "Query parameter 'ticker' is required." },
        { status: 400 }
      );
    }

    const cleanTicker = rawTicker.trim().toUpperCase();
    const rawExchange = searchParams.get("exchange") || searchParams.get("preferredExchange");
    const exchange = rawExchange === "BSE" || rawExchange === "NSE" ? rawExchange : undefined;

    const fin = await fetchYahooFinancials(cleanTicker, { exchange });

    return NextResponse.json(
      {
        ticker: cleanTicker,
        exchange: fin.exchange || exchange || "NSE",
        currentPrice: fin.currentPrice,
        change1D: fin.change1D,
        marketCapCr: fin.marketCapCr,
        trailingPE: fin.trailingPE,
        priceToBook: fin.bookValuePerShare && fin.currentPrice && fin.bookValuePerShare > 0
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
  } catch (error) {
    console.error("[MarketQuoteAPI] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch live market quote." },
      { status: 500 }
    );
  }
}
