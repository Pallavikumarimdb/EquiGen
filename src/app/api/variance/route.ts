import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { calculateVariance } from "@/lib/variance/variance-calculator";
import type { VarianceCalculationInput } from "@/lib/variance/types";

/**
 * GET /api/variance?ticker=XYZ
 *
 * Returns computed earnings variances for the requesting tenant.
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const ticker = req.nextUrl.searchParams.get("ticker");

  try {
    const variances = await prisma.earningsVariance.findMany({
      where: {
        orgId: session.orgId,
        ...(ticker ? { ticker: ticker.toUpperCase() } : {}),
      },
      include: {
        forecast: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ variances });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[GET /api/variance] Error:", msg);
    return NextResponse.json({ error: "Failed to fetch variances" }, { status: 500 });
  }
}

/**
 * POST /api/variance
 *
 * Runs deterministic variance calculation between actual results and the analyst model (W4-2).
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const { ticker, fiscalQuarter, actuals, forecastOverride, marketEventId } = body;

    if (!ticker || !fiscalQuarter || !actuals) {
      return NextResponse.json(
        { error: "Missing required fields: ticker, fiscalQuarter, actuals" },
        { status: 400 },
      );
    }

    const cleanTicker = ticker.trim().toUpperCase().replace(/\.(BO|NS)$/, "");

    // 1. Fetch saved forecast for this ticker + quarter
    let forecast = await prisma.quarterlyForecast.findUnique({
      where: {
        orgId_ticker_fiscalQuarter: {
          orgId: session.orgId,
          ticker: cleanTicker,
          fiscalQuarter: fiscalQuarter.trim(),
        },
      },
    });

    // If no saved forecast but caller passed forecastOverride, use it
    if (!forecast && forecastOverride) {
      forecast = await prisma.quarterlyForecast.create({
        data: {
          orgId: session.orgId,
          ticker: cleanTicker,
          fiscalQuarter: fiscalQuarter.trim(),
          revenueEstimateCr: Number(forecastOverride.revenueEstimateCr),
          patEstimateCr: Number(forecastOverride.patEstimateCr),
          ebitdaEstimateCr: forecastOverride.ebitdaEstimateCr ? Number(forecastOverride.ebitdaEstimateCr) : null,
          epsEstimate: forecastOverride.epsEstimate ? Number(forecastOverride.epsEstimate) : null,
          createdBy: session.userId,
        },
      });
    }

    if (!forecast) {
      return NextResponse.json(
        {
          error: `No model forecast found for ${cleanTicker} (${fiscalQuarter}). Please add forecast estimates first or provide forecastOverride.`,
        },
        { status: 404 },
      );
    }

    // 2. Deterministic variance calculation
    const calcInput: VarianceCalculationInput = {
      ticker: cleanTicker,
      fiscalQuarter: fiscalQuarter.trim(),
      actuals: {
        revenueCr: actuals.revenueCr ?? null,
        ebitdaCr: actuals.ebitdaCr ?? null,
        operatingProfitCr: actuals.operatingProfitCr ?? null,
        patCr: actuals.patCr ?? null,
        eps: actuals.eps ?? null,
        netInterestIncomeCr: actuals.netInterestIncomeCr ?? null,
        sourcePdfUrl: actuals.sourcePdfUrl,
        filingPageRef: actuals.filingPageRef,
      },
      forecast: {
        revenueEstimateCr: forecast.revenueEstimateCr,
        ebitdaEstimateCr: forecast.ebitdaEstimateCr,
        operatingProfitEstimateCr: forecast.operatingProfitEstimateCr,
        patEstimateCr: forecast.patEstimateCr,
        epsEstimate: forecast.epsEstimate,
        netInterestIncomeEstimateCr: forecast.netInterestIncomeEstimateCr,
      },
    };

    const calculated = calculateVariance(calcInput);

    // 3. Persist to database
    const saved = await prisma.earningsVariance.create({
      data: {
        orgId: session.orgId,
        forecastId: forecast.id,
        marketEventId: marketEventId || null,
        ticker: cleanTicker,
        fiscalQuarter: fiscalQuarter.trim(),
        actualRevenueCr: calculated.revenue.actual,
        estimatedRevenueCr: calculated.revenue.estimate,
        revenueDeltaCr: calculated.revenue.delta,
        revenueVariancePct: calculated.revenue.variancePct,
        revenueVerdict: calculated.revenue.verdict,

        actualPatCr: calculated.pat.actual,
        estimatedPatCr: calculated.pat.estimate,
        patDeltaCr: calculated.pat.delta,
        patVariancePct: calculated.pat.variancePct,
        patVerdict: calculated.pat.verdict,

        actualEbitdaCr: calculated.ebitda?.actual ?? null,
        estimatedEbitdaCr: calculated.ebitda?.estimate ?? null,
        ebitdaVariancePct: calculated.ebitda?.variancePct ?? null,
        ebitdaVerdict: calculated.ebitda?.verdict ?? null,

        actualEps: calculated.eps?.actual ?? null,
        estimatedEps: calculated.eps?.estimate ?? null,
        epsVariancePct: calculated.eps?.variancePct ?? null,
        epsVerdict: calculated.eps?.verdict ?? null,

        overallVerdict: calculated.overallVerdict,
        sourcePdfUrl: calculated.sourcePdfUrl || null,
        filingPageRef: calculated.filingPageRef || null,
        arithmeticAudit: calculated.arithmeticAudit as unknown as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({
      success: true,
      variance: saved,
      details: calculated,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[POST /api/variance] Error:", msg);
    return NextResponse.json({ error: "Failed to calculate and persist variance" }, { status: 500 });
  }
}
