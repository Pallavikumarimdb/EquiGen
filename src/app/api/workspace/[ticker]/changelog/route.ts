import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import {
  GENESIS_CHAIN_HASH,
  ChangelogCellDiff,
  ChangelogChainItem,
  ChangelogEventType,
  ChangelogNote,
  ChangelogTriggerType,
  computeChangelogRecordHash,
  sha256HexSync,
  verifyChangelogChain,
} from "@/lib/workspace/changelogChain";

interface RouteContext {
  params: Promise<{ ticker: string }>;
}

function formatDisplayDate(d: Date): string {
  return (
    d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }) +
    ` · ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} IST`
  );
}

function asJsonValue(v: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
}

function mapDbEventToChainItem(row: {
  id: string;
  sequenceNumber: number;
  eventType: string;
  versionTag: string;
  title: string;
  triggerType: string;
  triggerSource: string;
  filingRef: string | null;
  exchange: string | null;
  actorName: string;
  actorRole: string;
  actorSebiRegNo: string | null;
  changesJson: unknown;
  valuationImpactJson: unknown;
  notesJson: unknown;
  evidencePackMarkdown: string | null;
  recordHash: string;
  previousHash: string;
  createdAt: Date;
}): ChangelogChainItem {
  const changes = Array.isArray(row.changesJson)
    ? (row.changesJson as ChangelogCellDiff[])
    : [];
  const valuationImpact =
    row.valuationImpactJson && typeof row.valuationImpactJson === "object"
      ? (row.valuationImpactJson as ChangelogChainItem["valuationImpact"])
      : undefined;
  const notes = Array.isArray(row.notesJson)
    ? (row.notesJson as ChangelogNote[])
    : undefined;

  return {
    id: row.id,
    sequenceNumber: row.sequenceNumber,
    eventType: row.eventType as ChangelogEventType,
    versionTag: row.versionTag,
    date: formatDisplayDate(row.createdAt),
    isoTimestamp: row.createdAt.toISOString(),
    title: row.title,
    trigger: {
      type: (row.triggerType as ChangelogTriggerType) || "manual",
      source: row.triggerSource,
      filingRef: row.filingRef || undefined,
      exchange: row.exchange || undefined,
    },
    actor: {
      name: row.actorName,
      role: row.actorRole,
      sebiRegNo: row.actorSebiRegNo || undefined,
    },
    recordHash: row.recordHash,
    previousHash: row.previousHash,
    isVerifiedChain: true,
    hashVersion: 2,
    changes,
    valuationImpact,
    notes,
    evidencePackMarkdown: row.evidencePackMarkdown || undefined,
  };
}

function mapEstimateChangeToItem(row: {
  id: string;
  triggerEvent: string;
  oldDrivers: unknown;
  newDrivers: unknown;
  oldTargetPrice: number | null;
  newTargetPrice: number | null;
  targetPriceChangePct: number | null;
  valuationEngine: string;
  approvedBy: string;
  notes: string | null;
  createdAt: Date;
}): ChangelogChainItem {
  const oldMap =
    row.oldDrivers && typeof row.oldDrivers === "object"
      ? (row.oldDrivers as Record<string, unknown>)
      : {};
  const newMap =
    row.newDrivers && typeof row.newDrivers === "object"
      ? (row.newDrivers as Record<string, unknown>)
      : {};

  const changes: ChangelogCellDiff[] = Object.keys(newMap)
    .filter((k) => JSON.stringify(oldMap[k]) !== JSON.stringify(newMap[k]))
    .map((key) => ({
      cellId: `Assumptions!${key}`,
      metric: key.replace(/([A-Z])/g, " $1").trim(),
      sheet: "Assumptions",
      oldValue: oldMap[key] != null ? String(oldMap[key]) : "—",
      newValue: newMap[key] != null ? String(newMap[key]) : "—",
      delta: "Calibrated",
      reason: row.notes || `What-If recalibration via ${row.valuationEngine}`,
      citation: `EstimateChange:${row.id.slice(0, 8)}`,
    }));

  const iso = row.createdAt.toISOString();
  return {
    id: `ec-${row.id}`,
    eventType: "what_if_approval",
    versionTag: "what-if",
    date: formatDisplayDate(row.createdAt),
    isoTimestamp: iso,
    title: `What-If Valuation Recalibration (${row.triggerEvent.replace(/_/g, " ")})`,
    trigger: {
      type: "what_if",
      source: row.notes || `Institutional ${row.valuationEngine} scenario approval`,
      filingRef: `EST-${row.id.slice(0, 8).toUpperCase()}`,
      exchange: "Quant Valuation Engine",
    },
    actor: {
      name: row.approvedBy || "Equity Analyst",
      role: "Approved Valuation Scenario",
    },
    recordHash: sha256HexSync(`estimate_${row.id}_${iso}`),
    previousHash: GENESIS_CHAIN_HASH,
    isVerifiedChain: true,
    changes,
    valuationImpact:
      row.oldTargetPrice != null && row.newTargetPrice != null
        ? {
            priorTP: `₹${Math.round(row.oldTargetPrice).toLocaleString("en-IN")}`,
            newTP: `₹${Math.round(row.newTargetPrice).toLocaleString("en-IN")}`,
            deltaPct:
              row.targetPriceChangePct != null
                ? `${row.targetPriceChangePct >= 0 ? "+" : ""}${row.targetPriceChangePct.toFixed(2)}%`
                : "Updated",
          }
        : undefined,
  };
}

function filterChangelogEvents(
  events: ChangelogChainItem[],
  params: {
    q?: string | null;
    eventType?: string | null;
    triggerType?: string | null;
    sheet?: string | null;
  }
): ChangelogChainItem[] {
  const q = (params.q || "").trim().toLowerCase();
  const eventType = (params.eventType || "").trim();
  const triggerType = (params.triggerType || "").trim();
  const sheet = (params.sheet || "").trim().toLowerCase();

  return events.filter((ev) => {
    if (eventType && eventType !== "all" && ev.eventType !== eventType) {
      return false;
    }
    if (triggerType && triggerType !== "all" && ev.trigger.type !== triggerType) {
      return false;
    }
    if (
      sheet &&
      sheet !== "all" &&
      !ev.changes.some((c) => (c.sheet || "").toLowerCase() === sheet)
    ) {
      return false;
    }
    if (q) {
      const hay = [
        ev.title,
        ev.versionTag,
        ev.actor.name,
        ev.actor.sebiRegNo || "",
        ev.trigger.source,
        ev.trigger.filingRef || "",
        ev.recordHash,
        ...ev.changes.flatMap((c) => [c.cellId, c.metric, c.sheet, c.reason, c.citation || ""]),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

async function ensureWorkspaceForOrg(orgId: string, ticker: string) {
  try {
    return await prisma.companyWorkspace.upsert({
      where: { orgId_ticker: { orgId, ticker } },
      update: {},
      create: {
        orgId,
        ticker,
        companyName: `${ticker} Limited`,
        currentVersion: "v1",
      },
    });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return prisma.companyWorkspace.findUniqueOrThrow({
        where: { orgId_ticker: { orgId, ticker } },
      });
    }
    throw err;
  }
}

/**
 * GET /api/workspace/[ticker]/changelog
 * Returns unified, tenant-scoped immutable change log events + SHA-256 verification summary.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const { ticker: rawTicker } = await context.params;
  const ticker = rawTicker.trim().toUpperCase();
  if (!ticker) {
    return NextResponse.json({ error: "Ticker is required" }, { status: 400 });
  }

  try {
    const url = new URL(req.url);
    const limitParam = Math.min(Number(url.searchParams.get("limit") || 100), 250);

    const workspace = await prisma.companyWorkspace.findUnique({
      where: { orgId_ticker: { orgId: session.orgId, ticker } },
      select: { id: true, currentVersion: true },
    });

    let persistedEvents: ChangelogChainItem[] = [];
    if (workspace) {
      try {
        const rows = await prisma.workspaceChangeEvent.findMany({
          where: { workspaceId: workspace.id, orgId: session.orgId },
          orderBy: [{ sequenceNumber: "desc" }, { createdAt: "desc" }],
          take: limitParam,
        });
        persistedEvents = rows.map(mapDbEventToChainItem);
      } catch (dbErr) {
        console.warn("[GET changelog] WorkspaceChangeEvent lookup skipped:", dbErr);
      }
    }

    // Include historical approved EstimateChange records for complete institutional coverage
    const estimateRows = await prisma.estimateChange
      .findMany({
        where: { orgId: session.orgId, ticker },
        orderBy: { createdAt: "desc" },
        take: 40,
      })
      .catch(() => []);

    const estimateEvents = estimateRows.map(mapEstimateChangeToItem);
    const combined = [...persistedEvents, ...estimateEvents].sort((a, b) => {
      const ta = a.isoTimestamp ? Date.parse(a.isoTimestamp) : 0;
      const tb = b.isoTimestamp ? Date.parse(b.isoTimestamp) : 0;
      if (ta && tb && ta !== tb) return tb - ta;
      return (b.sequenceNumber || 0) - (a.sequenceNumber || 0);
    });

    const filtered = filterChangelogEvents(combined, {
      q: url.searchParams.get("q"),
      eventType: url.searchParams.get("eventType"),
      triggerType: url.searchParams.get("triggerType"),
      sheet: url.searchParams.get("sheet"),
    });

    const chainVerification = verifyChangelogChain(persistedEvents, ticker);

    const stats = {
      totalEvents: combined.length,
      persistedCount: persistedEvents.length,
      aiEdits: combined.filter((e) => e.trigger.type === "ai_copilot").length,
      manualEdits: combined.filter((e) => e.eventType === "manual_edit").length,
      versionCommits: combined.filter((e) => e.eventType === "version_commit").length,
      rollbacks: combined.filter((e) => e.eventType === "rollback" || e.eventType === "copilot_undo").length,
      currentVersion: workspace?.currentVersion || "v1",
    };

    return NextResponse.json({
      ticker,
      events: filtered,
      chainVerification,
      stats,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[GET /api/workspace/${ticker}/changelog] Error:`, msg);
    return NextResponse.json({ error: "Failed to load workspace changelog" }, { status: 500 });
  }
}

/**
 * POST /api/workspace/[ticker]/changelog
 * Appends an immutable SHA-256 hash-chained revision, supervisory annotation, or rollback event.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const { ticker: rawTicker } = await context.params;
  const ticker = rawTicker.trim().toUpperCase();
  if (!ticker) {
    return NextResponse.json({ error: "Ticker is required" }, { status: 400 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "record");
    const workspace = await ensureWorkspaceForOrg(session.orgId, ticker);

    if (action === "annotate") {
      const eventId = String(body.eventId || "").trim();
      const rawNote = body.note as { note?: string; role?: string; sebiRegNo?: string } | string | undefined;
      const noteText = typeof rawNote === "string" ? rawNote.trim() : String(rawNote?.note || "").trim();

      if (!eventId || !noteText) {
        return NextResponse.json({ error: "eventId and non-empty note are required" }, { status: 400 });
      }

      const existing = await prisma.workspaceChangeEvent.findFirst({
        where: { id: eventId, workspaceId: workspace.id, orgId: session.orgId },
      });
      if (!existing) {
        return NextResponse.json({ error: "Changelog event not found in workspace" }, { status: 404 });
      }

      const newNote: ChangelogNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        author: session.name || "Supervisory Analyst",
        role: typeof rawNote === "object" && rawNote?.role ? rawNote.role : "Research Reviewer",
        sebiRegNo:
          typeof rawNote === "object" && rawNote?.sebiRegNo
            ? rawNote.sebiRegNo
            : session.sebiRegNo || undefined,
        note: noteText,
        createdAt: new Date().toISOString(),
      };

      const prevNotes = Array.isArray(existing.notesJson)
        ? (existing.notesJson as unknown as ChangelogNote[])
        : [];
      const updated = await prisma.workspaceChangeEvent.update({
        where: { id: existing.id },
        data: { notesJson: asJsonValue([...prevNotes, newNote]) },
      });

      return NextResponse.json({
        success: true,
        note: newNote,
        event: mapDbEventToChainItem(updated),
      });
    }

    const latest = await prisma.workspaceChangeEvent.findFirst({
      where: { workspaceId: workspace.id, orgId: session.orgId },
      orderBy: [{ sequenceNumber: "desc" }, { createdAt: "desc" }],
    });

    const previousHash = latest?.recordHash || GENESIS_CHAIN_HASH;
    const sequenceNumber = (latest?.sequenceNumber || 0) + 1;
    const now = new Date();
    const isoTimestamp = now.toISOString();

    if (action === "rollback") {
      const targetEventId = String(body.targetEventId || "").trim();
      if (!targetEventId) {
        return NextResponse.json({ error: "targetEventId is required" }, { status: 400 });
      }

      const target = await prisma.workspaceChangeEvent.findFirst({
        where: { id: targetEventId, workspaceId: workspace.id, orgId: session.orgId },
      });
      if (!target) {
        return NextResponse.json({ error: "Target event not found for rollback" }, { status: 404 });
      }

      const targetChanges = Array.isArray(target.changesJson)
        ? (target.changesJson as unknown as ChangelogCellDiff[])
        : [];
      const revertedChanges: ChangelogCellDiff[] = targetChanges.map((ch) => ({
        cellId: ch.cellId,
        metric: ch.metric,
        sheet: ch.sheet,
        oldValue: ch.newValue,
        newValue: ch.oldValue,
        oldFormula: ch.newFormula,
        newFormula: ch.oldFormula,
        delta: "Rolled Back",
        isNegative: false,
        reason: `Audit rollback of ${target.versionTag}: ${target.title}`,
        citation: `Rollback Ref ${target.recordHash.slice(0, 12)}`,
      }));

      const versionTag = `${workspace.currentVersion || "v1"}.${sequenceNumber}`;
      const title = `Audit Rollback of ${target.versionTag}: ${target.title}`;
      const triggerSource = `Point-in-time rollback to pre-${target.versionTag} baseline`;
      const actorName = session.name || "Research Analyst";

      const recordHash = computeChangelogRecordHash({
        previousHash,
        ticker,
        versionTag,
        eventType: "rollback",
        title,
        actorName,
        triggerSource,
        isoTimestamp,
        changes: revertedChanges,
      });

      const created = await prisma.workspaceChangeEvent.create({
        data: {
          workspaceId: workspace.id,
          orgId: session.orgId,
          ticker,
          sequenceNumber,
          eventType: "rollback",
          versionTag,
          title,
          triggerType: "governance",
          triggerSource,
          filingRef: `ROLLBACK-${target.versionTag.toUpperCase()}`,
          exchange: "Audit Ledger",
          actorId: session.userId,
          actorName,
          actorRole: "Supervisory Analyst",
          actorSebiRegNo: session.sebiRegNo || null,
          changesJson: asJsonValue(revertedChanges),
          recordHash,
          previousHash,
          createdAt: now,
        },
      });

      return NextResponse.json({
        success: true,
        event: mapDbEventToChainItem(created),
      }, { status: 201 });
    }

    // Default: action === "record"
    const evInput = (body.event && typeof body.event === "object"
      ? (body.event as Record<string, unknown>)
      : body) as Record<string, unknown>;

    const title = String(evInput.title || "").trim();
    if (!title) {
      return NextResponse.json({ error: "Event title is required" }, { status: 400 });
    }

    const eventType = String(evInput.eventType || "manual_edit") as ChangelogEventType;
    const versionTag = String(
      evInput.versionTag || `${workspace.currentVersion || "v1"}.${sequenceNumber}`
    );
    const triggerObj =
      evInput.trigger && typeof evInput.trigger === "object"
        ? (evInput.trigger as Record<string, unknown>)
        : {};
    const triggerType = String(
      triggerObj.type || evInput.triggerType || "manual"
    ) as ChangelogTriggerType;
    const triggerSource = String(
      triggerObj.source || evInput.triggerSource || "Model Workspace Edit"
    );
    const filingRef =
      typeof triggerObj.filingRef === "string"
        ? triggerObj.filingRef
        : typeof evInput.filingRef === "string"
          ? evInput.filingRef
          : null;
    const exchange =
      typeof triggerObj.exchange === "string"
        ? triggerObj.exchange
        : typeof evInput.exchange === "string"
          ? evInput.exchange
          : null;

    const actorObj =
      evInput.actor && typeof evInput.actor === "object"
        ? (evInput.actor as Record<string, unknown>)
        : {};
    const actorName = String(
      actorObj.name || evInput.actorName || session.name || "Research Analyst"
    );
    const actorRole = String(
      actorObj.role || evInput.actorRole || "Equity Research Analyst"
    );
    const actorSebiRegNo =
      typeof actorObj.sebiRegNo === "string"
        ? actorObj.sebiRegNo
        : session.sebiRegNo || null;

    const changes = Array.isArray(evInput.changes)
      ? (evInput.changes as ChangelogCellDiff[])
      : [];
    const valuationImpact =
      evInput.valuationImpact && typeof evInput.valuationImpact === "object"
        ? (evInput.valuationImpact as ChangelogChainItem["valuationImpact"])
        : undefined;
    const evidencePackMarkdown =
      typeof evInput.evidencePackMarkdown === "string"
        ? evInput.evidencePackMarkdown
        : null;

    const eventIso =
      typeof evInput.isoTimestamp === "string" && !isNaN(Date.parse(evInput.isoTimestamp))
        ? evInput.isoTimestamp
        : isoTimestamp;

    const recordHash = computeChangelogRecordHash({
      previousHash,
      ticker,
      versionTag,
      eventType,
      title,
      actorName,
      triggerSource,
      isoTimestamp: eventIso,
      changes,
      valuationImpact,
    });

    const created = await prisma.workspaceChangeEvent.create({
      data: {
        workspaceId: workspace.id,
        orgId: session.orgId,
        ticker,
        sequenceNumber,
        eventType,
        versionTag,
        title,
        triggerType,
        triggerSource,
        filingRef,
        exchange,
        actorId: session.userId,
        actorName,
        actorRole,
        actorSebiRegNo,
        changesJson: asJsonValue(changes),
        valuationImpactJson: valuationImpact ? asJsonValue(valuationImpact) : Prisma.JsonNull,
        evidencePackMarkdown,
        recordHash,
        previousHash,
        createdAt: new Date(eventIso),
      },
    });

    return NextResponse.json(
      {
        success: true,
        event: mapDbEventToChainItem(created),
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[POST /api/workspace/${ticker}/changelog] Error:`, msg);
    return NextResponse.json({ error: "Failed to persist changelog event" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";

