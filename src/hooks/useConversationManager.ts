"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { EquityResearchData } from "@/types";
import { buildLiveWorkspaceContextMarkdown } from "@/lib/workspace/workspaceManager";
import {
  applyWorkspacePatchClient,
  buildLiveWorkspacePayload,
  getLiveWorkspaceTelemetry,
  LiveWorkspaceTelemetry,
  undoWorkspacePatchClient,
  WorkspacePatchProposal,
} from "@/lib/workspace/liveWorkspaceTelemetry";
import { AgentMemoryRecord } from "@/lib/ai/memory/agent-memory";

export interface ChatToolEvent {
  toolCallId: string;
  toolName: string;
  argsSummary?: string;
  summary?: string;
  durationMs?: number;
  status: "running" | "success" | "failed";
}

export interface ChatNode {
  id: string;
  parentId: string | null;
  childrenIds: string[];
  role: "user" | "agent";
  content: string;
  timestamp: string;
  status?: "idle" | "streaming" | "stopped" | "error";
  appliedChanges?: { field: string; from: unknown; to: unknown; reason: string }[];
  toolEvents?: ChatToolEvent[];
  workspacePatches?: WorkspacePatchProposal[];
  memoryNotice?: string;
  modelUsed?: string;
  source?: string;
}

export interface BranchInfo {
  currentIndex: number;
  totalVersions: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export interface ConversationState {
  nodes: Record<string, ChatNode>;
  rootIds: string[];
  activeLeafId: string | null;
}

export interface UseConversationManagerOptions {
  sessionId?: string | null;
  reportId?: string | null;
  companyName?: string;
  ticker?: string;
  reportData?: EquityResearchData | null;
  onUpdateReportData?: (data: EquityResearchData) => void;
  storagePrefix?: string;
}

interface HydratedMessageDto {
  id: string;
  parentId?: string | null;
  role: "user" | "agent";
  content: string;
  status?: "idle" | "streaming" | "stopped" | "error";
  modelUsed?: string;
  source?: string;
  toolEvents?: ChatToolEvent[];
  workspacePatches?: WorkspacePatchProposal[];
  timestamp?: string;
}

function generateId(prefix = "msg"): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

export function resolveSharedThreadStorageKey(
  ticker?: string,
  fallbackId = "session-demo",
  customPrefix?: string
): string {
  const cleanTicker = ticker?.trim().toUpperCase();
  if (cleanTicker && (!customPrefix || customPrefix === "equigen_shared_chat")) {
    return `equigen_shared_chat_${cleanTicker}`;
  }
  return `${customPrefix || "equigen_chat_tree"}_${fallbackId}`;
}

export function extractActiveThread(state: ConversationState): ChatNode[] {
  const { nodes, rootIds, activeLeafId } = state;
  if (!activeLeafId || !nodes[activeLeafId]) {
    if (rootIds.length === 0) return [];
    const firstRoot = nodes[rootIds[0]];
    return firstRoot ? [firstRoot] : [];
  }

  const path: ChatNode[] = [];
  let curr: ChatNode | undefined = nodes[activeLeafId];
  const visited = new Set<string>();

  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    path.unshift(curr);
    if (!curr.parentId) break;
    curr = nodes[curr.parentId];
  }

  return path;
}

function reconstructTreeFromDbMessages(
  rows: HydratedMessageDto[],
  activeLeafOverride?: string | null
): ConversationState | null {
  if (!rows || rows.length === 0) return null;

  const nodes: Record<string, ChatNode> = {};
  const rootIds: string[] = [];
  let prevId: string | null = null;

  for (const r of rows) {
    const parentId: string | null = r.parentId && nodes[r.parentId] ? r.parentId : prevId;
    const node: ChatNode = {
      id: r.id,
      parentId,
      childrenIds: [],
      role: r.role,
      content: r.content,
      timestamp: r.timestamp
        ? new Date(r.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "",
      status: r.status || "idle",
      modelUsed: r.modelUsed,
      source: r.source,
      toolEvents: r.toolEvents,
      workspacePatches: r.workspacePatches,
    };
    nodes[r.id] = node;
    if (parentId && nodes[parentId]) {
      if (!nodes[parentId].childrenIds.includes(r.id)) {
        nodes[parentId].childrenIds.push(r.id);
      }
    } else {
      rootIds.push(r.id);
    }
    prevId = r.id;
  }

  const resolvedLeaf =
    activeLeafOverride && nodes[activeLeafOverride] ? activeLeafOverride : prevId;

  return {
    nodes,
    rootIds,
    activeLeafId: resolvedLeaf,
  };
}

export function useConversationManager({
  sessionId,
  reportId,
  companyName = "",
  ticker = "",
  reportData,
  onUpdateReportData,
  storagePrefix = "equigen_shared_chat",
}: UseConversationManagerOptions) {
  const cleanId = sessionId || (reportId ? reportId.replace(/^rep_/, "") : "session-demo");
  const storageKey = resolveSharedThreadStorageKey(ticker, cleanId, storagePrefix);
  const instanceIdRef = useRef<string>(generateId("mgr"));

  const getInitialState = useCallback(
    (key: string, cName: string, tkr: string): ConversationState => {
      if (typeof window !== "undefined") {
        try {
          const saved =
            localStorage.getItem(key) ||
            (tkr ? localStorage.getItem(`equigen_chat_tree_${cleanId}`) : null);
          if (saved) {
            const parsed = JSON.parse(saved) as ConversationState;
            if (parsed?.nodes && Object.keys(parsed.nodes).length > 0) {
              Object.values(parsed.nodes).forEach((node) => {
                if (node.status === "stopped" && !node.content?.trim()) {
                  node.content = "Analysis generation stopped by analyst.";
                }
                if (node.status === "streaming") {
                  node.status = "stopped";
                  if (!node.content?.trim()) {
                    node.content = "Analysis generation stopped by analyst.";
                  }
                }
              });
              return parsed;
            }
          }
        } catch {}
      }

      const welcomeId = generateId("init");
      const welcomeContent = !cName
        ? `Hello! I am your **AI Research Agent**.\n\nSelect a company from your coverage universe on the left or click **New Research** to initiate an autonomous research note, extract company filings, and generate 5-year DCF models.`
        : `Hello! I am your **AI Research Agent** for **${cName}**${tkr ? ` (${tkr})` : ""}.\n\nI have live real-time visibility into this company's active worksheet, range selections, formulas, charts, financial model, and durable research memory. Ask analytical questions, inspect any sheet range, or instruct me to **propose cell, chart, or report updates** with one-click Undo.`;

      const welcomeNode: ChatNode = {
        id: welcomeId,
        parentId: null,
        childrenIds: [],
        role: "agent",
        content: welcomeContent,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        status: "idle",
      };

      return {
        nodes: { [welcomeId]: welcomeNode },
        rootIds: [welcomeId],
        activeLeafId: welcomeId,
      };
    },
    [cleanId]
  );

  const [state, setState] = useState<ConversationState>(() =>
    getInitialState(storageKey, companyName, ticker)
  );
  const [dbSessionId, setDbSessionId] = useState<string | null>(null);
  const [memories, setMemories] = useState<AgentMemoryRecord[]>([]);
  const [liveTelemetry, setLiveTelemetry] = useState<LiveWorkspaceTelemetry | null>(() =>
    ticker ? getLiveWorkspaceTelemetry(ticker) : null
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const stateRef = useRef<ConversationState>(state);
  stateRef.current = state;

  // Refresh live telemetry reactively when user navigates grid/docs/charts
  useEffect(() => {
    if (!ticker) {
      setLiveTelemetry(null);
      return;
    }
    setLiveTelemetry(getLiveWorkspaceTelemetry(ticker));
    const onTelemetry = (ev: Event) => {
      const detail = (ev as CustomEvent<{ ticker?: string; telemetry?: LiveWorkspaceTelemetry }>).detail;
      if (!detail?.ticker || detail.ticker.toUpperCase() === ticker.toUpperCase()) {
        setLiveTelemetry(detail?.telemetry || getLiveWorkspaceTelemetry(ticker));
      }
    };
    window.addEventListener("equigen:telemetry-updated", onTelemetry);
    return () => window.removeEventListener("equigen:telemetry-updated", onTelemetry);
  }, [ticker]);

  // Refresh durable memories helper
  const refreshMemories = useCallback(async () => {
    try {
      const q = ticker ? `?ticker=${encodeURIComponent(ticker)}` : "";
      const res = await fetch(`/api/agent/memory${q}`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.memories)) {
        setMemories(data.memories);
      }
    } catch {}
  }, [ticker]);

  // Save to localStorage & broadcast cross-surface thread sync (AgentChatView <-> WorkspaceCopilotDrawer)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (Object.keys(state.nodes).length === 0) return;
    try {
      const serialized = JSON.stringify(state);
      localStorage.setItem(storageKey, serialized);
      window.dispatchEvent(
        new CustomEvent("equigen:chat-thread-updated", {
          detail: { storageKey, sourceInstanceId: instanceIdRef.current },
        })
      );
    } catch (err) {
      console.warn("[ConversationManager] LocalStorage write failed:", err);
    }
  }, [state, storageKey]);

  // Listen to peer surface thread updates on same company
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ storageKey?: string; sourceInstanceId?: string }>).detail;
      if (
        detail?.storageKey === storageKey &&
        detail?.sourceInstanceId !== instanceIdRef.current &&
        !isStreaming
      ) {
        try {
          const saved = localStorage.getItem(storageKey);
          if (saved) {
            const parsed = JSON.parse(saved) as ConversationState;
            if (parsed?.nodes && Object.keys(parsed.nodes).length > 0) {
              setState(parsed);
            }
          }
        } catch {}
      }
    };
    window.addEventListener("equigen:chat-thread-updated", handleSync);
    return () => window.removeEventListener("equigen:chat-thread-updated", handleSync);
  }, [storageKey, isStreaming]);

  // Sync state & hydrate persistent DB session + memories whenever key/company changes
  useEffect(() => {
    const localInitial = getInitialState(storageKey, companyName, ticker);
    setState(localInitial);

    let cancelled = false;
    const hydrateFromServer = async () => {
      try {
        const params = new URLSearchParams();
        if (cleanId) params.set("sessionId", cleanId);
        if (ticker) params.set("ticker", ticker);
        if (reportId) params.set("reportId", reportId);
        const res = await fetch(`/api/agent/chat?${params.toString()}`);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;

        if (typeof data?.sessionId === "string") {
          setDbSessionId(data.sessionId);
        }
        if (Array.isArray(data?.memories)) {
          setMemories(data.memories);
        }

        if (Array.isArray(data?.messages) && data.messages.length > 0) {
          const localNonWelcomeCount = Object.values(localInitial.nodes).filter(
            (n) => !n.id.startsWith("init_")
          ).length;

          // Hydrate from DB whenever DB has more or equal turns than localStorage (e.g. new browser/reload)
          if (data.messages.length >= localNonWelcomeCount) {
            const dbTree = reconstructTreeFromDbMessages(data.messages, data.activeLeafId);
            if (dbTree) {
              setState(dbTree);
            }
          }
        }
      } catch {}
    };

    hydrateFromServer();
    return () => {
      cancelled = true;
    };
  }, [storageKey, companyName, ticker, cleanId, reportId, getInitialState]);

  const activeThread = useMemo((): ChatNode[] => extractActiveThread(state), [state]);

  const getBranchInfo = useCallback(
    (nodeId: string): BranchInfo => {
      const { nodes, rootIds } = state;
      const target = nodes[nodeId];
      if (!target) {
        return { currentIndex: 0, totalVersions: 1, hasPrevious: false, hasNext: false };
      }

      const siblingIds = target.parentId
        ? nodes[target.parentId]?.childrenIds || [nodeId]
        : rootIds;

      const currentIndex = siblingIds.indexOf(nodeId);
      const totalVersions = siblingIds.length;

      return {
        currentIndex: Math.max(0, currentIndex),
        totalVersions: Math.max(1, totalVersions),
        hasPrevious: currentIndex > 0,
        hasNext: currentIndex < totalVersions - 1,
      };
    },
    [state]
  );

  const switchBranch = useCallback(
    (nodeId: string, direction: "prev" | "next") => {
      const { nodes, rootIds } = stateRef.current;
      const target = nodes[nodeId];
      if (!target) return;

      const siblingIds = target.parentId
        ? nodes[target.parentId]?.childrenIds || [nodeId]
        : rootIds;

      const currentIndex = siblingIds.indexOf(nodeId);
      if (currentIndex === -1) return;

      const newIndex = direction === "prev" ? currentIndex - 1 : currentIndex + 1;
      if (newIndex < 0 || newIndex >= siblingIds.length) return;

      const targetSiblingId = siblingIds[newIndex];
      if (!targetSiblingId) return;

      let leafId = targetSiblingId;
      while (nodes[leafId]?.childrenIds.length > 0) {
        const children = nodes[leafId].childrenIds;
        leafId = children[children.length - 1];
      }

      setState((prev) => ({
        ...prev,
        activeLeafId: leafId,
      }));

      if (dbSessionId) {
        fetch("/api/agent/chat", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: dbSessionId, activeLeafId: leafId }),
        }).catch(() => null);
      }
    },
    [dbSessionId]
  );

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (streamingMessageId) {
      setState((prev) => {
        const existing = prev.nodes[streamingMessageId];
        if (!existing) return prev;
        return {
          ...prev,
          nodes: {
            ...prev.nodes,
            [streamingMessageId]: {
              ...existing,
              content: existing.content?.trim() || "Analysis generation stopped by analyst.",
              status: "stopped",
            },
          },
        };
      });
    }

    setIsStreaming(false);
    setStreamingMessageId(null);
  }, [streamingMessageId]);

  // Shared SSE consumer helper for both initial turns and regenerations
  const consumeAgentStream = useCallback(
    async (response: Response, targetAgentNodeId: string) => {
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("text/event-stream") || !response.body) {
        const jsonRes = await response.json();
        const replyText = jsonRes.response || jsonRes.reply || "Analysis processed.";
        if (typeof jsonRes.sessionId === "string") {
          setDbSessionId(jsonRes.sessionId);
        }
        setState((prev) => ({
          ...prev,
          nodes: {
            ...prev.nodes,
            [targetAgentNodeId]: {
              ...prev.nodes[targetAgentNodeId],
              content: replyText,
              status: "idle",
              modelUsed: jsonRes.modelUsed,
              source: jsonRes.source,
            },
          },
        }));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";
      let buffer = "";
      let modelUsed: string | undefined;
      let source: string | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() || "";

        for (const block of blocks) {
          const trimmed = block.trim();
          if (!trimmed.startsWith("data:")) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const ev = JSON.parse(jsonStr);
            if (ev.type === "session" && typeof ev.sessionId === "string") {
              setDbSessionId(ev.sessionId);
            } else if (ev.type === "meta") {
              modelUsed = ev.modelUsed;
              source = ev.source;
            } else if (ev.type === "delta" && typeof ev.text === "string") {
              accumulated += ev.text;
              setState((prev) => {
                const node = prev.nodes[targetAgentNodeId];
                if (!node) return prev;
                return {
                  ...prev,
                  nodes: {
                    ...prev.nodes,
                    [targetAgentNodeId]: {
                      ...node,
                      content: accumulated,
                      modelUsed,
                      source,
                    },
                  },
                };
              });
            } else if (ev.type === "tool_start") {
              const newTool: ChatToolEvent = {
                toolCallId: String(ev.toolCallId || generateId("tc")),
                toolName: String(ev.toolName || "workspace_tool"),
                argsSummary: typeof ev.argsSummary === "string" ? ev.argsSummary : undefined,
                status: "running",
              };
              setState((prev) => {
                const node = prev.nodes[targetAgentNodeId];
                if (!node) return prev;
                return {
                  ...prev,
                  nodes: {
                    ...prev.nodes,
                    [targetAgentNodeId]: {
                      ...node,
                      toolEvents: [...(node.toolEvents || []), newTool],
                    },
                  },
                };
              });
            } else if (ev.type === "tool_result") {
              setState((prev) => {
                const node = prev.nodes[targetAgentNodeId];
                if (!node) return prev;
                const updatedTools = (node.toolEvents || []).map((t) =>
                  t.toolCallId === ev.toolCallId
                    ? {
                        ...t,
                        summary: typeof ev.summary === "string" ? ev.summary : t.summary,
                        durationMs: typeof ev.durationMs === "number" ? ev.durationMs : t.durationMs,
                        status: (ev.status === "failed" ? "failed" : "success") as ChatToolEvent["status"],
                      }
                    : t
                );
                return {
                  ...prev,
                  nodes: {
                    ...prev.nodes,
                    [targetAgentNodeId]: {
                      ...node,
                      toolEvents: updatedTools,
                    },
                  },
                };
              });
            } else if (ev.type === "workspace_patch" && ev.patch) {
              const patch = ev.patch as WorkspacePatchProposal;
              setState((prev) => {
                const node = prev.nodes[targetAgentNodeId];
                if (!node) return prev;
                const existing = node.workspacePatches || [];
                if (existing.some((p) => p.id === patch.id)) return prev;
                return {
                  ...prev,
                  nodes: {
                    ...prev.nodes,
                    [targetAgentNodeId]: {
                      ...node,
                      workspacePatches: [...existing, patch],
                    },
                  },
                };
              });
            } else if (ev.type === "memory_saved") {
              refreshMemories();
              const memNotice =
                ev.action === "deleted"
                  ? `Forgot memory "${ev.key || ""}"`
                  : `Saved to memory: ${ev.memory?.content || "Preference updated"}`;
              setState((prev) => {
                const node = prev.nodes[targetAgentNodeId];
                if (!node) return prev;
                return {
                  ...prev,
                  nodes: {
                    ...prev.nodes,
                    [targetAgentNodeId]: {
                      ...node,
                      memoryNotice: memNotice,
                    },
                  },
                };
              });
            } else if (ev.type === "error") {
              accumulated += (accumulated ? "\n\n" : "") + `⚠️ **Error**: ${ev.error}`;
              setState((prev) => ({
                ...prev,
                nodes: {
                  ...prev.nodes,
                  [targetAgentNodeId]: {
                    ...prev.nodes[targetAgentNodeId],
                    content: accumulated,
                    status: "error",
                  },
                },
              }));
            }
          } catch {}
        }
      }

      setState((prev) => {
        const node = prev.nodes[targetAgentNodeId];
        if (!node) return prev;
        const hasPatches = Boolean(node.workspacePatches && node.workspacePatches.length > 0);
        return {
          ...prev,
          nodes: {
            ...prev.nodes,
            [targetAgentNodeId]: {
              ...node,
              content:
                accumulated.trim() ||
                (hasPatches
                  ? "Prepared the proposed workspace changes below. Review the diff card and click **Apply Change** (with one-click Undo)."
                  : "Analysis processed."),
              status: "idle",
            },
          },
        };
      });
    },
    [refreshMemories]
  );

  const sendPrompt = useCallback(
    async (
      promptText: string,
      options?: {
        parentOverrideId?: string | null;
        isRegeneration?: boolean;
      }
    ) => {
      const cleanPrompt = promptText.trim();
      if (!cleanPrompt || isStreaming) return;

      const currentState = stateRef.current;
      const parentId =
        options?.parentOverrideId !== undefined
          ? options.parentOverrideId
          : currentState.activeLeafId;

      const userMsgId = generateId("usr");
      const agentMsgId = generateId("agt");
      const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      const userNode: ChatNode = {
        id: userMsgId,
        parentId,
        childrenIds: [agentMsgId],
        role: "user",
        content: cleanPrompt,
        timestamp,
        status: "idle",
      };

      const agentNode: ChatNode = {
        id: agentMsgId,
        parentId: userMsgId,
        childrenIds: [],
        role: "agent",
        content: "",
        timestamp,
        status: "streaming",
      };

      setState((prev) => {
        const nextNodes = { ...prev.nodes, [userMsgId]: userNode, [agentMsgId]: agentNode };
        const nextRootIds = [...prev.rootIds];
        if (parentId && nextNodes[parentId]) {
          const parentNode = nextNodes[parentId];
          nextNodes[parentId] = {
            ...parentNode,
            childrenIds: [...parentNode.childrenIds, userMsgId],
          };
        } else if (!parentId) {
          nextRootIds.push(userMsgId);
        }

        return {
          nodes: nextNodes,
          rootIds: nextRootIds,
          activeLeafId: agentMsgId,
        };
      });

      setIsStreaming(true);
      setStreamingMessageId(agentMsgId);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const currentThread = extractActiveThread({
        ...currentState,
        activeLeafId: parentId,
      });
      const priorHistory = currentThread
        .filter((m) => !m.id.startsWith("init_"))
        .map((m) => ({
          role: m.role as "user" | "agent",
          content: m.content,
        }));

      try {
        let userProvider: string | undefined;
        let userModelName: string | undefined;
        let userBaseUrl: string | undefined;
        try {
          if (typeof window !== "undefined") {
            userProvider = localStorage.getItem("equigen_ai_provider") || undefined;
            userModelName = localStorage.getItem("equigen_groq_model") || undefined;
            userBaseUrl = localStorage.getItem("equigen_ollama_base_url") || undefined;
          }
        } catch {}

        const livePayload = ticker ? buildLiveWorkspacePayload(ticker) : undefined;
        let workspaceContext: string | undefined;
        try {
          const snapshot = buildLiveWorkspaceContextMarkdown(
            ticker || undefined,
            18000,
            livePayload?.activeVersionTag
          );
          if (snapshot && snapshot.trim().length > 0) {
            workspaceContext = snapshot;
          }
        } catch {}

        const response = await fetch("/api/agent/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream, application/json",
          },
          signal: controller.signal,
          body: JSON.stringify({
            sessionId: dbSessionId || cleanId,
            reportId,
            prompt: cleanPrompt,
            history: priorHistory,
            companyName,
            ticker,
            reportData,
            workspaceContext,
            liveWorkspace: livePayload,
            userNodeId: userMsgId,
            agentNodeId: agentMsgId,
            parentNodeId: parentId,
            currentPersona: "institutional",
            provider: userProvider,
            baseUrl: userBaseUrl,
            modelName: userModelName,
            stream: true,
          }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => null);
          const errMsg =
            errData?.response ||
            errData?.message ||
            `⚠️ Research Service Notice: Server returned error HTTP ${response.status}. Synthetic unverified answers are strictly suppressed.`;

          setState((prev) => ({
            ...prev,
            nodes: {
              ...prev.nodes,
              [agentMsgId]: {
                ...prev.nodes[agentMsgId],
                content: errMsg,
                status: "error",
              },
            },
          }));
          return;
        }

        await consumeAgentStream(response, agentMsgId);
      } catch (_err: unknown) {
        if (controller.signal.aborted) {
          return;
        }
        const errMsg = `⚠️ **Connection Notice**: Unable to reach the EquiGen AI research engine. Please verify your network connection or model configuration.`;
        setState((prev) => ({
          ...prev,
          nodes: {
            ...prev.nodes,
            [agentMsgId]: {
              ...prev.nodes[agentMsgId],
              content: prev.nodes[agentMsgId]?.content || errMsg,
              status: "error",
            },
          },
        }));
      } finally {
        setIsStreaming(false);
        setStreamingMessageId(null);
        abortControllerRef.current = null;
      }
    },
    [cleanId, dbSessionId, reportId, companyName, ticker, reportData, isStreaming, consumeAgentStream]
  );

  const editUserMessage = useCallback(
    async (nodeId: string, newContent: string) => {
      const target = stateRef.current.nodes[nodeId];
      if (!target || target.role !== "user") return;
      await sendPrompt(newContent, { parentOverrideId: target.parentId });
    },
    [sendPrompt]
  );

  const regenerateMessage = useCallback(
    async (agentNodeId: string) => {
      const agentNode = stateRef.current.nodes[agentNodeId];
      if (!agentNode || agentNode.role !== "agent" || !agentNode.parentId) return;

      const userParent = stateRef.current.nodes[agentNode.parentId];
      if (!userParent || userParent.role !== "user") return;

      const newAgentId = generateId("agt");
      const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      const newAgentNode: ChatNode = {
        id: newAgentId,
        parentId: userParent.id,
        childrenIds: [],
        role: "agent",
        content: "",
        timestamp,
        status: "streaming",
      };

      setState((prev) => {
        const parent = prev.nodes[userParent.id];
        return {
          ...prev,
          nodes: {
            ...prev.nodes,
            [userParent.id]: {
              ...parent,
              childrenIds: [...parent.childrenIds, newAgentId],
            },
            [newAgentId]: newAgentNode,
          },
          activeLeafId: newAgentId,
        };
      });

      setIsStreaming(true);
      setStreamingMessageId(newAgentId);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const priorThread = extractActiveThread({
        ...stateRef.current,
        activeLeafId: userParent.parentId,
      })
        .filter((m) => !m.id.startsWith("init_"))
        .map((m) => ({
          role: m.role as "user" | "agent",
          content: m.content,
        }));

      try {
        const livePayload = ticker ? buildLiveWorkspacePayload(ticker) : undefined;
        let workspaceContext: string | undefined;
        try {
          workspaceContext = buildLiveWorkspaceContextMarkdown(
            ticker || undefined,
            18000,
            livePayload?.activeVersionTag
          );
        } catch {}

        const response = await fetch("/api/agent/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream, application/json",
          },
          signal: controller.signal,
          body: JSON.stringify({
            sessionId: dbSessionId || cleanId,
            reportId,
            prompt: userParent.content,
            history: priorThread,
            companyName,
            ticker,
            reportData,
            workspaceContext,
            liveWorkspace: livePayload,
            userNodeId: userParent.id,
            agentNodeId: newAgentId,
            parentNodeId: userParent.parentId,
            currentPersona: "institutional",
            stream: true,
          }),
        });

        if (!response.ok) {
          throw new Error(`Server returned HTTP ${response.status}`);
        }

        await consumeAgentStream(response, newAgentId);
      } catch {
        if (!controller.signal.aborted) {
          setState((prev) => ({
            ...prev,
            nodes: {
              ...prev.nodes,
              [newAgentId]: {
                ...prev.nodes[newAgentId],
                content: "⚠️ Failed to regenerate response. Please try again.",
                status: "error",
              },
            },
          }));
        }
      } finally {
        setIsStreaming(false);
        setStreamingMessageId(null);
        abortControllerRef.current = null;
      }
    },
    [cleanId, dbSessionId, reportId, companyName, ticker, reportData, consumeAgentStream]
  );

  // Diff-Card Confirmation & One-Click Undo Handlers (pure state update outside React StrictMode double-invoked updaters)
  const commitUpdatedPatch = useCallback(
    (nodeId: string, patchId: string, updatedPatch: WorkspacePatchProposal) => {
      const currentNode = stateRef.current.nodes[nodeId];
      if (!currentNode || !currentNode.workspacePatches) return;
      const nextPatchesForDb = currentNode.workspacePatches.map((p) =>
        p.id === patchId ? updatedPatch : p
      );

      setState((prev) => {
        const node = prev.nodes[nodeId];
        if (!node || !node.workspacePatches) return prev;
        return {
          ...prev,
          nodes: {
            ...prev.nodes,
            [nodeId]: {
              ...node,
              workspacePatches: node.workspacePatches.map((p) =>
                p.id === patchId ? updatedPatch : p
              ),
            },
          },
        };
      });

      if (dbSessionId) {
        fetch("/api/agent/chat", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: dbSessionId,
            clientNodeId: nodeId,
            workspacePatches: nextPatchesForDb,
          }),
        }).catch(() => null);
      }
    },
    [dbSessionId]
  );

  const applyPatch = useCallback(
    (nodeId: string, patchId: string) => {
      const target = stateRef.current.nodes[nodeId]?.workspacePatches?.find(
        (p) => p.id === patchId
      );
      if (!target || target.status === "applied") return;
      const applied = applyWorkspacePatchClient(ticker || target.ticker, target, {
        reportData,
        onUpdateReportData,
      });
      commitUpdatedPatch(nodeId, patchId, applied);
    },
    [ticker, reportData, onUpdateReportData, commitUpdatedPatch]
  );

  const undoPatch = useCallback(
    (nodeId: string, patchId: string) => {
      const target = stateRef.current.nodes[nodeId]?.workspacePatches?.find(
        (p) => p.id === patchId
      );
      if (!target || target.status !== "applied") return;
      const undone = undoWorkspacePatchClient(ticker || target.ticker, target, {
        reportData,
        onUpdateReportData,
      });
      commitUpdatedPatch(nodeId, patchId, undone);
    },
    [ticker, reportData, onUpdateReportData, commitUpdatedPatch]
  );

  const dismissPatch = useCallback(
    (nodeId: string, patchId: string) => {
      const target = stateRef.current.nodes[nodeId]?.workspacePatches?.find(
        (p) => p.id === patchId
      );
      if (!target) return;
      commitUpdatedPatch(nodeId, patchId, { ...target, status: "dismissed" });
    },
    [commitUpdatedPatch]
  );

  const addCustomTurn = useCallback(
    (
      userContent: string,
      agentReply: string,
      appliedChanges?: { field: string; from: unknown; to: unknown; reason: string }[]
    ) => {
      const currentState = stateRef.current;
      const parentId = currentState.activeLeafId;
      const userMsgId = generateId("usr");
      const agentMsgId = generateId("agt");
      const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      const userNode: ChatNode = {
        id: userMsgId,
        parentId,
        childrenIds: [agentMsgId],
        role: "user",
        content: userContent,
        timestamp,
        status: "idle",
      };

      const agentNode: ChatNode = {
        id: agentMsgId,
        parentId: userMsgId,
        childrenIds: [],
        role: "agent",
        content: agentReply,
        timestamp,
        status: "idle",
        appliedChanges,
      };

      setState((prev) => {
        const nextNodes = { ...prev.nodes, [userMsgId]: userNode, [agentMsgId]: agentNode };
        const nextRootIds = [...prev.rootIds];
        if (parentId && nextNodes[parentId]) {
          const parent = nextNodes[parentId];
          nextNodes[parentId] = {
            ...parent,
            childrenIds: [...parent.childrenIds, userMsgId],
          };
        } else if (!parentId) {
          nextRootIds.push(userMsgId);
        }

        return {
          nodes: nextNodes,
          rootIds: nextRootIds,
          activeLeafId: agentMsgId,
        };
      });
    },
    []
  );

  const clearHistory = useCallback(() => {
    stopGeneration();
    try {
      localStorage.removeItem(storageKey);
    } catch {}

    if (dbSessionId || ticker) {
      const q = dbSessionId
        ? `sessionId=${encodeURIComponent(dbSessionId)}`
        : `ticker=${encodeURIComponent(ticker)}`;
      fetch(`/api/agent/chat?${q}`, { method: "DELETE" }).catch(() => null);
    }

    const initId = generateId("init");
    const initNode: ChatNode = {
      id: initId,
      parentId: null,
      childrenIds: [],
      role: "agent",
      content: `Hello! I am your **AI Research Agent** for **${companyName || "the target equity"}**.\n\nYou can ask questions or instruct me to inspect or modify workspace assumptions with one-click Undo.`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      status: "idle",
    };

    setState({
      nodes: { [initId]: initNode },
      rootIds: [initId],
      activeLeafId: initId,
    });
  }, [storageKey, dbSessionId, ticker, companyName, stopGeneration]);

  return {
    state,
    activeThread,
    dbSessionId,
    memories,
    liveTelemetry,
    isStreaming,
    streamingMessageId,
    sendPrompt,
    stopGeneration,
    editUserMessage,
    regenerateMessage,
    switchBranch,
    getBranchInfo,
    applyPatch,
    undoPatch,
    dismissPatch,
    refreshMemories,
    addCustomTurn,
    clearHistory,
  };
}
