import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

/**
 * GET /api/forecast?ticker=XYZ
 *
 * Returns quarterly model forecasts saved by the calling organization.
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const ticker = req.nextUrl.searchParams.get("ticker");

  try {
    const forecasts = await prisma.quarterlyForecast.findMany({
      where: {
        orgId: session.orgId,
        ...(ticker ? { ticker: ticker.toUpperCase() } : {}),
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ forecasts });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[GET /api/forecast] Error:", msg);
    return NextResponse.json({ error: "Failed to fetch forecasts" }, { status: 500 });
  }
}

/**
 * POST /api/forecast
 *
 * Upserts a quarterly forecast for a ticker (W4-1).
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const {
      ticker,
      fiscalQuarter,
      periodEnded,
      revenueEstimateCr,
      ebitdaEstimateCr,
      operatingProfitEstimateCr,
      patEstimateCr,
      epsEstimate,
      netInterestIncomeEstimateCr,
      gnpaEstimatePercent,
      reportId,
    } = body;

    if (!ticker || !fiscalQuarter || revenueEstimateCr === undefined || patEstimateCr === undefined) {
      return NextResponse.json(
        { error: "Missing required fields: ticker, fiscalQuarter, revenueEstimateCr, patEstimateCr" },
        { status: 400 },
      );
    }

    const cleanTicker = ticker.trim().toUpperCase().replace(/\.(BO|NS)$/, "");

    const forecast = await prisma.quarterlyForecast.upsert({
      where: {
        orgId_ticker_fiscalQuarter: {
          orgId: session.orgId,
          ticker: cleanTicker,
          fiscalQuarter: fiscalQuarter.trim(),
        },
      },
      create: {
        orgId: session.orgId,
        ticker: cleanTicker,
        fiscalQuarter: fiscalQuarter.trim(),
        periodEnded: periodEnded ? new Date(periodEnded) : null,
        revenueEstimateCr: Number(revenueEstimateCr),
        ebitdaEstimateCr: ebitdaEstimateCr !== undefined ? Number(ebitdaEstimateCr) : null,
        operatingProfitEstimateCr: operatingProfitEstimateCr !== undefined ? Number(operatingProfitEstimateCr) : null,
        patEstimateCr: Number(patEstimateCr),
        epsEstimate: epsEstimate !== undefined ? Number(epsEstimate) : null,
        netInterestIncomeEstimateCr: netInterestIncomeEstimateCr !== undefined ? Number(netInterestIncomeEstimateCr) : null,
        gnpaEstimatePercent: gnpaEstimatePercent !== undefined ? Number(gnpaEstimatePercent) : null,
        reportId: reportId || null,
        createdBy: session.userId,
      },
      update: {
        revenueEstimateCr: Number(revenueEstimateCr),
        ebitdaEstimateCr: ebitdaEstimateCr !== undefined ? Number(ebitdaEstimateCr) : null,
        operatingProfitEstimateCr: operatingProfitEstimateCr !== undefined ? Number(operatingProfitEstimateCr) : null,
        patEstimateCr: Number(patEstimateCr),
        epsEstimate: epsEstimate !== undefined ? Number(epsEstimate) : null,
        netInterestIncomeEstimateCr: netInterestIncomeEstimateCr !== undefined ? Number(netInterestIncomeEstimateCr) : null,
        gnpaEstimatePercent: gnpaEstimatePercent !== undefined ? Number(gnpaEstimatePercent) : null,
        reportId: reportId || null,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true, forecast });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[POST /api/forecast] Error:", msg);
    return NextResponse.json({ error: "Failed to persist forecast" }, { status: 500 });
  }
}
