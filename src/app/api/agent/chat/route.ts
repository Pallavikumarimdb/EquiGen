import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { agentOrchestrator } from "@/lib/ai/agent-orchestrator";
import { executeCentralizedAIChat, executeCentralizedAIChatStream } from "@/lib/ai/central-client";
import { canAccessTenantRecord, isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { isSafeOutboundUrl } from "@/lib/utils/ssrf-guard";
import { getDecryptedApiKey } from "@/lib/utils/api-keys";
import {
  deleteAgentMemoryByKeyOrId,
  extractExplicitMemoryIntent,
  GLOBAL_MEMORY_TICKER,
  listAgentMemories,
  upsertAgentMemory,
} from "@/lib/ai/memory/agent-memory";
import {
  LiveWorkspacePayload,
  WorkspacePatchProposal,
} from "@/lib/workspace/liveWorkspaceTelemetry";

interface ResolvedSessionMeta {
  id: string;
  orgId: string | null;
  reportId: string;
  ticker: string | null;
  activeLeafId: string | null;
  rollingSummary: string | null;
}

async function resolveSharedResearchSession(params: {
  sessionId?: string | null;
  reportId?: string | null;
  ticker?: string | null;
  orgId?: string | null;
  userId?: string | null;
  createIfMissing?: boolean;
}): Promise<{ session: ResolvedSessionMeta | null; forbidden: boolean }> {
  const cleanSessionId = params.sessionId?.trim();
  const cleanTicker = params.ticker?.trim().toUpperCase() || null;
  const cleanReportId = params.reportId?.trim() || null;
  const isUuid = (val?: string | null) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  try {
    // 1. Direct UUID lookup if valid ResearchSession ID
    if (isUuid(cleanSessionId)) {
      const found = await prisma.researchSession.findUnique({
        where: { id: cleanSessionId! },
      });
      if (found) {
        return { session: found, forbidden: false };
      }
    }

    // 2. Shared ticker-scoped session (unifies AgentChatView and WorkspaceCopilotDrawer)
    if (cleanTicker && params.orgId) {
      const byTicker = await prisma.researchSession.findFirst({
        where: {
          orgId: params.orgId,
          ticker: cleanTicker,
        },
        orderBy: { createdAt: "desc" },
      });
      if (byTicker) return { session: byTicker, forbidden: false };
    }

    // 3. Report-scoped lookup
    if (cleanReportId && params.orgId) {
      const byReport = await prisma.researchSession.findFirst({
        where: {
          orgId: params.orgId,
          reportId: cleanReportId,
        },
        orderBy: { createdAt: "desc" },
      });
      if (byReport) return { session: byReport, forbidden: false };
    }

    // 4. Auto-create durable shared session when orgId is present
    if (params.createIfMissing && params.orgId && (cleanTicker || cleanReportId)) {
      const created = await prisma.researchSession.create({
        data: {
          orgId: params.orgId,
          reportId: cleanReportId || `ws_${(cleanTicker || "general").toLowerCase()}`,
          ticker: cleanTicker,
          createdBy: params.userId || "analyst",
        },
      });
      return { session: created, forbidden: false };
    }
  } catch {
    return { session: null, forbidden: false };
  }

  return { session: null, forbidden: false };
}

/**
 * POST /api/agent/chat
 * Submits an analytical question or workspace command to the AI Agent.
 * Hydrates durable memory, applies token-budgeted context assembly, binds native workspace tools,
 * and persists conversation trees + rolling summaries.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const {
      sessionId,
      reportId,
      prompt,
      history,
      provider,
      apiKey,
      modelName,
      companyName,
      ticker,
      reportData,
      workspaceContext,
      liveWorkspace,
      currentPersona,
      userNodeId,
      agentNodeId,
      parentNodeId,
    } = body as Record<string, unknown> & {
      prompt?: string;
      history?: unknown;
      liveWorkspace?: LiveWorkspacePayload;
    };

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return NextResponse.json(
        { message: "Missing or invalid required prompt parameter." },
        { status: 400 },
      );
    }

    // Input bounds: clamp prompt to 20,000 characters max to prevent payload DOS
    const cleanPrompt = prompt.trim().slice(0, 20000);

    // Validate provider allowlist
    const validProviders = ["groq", "openai", "openrouter", "ollama", "anthropic"] as const;
    const validatedProvider =
      typeof provider === "string" && validProviders.includes(provider as typeof validProviders[number])
        ? (provider as typeof validProviders[number])
        : undefined;

    const validatedApiKey = typeof apiKey === "string" && apiKey.trim().length > 5 ? apiKey.trim() : undefined;
    let validatedBaseUrl: string | undefined = undefined;
    if (typeof body.baseUrl === "string" && body.baseUrl.trim().length > 0) {
      const candidateUrl = body.baseUrl.trim();
      if (!isSafeOutboundUrl(candidateUrl)) {
        return NextResponse.json(
          { message: "Invalid or prohibited baseUrl. Requests targeting internal networks or cloud metadata are blocked." },
          { status: 400 },
        );
      }
      validatedBaseUrl = candidateUrl;
    }
    const validatedModelName = typeof modelName === "string" && modelName.trim().length > 0 ? modelName.trim() : undefined;

    // Validate & sanitize incoming conversation history turns
    const validatedHistory = Array.isArray(history)
      ? history
          .filter(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (h: any) =>
              h &&
              typeof h === "object" &&
              typeof h.content === "string" &&
              h.content.trim().length > 0 &&
              (h.role === "user" || h.role === "agent" || h.role === "assistant" || h.role === "system")
          )
          .map((h: { role: "user" | "agent" | "assistant" | "system"; content: string }) => ({
            role: h.role,
            content: h.content.slice(0, 15000),
          }))
      : undefined;

    const resolvedTicker =
      (typeof ticker === "string" && ticker.trim()) ||
      liveWorkspace?.ticker ||
      (reportData as { company?: { ticker?: string } } | undefined)?.company?.ticker ||
      undefined;

    // Resolve shared persistent ResearchSession (and enforce tenant check)
    const { session: dbSession } = await resolveSharedResearchSession({
      sessionId: typeof sessionId === "string" ? sessionId : undefined,
      reportId: typeof reportId === "string" ? reportId : undefined,
      ticker: resolvedTicker,
      orgId: session.orgId,
      userId: session.userId,
      createIfMissing: true,
    });

    if (dbSession && !canAccessTenantRecord(session, dbSession)) {
      return NextResponse.json(
        { message: "Forbidden. This research session belongs to another organization." },
        { status: 403 },
      );
    }

    // Persist user turn to DB session (with optional client branching metadata)
    let persistedUserMsgId: string | undefined;
    if (dbSession) {
      const createdUserMsg = await prisma.conversationMessage.create({
        data: {
          sessionId: dbSession.id,
          clientNodeId: typeof userNodeId === "string" ? userNodeId : null,
          parentId: typeof parentNodeId === "string" ? parentNodeId : null,
          role: "user",
          content: cleanPrompt,
          status: "idle",
        },
      }).catch(() => null);
      persistedUserMsgId = createdUserMsg?.id;
    }

    // Detect explicit memory requests ("remember that...", "always use...", "forget...")
    let preflightMemoryEvent: {
      type: "memory_saved";
      action: "saved" | "deleted";
      memory?: Awaited<ReturnType<typeof upsertAgentMemory>> extends infer T ? NonNullable<T> : never;
      key?: string;
    } | null = null;

    if (session.orgId) {
      const memIntent = extractExplicitMemoryIntent(cleanPrompt, resolvedTicker);
      if (memIntent?.action === "save") {
        const savedMem = await upsertAgentMemory({
          orgId: session.orgId,
          userId: session.userId,
          ticker: memIntent.isGlobal ? GLOBAL_MEMORY_TICKER : resolvedTicker,
          scope: memIntent.scope,
          key: memIntent.key,
          content: memIntent.content,
          sourceMessageId: persistedUserMsgId ?? null,
        });
        if (savedMem) {
          preflightMemoryEvent = {
            type: "memory_saved",
            action: "saved",
            memory: savedMem,
          };
        }
      } else if (memIntent?.action === "forget") {
        const deleted = await deleteAgentMemoryByKeyOrId({
          orgId: session.orgId,
          key: memIntent.key,
          ticker: memIntent.isGlobal ? GLOBAL_MEMORY_TICKER : resolvedTicker,
        });
        if (deleted) {
          preflightMemoryEvent = {
            type: "memory_saved",
            action: "deleted",
            key: memIntent.key,
          };
        }
      }
    }

    if (session.orgId) {
      const hasInlineKey = Boolean(validatedApiKey) || validatedProvider === "ollama";
      if (!hasInlineKey) {
        const anyDbKey = await Promise.all(
          ["groq", "openai", "anthropic", "gemini", "openrouter", "ollama"].map((p) =>
            getDecryptedApiKey(session.orgId, p).catch(() => null),
          ),
        );
        const hasEnvKey = Boolean(
          process.env.GROQ_API_KEY ||
            process.env.OPENAI_API_KEY ||
            process.env.ANTHROPIC_API_KEY ||
            process.env.OPENROUTER_API_KEY ||
            process.env.GEMINI_API_KEY ||
            process.env.GOOGLE_API_KEY ||
            process.env.OLLAMA_BASE_URL,
        );
        if (!anyDbKey.some(Boolean) && !hasEnvKey) {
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
    }

    // Hydrate durable 3-tier AgentMemory
    const activeMemories = session.orgId
      ? await listAgentMemories({
          orgId: session.orgId,
          ticker: resolvedTicker,
          limit: 30,
        })
      : [];

    const validatedWorkspaceContext =
      typeof workspaceContext === "string" && workspaceContext.trim().length > 0
        ? workspaceContext.trim().slice(0, 24000)
        : undefined;

    const wantsStream = body.stream !== false;

    // Legacy single-turn non-streaming orchestrator path only when explicitly requested without live workspace tools
    if (
      dbSession &&
      !wantsStream &&
      !liveWorkspace &&
      (!validatedHistory || validatedHistory.length === 0)
    ) {
      try {
        const result = await agentOrchestrator.handleAgentTurn(dbSession.id, cleanPrompt, {
          provider: (validatedProvider as "groq" | "openai") || "groq",
          apiKey: validatedApiKey,
          modelName: validatedModelName,
          workspaceContext: validatedWorkspaceContext,
        });

        if (result && result.response) {
          return NextResponse.json({
            success: true,
            sessionId: dbSession.id,
            response: result.response,
            forkedReportId: result.forkedReportId || null,
            correctionsApplied: result.correctionsApplied || false,
            visitedUrls: [],
          });
        }
      } catch (orchErr) {
        console.warn("[Chat API] agentOrchestrator failed, falling back to centralized AI:", orchErr);
      }
    }

    // Resolve BYOK API key from database for this tenant if not supplied in request
    let effectiveApiKey = validatedApiKey;
    let effectiveProvider = validatedProvider;

    if (!effectiveApiKey && session.orgId) {
      const preferredProvider = effectiveProvider || "groq";
      const dbKey = await getDecryptedApiKey(session.orgId, preferredProvider).catch(() => null);
      if (dbKey) {
        effectiveApiKey = dbKey;
        if (!effectiveProvider) effectiveProvider = preferredProvider;
      } else if (!effectiveProvider) {
        for (const candidate of ["openai", "openrouter", "anthropic"] as const) {
          const candidateKey = await getDecryptedApiKey(session.orgId, candidate).catch(() => null);
          if (candidateKey) {
            effectiveApiKey = candidateKey;
            effectiveProvider = candidate;
            break;
          }
        }
      }
    }

    const typedReportData = reportData as {
      company?: { name?: string; ticker?: string };
      recommendation?: { currentPrice?: number; targetPrice?: number; rating?: string };
    } | undefined;
    const rec = typedReportData?.recommendation;

    const chatParams = {
      sessionId: dbSession?.id,
      orgId: session.orgId ?? undefined,
      userId: session.userId,
      prompt: cleanPrompt,
      history: validatedHistory,
      signal: req.signal,
      provider: effectiveProvider,
      apiKey: effectiveApiKey,
      baseUrl: validatedBaseUrl,
      modelName: validatedModelName,
      companyName:
        (typeof companyName === "string" && companyName) ||
        typedReportData?.company?.name ||
        undefined,
      ticker: resolvedTicker,
      cmp: rec?.currentPrice ?? undefined,
      tp: rec?.targetPrice ?? undefined,
      rating: rec?.rating ?? undefined,
      persona:
        typeof currentPersona === "string" && currentPersona
          ? currentPersona
          : "Institutional Research",
      reportData: reportData || undefined,
      workspaceContext: validatedWorkspaceContext,
      memories: activeMemories,
      rollingSummary: dbSession?.rollingSummary ?? null,
      liveWorkspace: liveWorkspace || undefined,
      enableTools: body.enableTools !== false,
    };

    if (wantsStream) {
      const generator = executeCentralizedAIChatStream(chatParams);
      const encoder = new TextEncoder();
      let accumulatedReply = "";
      let usedModel: string | undefined;
      let usedSource: string | undefined;
      const recordedTools: Array<{
        toolCallId: string;
        toolName: string;
        summary: string;
        durationMs: number;
        status: string;
      }> = [];
      const recordedPatches: WorkspacePatchProposal[] = [];

      const readableStream = new ReadableStream({
        async start(controller) {
          const onAbort = () => {
            try {
              controller.close();
            } catch {}
          };

          if (req.signal.aborted) {
            onAbort();
            return;
          }

          req.signal.addEventListener("abort", onAbort, { once: true });

          try {
            if (dbSession) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ type: "session", sessionId: dbSession.id })}\n\n`
                )
              );
            }
            if (preflightMemoryEvent) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify(preflightMemoryEvent)}\n\n`)
              );
            }

            for await (const event of generator) {
              if (req.signal.aborted) break;
              if (event.type === "meta") {
                usedModel = event.modelUsed;
                usedSource = event.source;
              } else if (event.type === "delta" && typeof event.text === "string") {
                accumulatedReply += event.text;
              } else if (event.type === "tool_result") {
                recordedTools.push({
                  toolCallId: event.toolCallId,
                  toolName: event.toolName,
                  summary: event.summary,
                  durationMs: event.durationMs,
                  status: event.status,
                });
              } else if (event.type === "workspace_patch") {
                recordedPatches.push(event.patch);
              }
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            }
            controller.close();
          } catch (err: unknown) {
            if (!req.signal.aborted) {
              console.error("[Chat API Stream Error]:", err);
              const errMsg = err instanceof Error ? err.message : "Chat streaming failed";
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ type: "error", error: errMsg })}\n\n`)
              );
            }
            controller.close();
          } finally {
            req.signal.removeEventListener("abort", onAbort);
            if (
              dbSession &&
              (accumulatedReply.trim().length > 0 || recordedPatches.length > 0)
            ) {
              const agentLeafId = typeof agentNodeId === "string" ? agentNodeId : null;
              await prisma.conversationMessage.create({
                data: {
                  sessionId: dbSession.id,
                  clientNodeId: agentLeafId,
                  parentId: typeof userNodeId === "string" ? userNodeId : persistedUserMsgId || null,
                  role: "agent",
                  content: accumulatedReply.trim() || "Prepared workspace proposal below.",
                  status: "idle",
                  modelUsed: usedModel ?? null,
                  source: usedSource ?? null,
                  toolCallsJson:
                    recordedTools.length > 0
                      ? (recordedTools as unknown as Prisma.InputJsonValue)
                      : Prisma.JsonNull,
                  workspacePatchJson:
                    recordedPatches.length > 0
                      ? (recordedPatches as unknown as Prisma.InputJsonValue)
                      : Prisma.JsonNull,
                },
              }).catch(() => null);

              if (agentLeafId) {
                await prisma.researchSession.update({
                  where: { id: dbSession.id },
                  data: { activeLeafId: agentLeafId },
                }).catch(() => null);
              }
            }
          }
        },
      });

      return new Response(readableStream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    }

    const result = await executeCentralizedAIChat(chatParams);

    if (dbSession && result.content.trim().length > 0) {
      await prisma.conversationMessage.create({
        data: {
          sessionId: dbSession.id,
          clientNodeId: typeof agentNodeId === "string" ? agentNodeId : null,
          parentId: typeof userNodeId === "string" ? userNodeId : persistedUserMsgId || null,
          role: "agent",
          content: result.content.trim(),
          modelUsed: result.modelUsed,
          source: result.source,
        },
      }).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      sessionId: dbSession?.id ?? null,
      response: result.content,
      modelUsed: result.modelUsed,
      source: result.source,
      visitedUrls: result.visitedUrls || [],
    });
  } catch (error: unknown) {
    console.error("API Error: /api/agent/chat failed:", error);
    const errMessage =
      error instanceof Error && error.message.includes("AI Research Service")
        ? error.message
        : "I encountered an error processing your query. Please verify your connection or try again.";
    return NextResponse.json(
      {
        success: false,
        message: "AI Processing Error",
        response: errMessage,
      },
      { status: 500 },
    );
  }
}

/**
 * GET /api/agent/chat?sessionId=...&ticker=...&reportId=...
 * Retrieves persistent conversation history, branching metadata, rolling summary,
 * and active durable AgentMemory entries.
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const url = new URL(req.url);
    const sessionId = url.searchParams.get("sessionId");
    const ticker = url.searchParams.get("ticker");
    const reportId = url.searchParams.get("reportId");

    if (
      sessionId &&
      (sessionId.startsWith("session-demo") || sessionId.startsWith("rep_")) &&
      !ticker
    ) {
      return NextResponse.json({ messages: [], memories: [] });
    }

    const isUuid = Boolean(
      sessionId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)
    );

    let dbSession = null;
    if (isUuid && sessionId) {
      dbSession = await prisma.researchSession.findUnique({
        where: { id: sessionId },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      }).catch(() => null);
    } else if (ticker && session.orgId) {
      dbSession = await prisma.researchSession.findFirst({
        where: { orgId: session.orgId, ticker: ticker.trim().toUpperCase() },
        orderBy: { createdAt: "desc" },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      }).catch(() => null);
    } else if (reportId && session.orgId) {
      dbSession = await prisma.researchSession.findFirst({
        where: { orgId: session.orgId, reportId: reportId.trim() },
        orderBy: { createdAt: "desc" },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      }).catch(() => null);
    }

    const memories = session.orgId
      ? await listAgentMemories({ orgId: session.orgId, ticker, limit: 40 })
      : [];

    if (!dbSession) {
      return NextResponse.json({
        sessionId: null,
        messages: [],
        memories,
      });
    }

    if (!canAccessTenantRecord(session, dbSession)) {
      return NextResponse.json(
        { message: "Forbidden. Access to this research session is restricted." },
        { status: 403 },
      );
    }

    const formattedMessages = dbSession.messages.map((m) => ({
      id: m.clientNodeId || m.id,
      dbId: m.id,
      parentId: m.parentId,
      role: m.role as "user" | "agent",
      content: m.content,
      status: m.status,
      modelUsed: m.modelUsed ?? undefined,
      source: m.source ?? undefined,
      toolEvents: Array.isArray(m.toolCallsJson) ? m.toolCallsJson : undefined,
      workspacePatches: Array.isArray(m.workspacePatchJson) ? m.workspacePatchJson : undefined,
      timestamp: m.createdAt.toISOString(),
    }));

    return NextResponse.json({
      sessionId: dbSession.id,
      ticker: dbSession.ticker,
      activeLeafId: dbSession.activeLeafId,
      rollingSummary: dbSession.rollingSummary,
      messages: formattedMessages,
      memories,
    });
  } catch (err) {
    console.error("[Chat API GET Error]:", err);
    return NextResponse.json({ messages: [], memories: [] });
  }
}

/**
 * PATCH /api/agent/chat
 * Persists branch leaf selection or workspace diff-card status transitions (applied/undone/dismissed).
 */
export async function PATCH(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
    if (!sessionId) {
      return NextResponse.json({ message: "sessionId is required." }, { status: 400 });
    }

    const dbSession = await prisma.researchSession.findUnique({
      where: { id: sessionId },
    }).catch(() => null);
    if (!dbSession) {
      return NextResponse.json({ message: "Session not found." }, { status: 404 });
    }
    if (!canAccessTenantRecord(session, dbSession)) {
      return NextResponse.json({ message: "Forbidden." }, { status: 403 });
    }

    if (typeof body?.activeLeafId === "string") {
      await prisma.researchSession.update({
        where: { id: dbSession.id },
        data: { activeLeafId: body.activeLeafId },
      });
    }

    if (typeof body?.clientNodeId === "string" && Array.isArray(body?.workspacePatches)) {
      await prisma.conversationMessage.updateMany({
        where: {
          sessionId: dbSession.id,
          clientNodeId: body.clientNodeId,
        },
        data: {
          workspacePatchJson: body.workspacePatches as unknown as Prisma.InputJsonValue,
        },
      });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[Chat API PATCH Error]:", err);
    return NextResponse.json({ message: "Failed to update session state." }, { status: 500 });
  }
}

/**
 * DELETE /api/agent/chat?sessionId=...
 * Clears persisted messages and rolling summary for a session after verifying tenant access.
 */
export async function DELETE(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const url = new URL(req.url);
    const sessionId = url.searchParams.get("sessionId")?.trim() || "";
    const ticker = url.searchParams.get("ticker")?.trim().toUpperCase() || "";

    const dbSession = sessionId
      ? await prisma.researchSession.findUnique({ where: { id: sessionId } }).catch(() => null)
      : ticker && session.orgId
        ? await prisma.researchSession.findFirst({ where: { orgId: session.orgId, ticker } }).catch(() => null)
        : null;

    if (!dbSession) {
      return NextResponse.json({ success: true });
    }
    if (!canAccessTenantRecord(session, dbSession)) {
      return NextResponse.json({ message: "Forbidden." }, { status: 403 });
    }

    await prisma.conversationMessage.deleteMany({ where: { sessionId: dbSession.id } });
    await prisma.researchSession.update({
      where: { id: dbSession.id },
      data: { rollingSummary: null, activeLeafId: null, summarizedUpToId: null },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[Chat API DELETE Error]:", err);
    return NextResponse.json({ message: "Failed to clear chat session." }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
