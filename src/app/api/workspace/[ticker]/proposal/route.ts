import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

interface RouteContext {
  params: Promise<{ ticker: string }>;
}

/**
 * POST /api/workspace/[ticker]/proposal
 *
 * Submits an AI Copilot or Swarm model change proposal.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const { ticker: rawTicker } = await context.params;
  const ticker = rawTicker.trim().toUpperCase();

  try {
    const body = await req.json();
    const {
      cellId,
      metric,
      sheet = "Assumptions",
      oldValue,
      newValue,
      delta,
      reason,
      citation,
      source = "copilot",
    } = body;

    if (!cellId || !metric || oldValue == null || newValue == null) {
      return NextResponse.json(
        { error: "cellId, metric, oldValue, and newValue are required" },
        { status: 400 }
      );
    }

    // Ensure workspace exists
    let workspace = await prisma.companyWorkspace.findUnique({
      where: {
        orgId_ticker: {
          orgId: session.orgId,
          ticker,
        },
      },
    });

    if (!workspace) {
      workspace = await prisma.companyWorkspace.create({
        data: {
          orgId: session.orgId,
          ticker,
          companyName: `${ticker} Limited`,
          currentVersion: "v1",
        },
      });
    }

    const proposal = await prisma.workspaceProposal.create({
      data: {
        workspaceId: workspace.id,
        source,
        title: `Revision: ${metric}`,
        cellId,
        metric,
        sheet,
        oldValue: String(oldValue),
        newValue: String(newValue),
        delta: delta || null,
        reason: reason || null,
        citation: citation || null,
        status: "pending",
      },
    });

    return NextResponse.json({ success: true, proposal }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[POST /api/workspace/${ticker}/proposal] Error:`, msg);
    return NextResponse.json({ error: "Failed to submit proposal" }, { status: 500 });
  }
}

/**
 * PATCH /api/workspace/[ticker]/proposal
 *
 * Reviews (approves or rejects) a pending proposal.
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const { ticker: rawTicker } = await context.params;
  const ticker = rawTicker.trim().toUpperCase();

  try {
    const body = await req.json();
    const { proposalId, status } = body;

    if (!proposalId || !status || (status !== "approved" && status !== "rejected")) {
      return NextResponse.json(
        { error: "proposalId and status ('approved' | 'rejected') are required" },
        { status: 400 }
      );
    }

    const proposal = await prisma.workspaceProposal.findUnique({
      where: { id: proposalId },
      include: { workspace: true },
    });

    if (!proposal || proposal.workspace.orgId !== session.orgId) {
      return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
    }

    const updated = await prisma.workspaceProposal.update({
      where: { id: proposalId },
      data: {
        status,
        reviewedBy: session.name,
        reviewedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true, proposal: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[PATCH /api/workspace/${ticker}/proposal] Error:`, msg);
    return NextResponse.json({ error: "Failed to review proposal" }, { status: 500 });
  }
}

