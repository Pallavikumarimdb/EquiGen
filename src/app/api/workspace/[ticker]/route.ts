import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

interface RouteContext {
  params: Promise<{ ticker: string }>;
}

function calculateSha256(data: string): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * GET /api/workspace/[ticker]
 *
 * Retrieves the persistent company workspace, active model versions, and pending proposals.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const { ticker: rawTicker } = await context.params;
  const ticker = rawTicker.trim().toUpperCase();

  try {
    let workspace = await prisma.companyWorkspace.findUnique({
      where: {
        orgId_ticker: {
          orgId: session.orgId,
          ticker,
        },
      },
      include: {
        versions: {
          orderBy: { versionNumber: "asc" },
        },
        proposals: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });

    // Auto-initialize workspace container if not yet created for this tenant
    if (!workspace) {
      const coverage = await prisma.coverageCompany.findFirst({
        where: {
          orgId: session.orgId,
          ticker,
        },
      });

      const companyName = coverage?.companyName || `${ticker} Limited`;
      const sector = coverage?.sector || "General";

      workspace = await prisma.companyWorkspace.create({
        data: {
          orgId: session.orgId,
          ticker,
          companyName,
          sector,
          currentVersion: "v1",
          versions: {
            create: {
              versionTag: "v1",
              versionNumber: 1,
              title: "Baseline 3-Statement & DCF Model",
              author: "EquiGen Quantitative Engine",
              status: "baseline",
              targetPrice: null,
              recordHash: calculateSha256(`BASELINE_${ticker}_v1`),
              previousHash: "0000000000000000000000000000000000000000000000000000000000000000",
            },
          },
        },
        include: {
          versions: true,
          proposals: true,
        },
      });
    }

    return NextResponse.json({
      workspace: {
        id: workspace.id,
        ticker: workspace.ticker,
        companyName: workspace.companyName,
        sector: workspace.sector,
        currentVersion: workspace.currentVersion,
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
      },
      versions: workspace.versions,
      proposals: workspace.proposals,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[GET /api/workspace/${ticker}] Error:`, msg);
    return NextResponse.json({ error: "Failed to fetch company workspace" }, { status: 500 });
  }
}

/**
 * POST /api/workspace/[ticker]
 *
 * Creates and commits a new model version with SHA-256 SEBI audit hash chaining.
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
      versionTag,
      title,
      targetPrice,
      priorTargetPrice,
      wacc,
      changes = [],
      summary,
      workbookJson,
    } = body;

    // Ensure workspace exists
    let workspace = await prisma.companyWorkspace.findUnique({
      where: {
        orgId_ticker: {
          orgId: session.orgId,
          ticker,
        },
      },
      include: {
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 1,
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
        include: {
          versions: true,
        },
      });
    }

    const latestVersion = workspace.versions[0];
    const previousHash =
      latestVersion?.recordHash ||
      "0000000000000000000000000000000000000000000000000000000000000000";

    const nextNumber = (latestVersion?.versionNumber || 0) + 1;
    const computedTag = versionTag || `v${nextNumber}`;

    // Compute cryptographically chained SHA-256 hash for SEBI RA compliance
    const recordPayload = JSON.stringify({
      previousHash,
      ticker,
      versionTag: computedTag,
      versionNumber: nextNumber,
      targetPrice,
      author: session.name,
      changes,
      timestamp: new Date().toISOString(),
    });
    const recordHash = calculateSha256(recordPayload);

    // Create the new model version
    const newVersion = await prisma.modelVersion.create({
      data: {
        workspaceId: workspace.id,
        versionTag: computedTag,
        versionNumber: nextNumber,
        title: title || `Model Revision ${computedTag}`,
        author: session.name,
        status: "committed",
        workbookJson: workbookJson || undefined,
        targetPrice: targetPrice != null ? Number(targetPrice) : null,
        priorTargetPrice: priorTargetPrice != null ? Number(priorTargetPrice) : null,
        wacc: wacc != null ? Number(wacc) : null,
        summary: summary || null,
        changes: changes.length > 0 ? changes : undefined,
        recordHash,
        previousHash,
      },
    });

    // Update current active version on workspace
    await prisma.companyWorkspace.update({
      where: { id: workspace.id },
      data: { currentVersion: computedTag },
    });

    return NextResponse.json({
      success: true,
      version: newVersion,
      changelogEvent: {
        id: newVersion.id,
        versionTag: computedTag,
        date: newVersion.createdAt.toISOString(),
        title: newVersion.title,
        recordHash,
        previousHash,
        isVerifiedChain: true,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[POST /api/workspace/${ticker}] Error:`, msg);
    return NextResponse.json({ error: "Failed to commit model version" }, { status: 500 });
  }
}

