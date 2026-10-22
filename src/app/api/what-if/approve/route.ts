import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

export interface ApproveEstimateChangeRequest {
  ticker: string;
  reportId?: string;
  triggerEvent: "quarterly_earnings_variance" | "analyst_what_if" | "bse_announcement" | "thesis_drift";
  marketEventId?: string;
  oldDrivers: Record<string, unknown>;
  newDrivers: Record<string, unknown>;
  driverDeltas?: Record<string, unknown>;
  oldTargetPrice?: number;
  newTargetPrice?: number;
  valuationEngine: "three_statement_dcf" | "banking_residual_income" | "banking_pb_roe";
  notes?: string;
}

/**
 * POST /api/what-if/approve (Week 6: W6-3)
 *
 * Stores an approved estimate change with trigger event, old & new drivers, approver,
 * and timestamp in both the EstimateChange table and AuditLog.
 * Analyst approves explicitly; nothing is applied automatically.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = (await req.json()) as ApproveEstimateChangeRequest;
    const {
      ticker,
      reportId,
      triggerEvent,
      marketEventId,
      oldDrivers,
      newDrivers,
      driverDeltas,
      oldTargetPrice,
      newTargetPrice,
      valuationEngine,
      notes,
    } = body;

    if (!ticker || !triggerEvent || !oldDrivers || !newDrivers || !valuationEngine) {
      return NextResponse.json(
        { error: "ticker, triggerEvent, oldDrivers, newDrivers, and valuationEngine are required" },
        { status: 400 }
      );
    }

    const targetPriceDelta =
      oldTargetPrice != null && newTargetPrice != null
        ? Number((newTargetPrice - oldTargetPrice).toFixed(2))
        : null;

    const targetPriceChangePct =
      oldTargetPrice != null && newTargetPrice != null && oldTargetPrice !== 0
        ? Number((((newTargetPrice - oldTargetPrice) / oldTargetPrice) * 100).toFixed(2))
        : null;

    const approverIdentity = session.userId || "authorized_analyst";

    if (reportId) {
      const report = await prisma.reportHistory.findUnique({
        where: { id: reportId },
      });
      if (report && report.orgId && report.orgId !== session.orgId && !session.isPlatformOperator) {
        return NextResponse.json({ error: "Forbidden: Report belongs to another organization" }, { status: 403 });
      }
    }

    // 1. Create durable EstimateChange record
    const estimateChange = await prisma.estimateChange.create({
      data: {
        orgId: session.orgId,
        ticker: ticker.toUpperCase(),
        reportId: reportId ?? null,
        triggerEvent,
        marketEventId: marketEventId ?? null,
        oldDrivers: oldDrivers as object,
        newDrivers: newDrivers as object,
        driverDeltas: (driverDeltas ?? {}) as object,
        oldTargetPrice: oldTargetPrice ?? null,
        newTargetPrice: newTargetPrice ?? null,
        targetPriceDelta,
        targetPriceChangePct,
        valuationEngine,
        approvedBy: approverIdentity,
        notes: notes ?? null,
      },
    });

    // 2. Write immutable AuditLog entry (W6-3)
    await prisma.auditLog.create({
      data: {
        reportId: reportId ?? `ticker_${ticker.toUpperCase()}`,
        userId: session.userId,
        actorType: "human",
        action: "estimate_change",
        fromState: oldTargetPrice != null ? `TP:₹${oldTargetPrice}` : "baseline",
        toState: newTargetPrice != null ? `TP:₹${newTargetPrice}` : "revised",
        metadata: {
          ticker: ticker.toUpperCase(),
          triggerEvent,
          estimateChangeId: estimateChange.id,
          targetPriceDelta,
          targetPriceChangePct,
          valuationEngine,
          driverDeltas: driverDeltas ?? {},
          notes: notes ?? null,
          approvedAt: new Date().toISOString(),
          approvedBy: approverIdentity,
        } as never,
      },
    });

    return NextResponse.json({ success: true, estimateChange }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[POST /api/what-if/approve] Error recording estimate change:", msg);
    return NextResponse.json({ error: "Failed to record estimate change" }, { status: 500 });
  }
}
