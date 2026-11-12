import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  canAccessTenantRecord,
  isTenantFailure,
  requireTenantSession,
  tenantForbidden,
} from "@/lib/utils/tenant";
import {
  AgentMemoryScope,
  GLOBAL_MEMORY_TICKER,
  listAgentMemories,
  normalizeMemoryKey,
  normalizeMemoryTicker,
  upsertAgentMemory,
} from "@/lib/ai/memory/agent-memory";

const VALID_SCOPES: ReadonlySet<AgentMemoryScope> = new Set([
  "analyst_preference",
  "company_fact",
  "model_convention",
  "decision_log",
  "extraction_hint",
]);

function isValidScope(scope: unknown): scope is AgentMemoryScope {
  return typeof scope === "string" && VALID_SCOPES.has(scope as AgentMemoryScope);
}

/**
 * GET /api/agent/memory?ticker=...
 * Lists global analyst preferences and ticker-scoped workspace memories for the authenticated tenant.
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  if (!session.orgId) {
    return NextResponse.json({ memories: [] });
  }

  try {
    const url = new URL(req.url);
    const ticker = url.searchParams.get("ticker");
    const memories = await listAgentMemories({
      orgId: session.orgId,
      ticker,
      limit: 60,
    });
    return NextResponse.json({ memories });
  } catch (err) {
    console.error("[AgentMemory API GET] Failed:", err);
    return NextResponse.json({ message: "Failed to load memories." }, { status: 500 });
  }
}

/**
 * POST /api/agent/memory
 * Creates or updates a persistent analyst or company memory entry.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  if (!session.orgId) {
    return NextResponse.json({ message: "Organization context required." }, { status: 400 });
  }

  try {
    const body = await req.json();
    const content = typeof body?.content === "string" ? body.content.trim() : "";
    if (!content) {
      return NextResponse.json({ message: "Memory content is required." }, { status: 400 });
    }

    const scope: AgentMemoryScope = isValidScope(body?.scope) ? body.scope : "company_fact";
    const keyInput = typeof body?.key === "string" && body.key.trim() ? body.key : content.slice(0, 50);
    const ticker =
      scope === "analyst_preference"
        ? GLOBAL_MEMORY_TICKER
        : normalizeMemoryTicker(typeof body?.ticker === "string" ? body.ticker : null);

    const saved = await upsertAgentMemory({
      orgId: session.orgId,
      userId: session.userId,
      ticker,
      scope,
      key: normalizeMemoryKey(keyInput),
      content,
      pinned: typeof body?.pinned === "boolean" ? body.pinned : false,
      confidence: typeof body?.confidence === "number" ? body.confidence : 1.0,
    });

    if (!saved) {
      return NextResponse.json({ message: "Unable to persist memory entry." }, { status: 500 });
    }
    return NextResponse.json({ success: true, memory: saved }, { status: 201 });
  } catch (err) {
    console.error("[AgentMemory API POST] Failed:", err);
    return NextResponse.json({ message: "Failed to save memory." }, { status: 500 });
  }
}

/**
 * PATCH /api/agent/memory
 * Updates memory content or pinned state after enforcing tenant isolation.
 */
export async function PATCH(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json({ message: "Memory id is required." }, { status: 400 });
    }

    const existing = await prisma.agentMemory.findUnique({ where: { id } }).catch(() => null);
    if (!existing) {
      return NextResponse.json({ message: "Memory not found." }, { status: 404 });
    }
    if (!canAccessTenantRecord(session, existing)) {
      return tenantForbidden();
    }

    const updated = await prisma.agentMemory.update({
      where: { id },
      data: {
        ...(typeof body?.content === "string" && body.content.trim()
          ? { content: body.content.trim().slice(0, 1000) }
          : {}),
        ...(typeof body?.pinned === "boolean" ? { pinned: body.pinned } : {}),
        ...(isValidScope(body?.scope) ? { scope: body.scope } : {}),
        lastAccessedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true, memory: updated });
  } catch (err) {
    console.error("[AgentMemory API PATCH] Failed:", err);
    return NextResponse.json({ message: "Failed to update memory." }, { status: 500 });
  }
}

/**
 * DELETE /api/agent/memory?id=...
 * Deletes a persisted memory record after verifying tenant ownership.
 */
export async function DELETE(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id")?.trim() || "";
    if (!id) {
      return NextResponse.json({ message: "Missing memory id." }, { status: 400 });
    }

    const existing = await prisma.agentMemory.findUnique({ where: { id } }).catch(() => null);
    if (!existing) {
      return NextResponse.json({ message: "Memory not found." }, { status: 404 });
    }
    if (!canAccessTenantRecord(session, existing)) {
      return tenantForbidden();
    }

    await prisma.agentMemory.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[AgentMemory API DELETE] Failed:", err);
    return NextResponse.json({ message: "Failed to delete memory." }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";

