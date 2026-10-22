import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const { eventId, action, noteId, reason, notes } = body;

    if (!eventId || typeof eventId !== "string") {
      return NextResponse.json({ error: "Missing required eventId" }, { status: 400 });
    }

    if (!["dismiss", "pin_to_note", "mark_read", "annotate", "mark_relevant"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    // Verify event exists
    const eventExists = await prisma.marketEvent.findUnique({
      where: { id: eventId },
      select: { id: true },
    });

    if (!eventExists) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    // Upsert tenant-scoped EventState
    const updated = await prisma.eventState.upsert({
      where: {
        orgId_eventId: {
          orgId: session.orgId,
          eventId,
        },
      },
      create: {
        orgId: session.orgId,
        eventId,
        isDismissed: action === "dismiss",
        dismissedReason: reason || null,
        isRelevant: action === "mark_relevant" ? true : action === "dismiss" ? false : null,
        isPinnedToNote: action === "pin_to_note",
        pinnedNoteId: noteId || null,
        readAt: action === "mark_read" ? new Date() : null,
        analystNotes: notes || null,
      },
      update: {
        ...(action === "dismiss" ? { isDismissed: true, dismissedReason: reason || null, isRelevant: false } : {}),
        ...(action === "mark_relevant" ? { isRelevant: true, isDismissed: false } : {}),
        ...(action === "pin_to_note" ? { isPinnedToNote: true, pinnedNoteId: noteId || null } : {}),
        ...(action === "mark_read" ? { readAt: new Date() } : {}),
        ...(notes ? { analystNotes: notes } : {}),
      },
    });

    return NextResponse.json({
      success: true,
      action,
      eventState: updated,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[POST /api/events/action] Error:", msg);
    return NextResponse.json({ error: "Failed to update event state." }, { status: 500 });
  }
}
