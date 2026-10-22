import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

/**
 * GET /api/audit/estimate-changes?ticker=XYZ (Week 6: W6-4)
 *
 * Retrieves historical estimate changes and approval audit log for an organization.
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const ticker = req.nextUrl.searchParams.get("ticker");

  try {
    const estimateChanges = await prisma.estimateChange.findMany({
      where: {
        orgId: session.orgId,
        ...(ticker ? { ticker: ticker.toUpperCase() } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ estimateChanges });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[GET /api/audit/estimate-changes] Error:", msg);
    return NextResponse.json({ error: "Failed to fetch estimate changes" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
