import { NextRequest, NextResponse } from "next/server";
import { masterOrchestrator } from "@/lib/ai/orchestrator/master-orchestrator";
import { trajectoryBus } from "@/lib/ai/trajectory-emitter";
import { prisma } from "@/lib/db";
import { getDecryptedApiKey } from "@/lib/utils/api-keys";
import { assertPlanOwnership, isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { orchestrationLimiter } from "@/lib/queue/concurrency-guard";
import { rateLimit } from "@/lib/utils/rate-limit";

/**
 * POST /api/agent/execute
 * Triggers the background execution of an approved ResearchPlan.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    // The tenant guard guarantees a concrete orgId; tenancy fails closed rather than defaulting.
    const orgId = session.orgId;
    const rate = rateLimit(`agent:execute:${orgId}`, 20, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { message: "Too many research runs triggered. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(Math.ceil(rate.retryAfterMs / 1000)) } },
      );
    }

    if (!orchestrationLimiter.hasCapacity()) {
      return NextResponse.json(
        { message: "Research orchestrator is at capacity. Please retry shortly." },
        { status: 503, headers: { "Retry-After": "15" } },
      );
    }

    const body = await req.json();
    const { planId, mode } = body as { planId?: string; mode?: "resume" | "restart" };

    if (!planId) {
      return NextResponse.json({ message: "planId is required." }, { status: 400 });
    }

    // SECURITY: the tenant guard ran, but `orgId` was used ONLY for key lookup.
    // `executePlan` does a bare `researchPlan.findUnique({ id: planId })` and then
    // writes a `reportHistory` row, so any authenticated user could execute and
    // overwrite any tenant's research plan by id. Ownership must be proven first.
    if (!(await assertPlanOwnership(session, planId))) {
      return NextResponse.json(
        { message: "Forbidden. This research plan belongs to another organization." },
        { status: 403 }
      );
    }

    let apiKey: string | null | undefined = req.headers.get("x-groq-api-key");
    if (!apiKey) {
      const dbKey = await getDecryptedApiKey(orgId, "groq").catch(() => null);
      if (dbKey) apiKey = dbKey;
    }
    if (!apiKey) {
      apiKey = process.env.GROQ_API_KEY || null;
    }

    if (!apiKey) {
      const anyDbKey = await Promise.all(
        ["openai", "anthropic", "gemini", "openrouter", "ollama"].map((p) =>
          getDecryptedApiKey(orgId, p).catch(() => null),
        ),
      );
      const hasOtherKey =
        anyDbKey.some(Boolean) ||
        Boolean(
          process.env.OPENAI_API_KEY ||
            process.env.ANTHROPIC_API_KEY ||
            process.env.OPENROUTER_API_KEY ||
            process.env.GEMINI_API_KEY ||
            process.env.GOOGLE_API_KEY ||
            process.env.OLLAMA_BASE_URL,
        );
      if (!hasOtherKey) {
        await prisma.researchPlan.update({
          where: { id: planId },
          data: { status: "failed" },
        }).catch(() => {});
        return NextResponse.json(
          {
            code: "MISSING_BYOK_KEY",
            category: "llm",
            message:
              "No LLM API key is configured. Please add your LLM key in Organization Settings -> API Keys.",
          },
          { status: 428 },
        );
      }
    }

    const resumeFromCheckpoint = mode === "resume";
    if (mode === "restart") {
      await prisma.subagentRun.deleteMany({ where: { planId } }).catch(() => {});
      trajectoryBus.clearPlanHistory(planId);
      trajectoryBus.emitEvent(planId, "planner_thought", {
        reasoning: "Replaying research plan from the beginning...",
      });
    } else if (resumeFromCheckpoint) {
      // Clear failed/cancelled partial subagent runs so only cleanly completed ones remain as checkpoints
      await prisma.subagentRun.deleteMany({
        where: { planId, status: { in: ["failed", "cancelled", "running"] } },
      }).catch(() => {});
      // Clear stale cancel/error events from previous attempt so the resumed stream starts clean
      trajectoryBus.clearPlanHistory(planId);
      trajectoryBus.emitEvent(planId, "steering_applied", {
        eventType: "resume",
        summary: "Resuming research plan from last completed checkpoint...",
      });
    }

    // Mark plan as running immediately with fresh approvedAt timestamp
    await prisma.researchPlan.update({
      where: { id: planId },
      data: { status: "running", approvedAt: new Date() },
    }).catch(() => {});

    // Trigger execution asynchronously within bounded concurrency semaphore
    orchestrationLimiter
      .run(() =>
        masterOrchestrator.executePlan(planId, apiKey ?? undefined, {
          resumeFromCheckpoint,
        })
      )
      .catch(async (err) => {
        console.error("[/api/agent/execute] MasterOrchestrator background execution error:", err);
        await prisma.researchPlan.update({
          where: { id: planId },
          data: { status: "failed" },
        }).catch(() => {});
      });

    return NextResponse.json({
      success: true,
      mode: mode ?? "start",
      message: `Research plan ${planId} execution ${mode === "resume" ? "resumed" : mode === "restart" ? "restarted" : "started"} in background. Monitor progress via SSE stream at /api/agent/stream?planId=${planId}`,
    });
  } catch (error: unknown) {
    console.error("[/api/agent/execute POST] Error:", error);
    return NextResponse.json({ message: "Internal Server Error." }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
export const maxDuration = 60;
