/**
 * Token-Budgeted Context Assembler
 *
 * Allocates deterministic character/token budgets across:
 *   1. Persistent Analyst & Company Memory (AgentMemory)
 *   2. Real-time Screen Telemetry (active sheet, range A1:E6, unsaved edits, active doc)
 *   3. Workspace Snapshot / L0 Index
 *   4. Persisted Rolling Session Summary
 *   5. Recent Verbatim Conversation Turns
 */

import {
  AgentMemoryRecord,
  formatAgentMemoriesMarkdown,
} from "@/lib/ai/memory/agent-memory";
import {
  formatLiveTelemetryMarkdown,
  LiveWorkspaceTelemetry,
} from "@/lib/workspace/liveWorkspaceTelemetry";

export interface ContextBudgetOptions {
  provider?: string;
  modelName?: string;
  maxContextTokens?: number;
}

export interface AssembledContextResult {
  memoryMarkdown: string;
  telemetryMarkdown: string;
  workspaceSnapshot: string;
  rollingSummaryMarkdown: string;
  recentTurns: Array<[string, string]>;
  turnsToCompact: Array<[string, string]>;
  estimatedTokens: number;
}

export function estimateTokenCount(text: string): number {
  return Math.ceil((text || "").length / 4);
}

/**
 * Estimates a safe prompt token budget based on provider/model tier so fast Groq
 * tiers avoid 413/429 while high-context models (OpenAI/Anthropic/OpenRouter) use larger windows.
 */
export function resolveContextBudgetTokens(opts: ContextBudgetOptions = {}): number {
  if (opts.maxContextTokens && opts.maxContextTokens > 1000) {
    return opts.maxContextTokens;
  }
  const provider = (opts.provider || "groq").toLowerCase();
  if (provider === "anthropic" || provider === "openai") return 32000;
  if (provider === "openrouter") return 24000;
  return 11000; // Groq TPM-safe budget leaving headroom for tool outputs & completion
}

function clampSection(text: string, maxChars: number, label: string): string {
  const clean = text.trim();
  if (!clean) return "";
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars)}\n... [${label} clipped to ${maxChars} chars — use workspace tools for full range]`;
}

export function assembleChatContext(params: {
  memories: AgentMemoryRecord[];
  telemetry?: LiveWorkspaceTelemetry | null;
  workspaceContext?: string;
  rollingSummary?: string | null;
  historyPairs: Array<[string, string]>;
  budgetOptions?: ContextBudgetOptions;
}): AssembledContextResult {
  const totalTokenBudget = resolveContextBudgetTokens(params.budgetOptions);
  const totalCharBudget = totalTokenBudget * 4;

  // Allocate explicit deterministic shares
  const memoryBudget = Math.floor(totalCharBudget * 0.14);
  const telemetryBudget = Math.floor(totalCharBudget * 0.16);
  const workspaceBudget = Math.floor(totalCharBudget * 0.3);
  const summaryBudget = Math.floor(totalCharBudget * 0.12);
  const historyBudget = Math.floor(totalCharBudget * 0.28);

  const memoryMarkdown = clampSection(
    formatAgentMemoriesMarkdown(params.memories),
    memoryBudget,
    "Memory"
  );

  const telemetryMarkdown = clampSection(
    formatLiveTelemetryMarkdown(params.telemetry || null),
    telemetryBudget,
    "Live Telemetry"
  );

  const workspaceSnapshot = clampSection(
    params.workspaceContext || "",
    workspaceBudget,
    "Workspace Snapshot"
  );

  const rollingSummaryMarkdown = params.rollingSummary?.trim()
    ? clampSection(
        `### Prior Conversation Memory Summary\n${params.rollingSummary.trim()}`,
        summaryBudget,
        "Session Summary"
      )
    : "";

  // Preserve most recent verbatim turns within historyBudget (always keep at least last 4 turns if possible)
  const pairs = params.historyPairs.filter(([, content]) => Boolean(content?.trim()));
  const minRecentCount = Math.min(pairs.length, 4);
  let splitIdx = pairs.length;
  let runningChars = 0;

  for (let i = pairs.length - 1; i >= 0; i--) {
    const turnLen = pairs[i][1].length + 24;
    const countFromEnd = pairs.length - i;
    if (countFromEnd <= minRecentCount || runningChars + turnLen <= historyBudget) {
      runningChars += turnLen;
      splitIdx = i;
    } else {
      break;
    }
  }

  const turnsToCompact = pairs.slice(0, splitIdx);
  const recentTurns = pairs.slice(splitIdx);

  const combinedLen =
    memoryMarkdown.length +
    telemetryMarkdown.length +
    workspaceSnapshot.length +
    rollingSummaryMarkdown.length +
    runningChars;

  return {
    memoryMarkdown,
    telemetryMarkdown,
    workspaceSnapshot,
    rollingSummaryMarkdown,
    recentTurns,
    turnsToCompact,
    estimatedTokens: estimateTokenCount("x".repeat(combinedLen)),
  };
}

