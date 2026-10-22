import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

/**
 * GET /api/thesis?ticker=XYZ (Week 8: W8-1, W8-3)
 *
 * Retrieves living thesis claims and historical progression for a covered company.
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const ticker = req.nextUrl.searchParams.get("ticker");

  try {
    const claims = await prisma.thesisClaim.findMany({
      where: {
        orgId: session.orgId,
        ...(ticker ? { ticker: ticker.toUpperCase() } : {}),
      },
      include: {
        history: {
          orderBy: { assessedAt: "desc" },
          take: 8,
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({ claims });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[GET /api/thesis] Error:", msg);
    return NextResponse.json({ error: "Failed to fetch thesis claims" }, { status: 500 });
  }
}

/**
 * POST /api/thesis
 *
 * Creates a new thesis claim for a company (W8-1).
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const {
      ticker,
      claim,
      driver,
      modelValue,
      breakThreshold,
      direction = "greater_than",
      sourceSection = "investment_thesis",
    } = body;

    if (!ticker || !claim || !driver || modelValue === undefined || breakThreshold === undefined) {
      return NextResponse.json(
        { error: "ticker, claim, driver, modelValue, and breakThreshold are required" },
        { status: 400 }
      );
    }

    const created = await prisma.thesisClaim.create({
      data: {
        orgId: session.orgId,
        ticker: ticker.toUpperCase(),
        claim,
        driver,
        modelValue: Number(modelValue),
        breakThreshold: Number(breakThreshold),
        direction,
        sourceSection,
        status: "intact",
      },
    });

    return NextResponse.json({ success: true, claim: created }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[POST /api/thesis] Error:", msg);
    return NextResponse.json({ error: "Failed to create thesis claim" }, { status: 500 });
  }
}
