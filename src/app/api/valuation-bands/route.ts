import { NextRequest, NextResponse } from "next/server";
import {
  buildValuationBands,
  InsufficientPriceHistoryError,
  ValuationMetric,
  LookbackPeriod,
} from "@/lib/financial-modeling/valuation-bands-engine";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { isFinancialOrBank } from "@/lib/utils/report-normalizer";

/**
 * GET /api/valuation-bands
 * Returns historical valuation multiples (P/E and EV/EBITDA) and ±1σ, ±2σ standard deviation corridors
 *
 * Fails with 422 when there is not enough REAL price history. It never substitutes a
 * synthetic series — an invented distribution would produce a chart indistinguishable
 * from real statistical analysis.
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
    if (!/^[A-Z0-9_.-]{1,15}$/.test(cleanTicker)) {
      return NextResponse.json(
        { error: "Invalid ticker format. Must be 1-15 alphanumeric characters." },
        { status: 400 }
      );
    }

    const rawMetric = searchParams.get("metric");
    const metric: ValuationMetric = rawMetric === "EV_EBITDA" ? "EV_EBITDA" : "PE";

    if (metric === "EV_EBITDA" && isFinancialOrBank(cleanTicker)) {
      return NextResponse.json(
        {
          error: "SECTOR_GATED",
          message: `EV/EBITDA valuation corridors are not assessed for ${cleanTicker}. Banks, NBFCs, and financial lenders hold deposits and borrowings as operational liabilities, making industrial Enterprise Value economically non-applicable. Use P/E multiples for this sector.`,
          ticker: cleanTicker,
          isFinancial: true,
        },
        { status: 422 }
      );
    }

    const rawLookback = searchParams.get("lookback");
    const lookback: LookbackPeriod = rawLookback === "3Y" ? "3Y" : "5Y";

    const currentPriceParam = searchParams.get("currentPrice");
    const currentMultipleParam = searchParams.get("currentMultiple");

    const currentPrice = currentPriceParam ? parseFloat(currentPriceParam) : undefined;
    const currentMultiple = currentMultipleParam ? parseFloat(currentMultipleParam) : undefined;

    const rawExchange = searchParams.get("exchange") || searchParams.get("preferredExchange");
    const exchange = rawExchange === "BSE" || rawExchange === "NSE" ? rawExchange : undefined;

    const result = await buildValuationBands({
      ticker: cleanTicker,
      metric,
      lookback,
      exchange,
      currentPrice: currentPrice && !isNaN(currentPrice) && currentPrice > 0 ? currentPrice : undefined,
      currentMultiple: currentMultiple && !isNaN(currentMultiple) && currentMultiple > 0 ? currentMultiple : undefined,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof InsufficientPriceHistoryError) {
      return NextResponse.json(
        {
          error: "INSUFFICIENT_PRICE_HISTORY",
          message: error.message,
          ticker: error.ticker,
          availableCandles: error.availableCandles,
          requiredCandles: error.requiredCandles,
        },
        { status: 422 }
      );
    }
    console.error("[ValuationBandsAPI] Error:", error);
    // SECURITY: `details: String(error)` exposed the full Prisma/pg error to the
    // caller, including query metadata. The `InsufficientPriceHistoryError` branch
    // above is a deliberate, typed exception and stays informative.
    return NextResponse.json(
      { error: "Failed to compute valuation multiples bands" },
      { status: 500 }
    );
  }
}
