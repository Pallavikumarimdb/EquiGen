import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { EventPollerService } from "@/lib/events/event-poller-service";

/**
 * GET /api/events
 *
 * Returns recent corporate filings and market events scoped to the requesting tenant.
 * Filters:
 * - `criticalOnly=true`: Only return critical corporate alerts (auditor exits, CEO changes, ratings, results)
 * - `ticker=XYZ`: Filter by company ticker
 * - `limit=50`: Result page size
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const url = req.nextUrl;
  const criticalOnly = url.searchParams.get("criticalOnly") === "true";
  const ticker = url.searchParams.get("ticker");
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));

  try {
    const events = await prisma.marketEvent.findMany({
      where: {
        ...(criticalOnly ? { isCritical: true } : {}),
        ...(ticker ? { ticker: ticker.toUpperCase() } : {}),
      },
      include: {
        eventStates: {
          where: { orgId: session.orgId },
          select: {
            id: true,
            isDismissed: true,
            dismissedReason: true,
            isPinnedToNote: true,
            pinnedNoteId: true,
            readAt: true,
            analystNotes: true,
          },
        },
      },
      orderBy: { filingTime: "desc" },
      take: limit,
    });

    // Flatten event with tenant state
    const formatted = events.map((ev) => {
      const state = ev.eventStates[0] || null;
      return {
        id: ev.id,
        exchange: ev.exchange,
        ticker: ev.ticker,
        bseCode: ev.bseCode,
        nseCode: ev.nseCode,
        isin: ev.isin,
        companyName: ev.companyName,
        headline: ev.headline,
        category: ev.category,
        description: ev.description,
        pdfUrl: ev.pdfUrl,
        filingTime: ev.filingTime,
        detectedTime: ev.detectedTime,
        isCritical: ev.isCritical,
        criticalCategory: ev.criticalCategory,
        verified: ev.verified,
        source: ev.source,
        state: state
          ? {
              isDismissed: state.isDismissed,
              dismissedReason: state.dismissedReason,
              isPinnedToNote: state.isPinnedToNote,
              pinnedNoteId: state.pinnedNoteId,
              readAt: state.readAt,
              analystNotes: state.analystNotes,
            }
          : {
              isDismissed: false,
              isPinnedToNote: false,
              readAt: null,
            },
      };
    });

    return NextResponse.json({
      events: formatted,
      count: formatted.length,
      tenantOrgId: session.orgId,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("[GET /api/events] Soft fallback on error:", msg);
    return NextResponse.json({
      events: [],
      count: 0,
      tenantOrgId: session.orgId,
      error: "Temporarily unavailable",
    });
  }
}

/**
 * POST /api/events
 *
 * Manually triggers an event polling cycle.
 * Restricted to authenticated users.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;

  try {
    const poller = new EventPollerService();
    const result = await poller.runIngestionCycle({ limit: 30 });

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
