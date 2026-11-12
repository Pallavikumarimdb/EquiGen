/**
 * Durable 3-Tier Agent Memory Engine
 *
 * Provides PostgreSQL-backed (via Prisma) long-term memory across conversations:
 *  - analyst_preference : Global analyst formatting/methodology rules (__GLOBAL__)
 *  - company_fact       : Pinned research facts & thesis drivers per ticker
 *  - model_convention   : Valuation & spreadsheet conventions per ticker
 *  - decision_log       : Key analyst/agent decisions
 *  - extraction_hint    : Document & PDF extraction strategies per ticker
 */

import { prisma } from "@/lib/db";

export const GLOBAL_MEMORY_TICKER = "__GLOBAL__";

export type AgentMemoryScope =
  | "analyst_preference"
  | "company_fact"
  | "model_convention"
  | "decision_log"
  | "extraction_hint";

export interface AgentMemoryRecord {
  id: string;
  orgId: string;
  userId?: string | null;
  ticker: string;
  scope: AgentMemoryScope;
  key: string;
  content: string;
  pinned: boolean;
  confidence: number;
  sourceMessageId?: string | null;
  lastAccessedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertMemoryInput {
  orgId: string;
  userId?: string | null;
  ticker?: string | null;
  scope: AgentMemoryScope;
  key: string;
  content: string;
  pinned?: boolean;
  confidence?: number;
  sourceMessageId?: string | null;
}

export function normalizeMemoryTicker(ticker?: string | null): string {
  const clean = ticker?.trim().toUpperCase();
  if (!clean || clean === GLOBAL_MEMORY_TICKER) return GLOBAL_MEMORY_TICKER;
  return clean.slice(0, 32);
}

export function normalizeMemoryKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.\- ]+/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 120) || "note";
}

function mapPrismaMemory(row: {
  id: string;
  orgId: string;
  userId: string | null;
  ticker: string;
  scope: string;
  key: string;
  content: string;
  pinned: boolean;
  confidence: number;
  sourceMessageId: string | null;
  lastAccessedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}): AgentMemoryRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    userId: row.userId,
    ticker: row.ticker,
    scope: (row.scope as AgentMemoryScope) || "company_fact",
    key: row.key,
    content: row.content,
    pinned: row.pinned,
    confidence: row.confidence,
    sourceMessageId: row.sourceMessageId,
    lastAccessedAt: row.lastAccessedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Lists all relevant memories for an organization (global analyst preferences + ticker-scoped facts).
 */
export async function listAgentMemories(params: {
  orgId: string;
  ticker?: string | null;
  limit?: number;
}): Promise<AgentMemoryRecord[]> {
  if (!params.orgId) return [];
  const targetTicker = normalizeMemoryTicker(params.ticker);
  const tickerFilter =
    targetTicker === GLOBAL_MEMORY_TICKER
      ? [GLOBAL_MEMORY_TICKER]
      : [GLOBAL_MEMORY_TICKER, targetTicker];

  try {
    const delegate = (prisma as unknown as {
      agentMemory?: {
        findMany: (args: unknown) => Promise<Array<{
          id: string;
          orgId: string;
          userId: string | null;
          ticker: string;
          scope: string;
          key: string;
          content: string;
          pinned: boolean;
          confidence: number;
          sourceMessageId: string | null;
          lastAccessedAt: Date;
          createdAt: Date;
          updatedAt: Date;
        }>>;
      };
    }).agentMemory;

    if (!delegate || typeof delegate.findMany !== "function") {
      return [];
    }

    const rows = await delegate.findMany({
      where: {
        orgId: params.orgId,
        ticker: { in: tickerFilter },
      },
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
      take: params.limit ?? 50,
    });
    return rows.map(mapPrismaMemory);
  } catch (err) {
    console.error("[AgentMemory] listAgentMemories failed:", err);
    return [];
  }
}

/**
 * Upserts a durable memory record scoped by (orgId, ticker, scope, key).
 */
export async function upsertAgentMemory(input: UpsertMemoryInput): Promise<AgentMemoryRecord | null> {
  if (!input.orgId || !input.content.trim()) return null;

  const ticker =
    input.scope === "analyst_preference"
      ? GLOBAL_MEMORY_TICKER
      : normalizeMemoryTicker(input.ticker);
  const key = normalizeMemoryKey(input.key);
  const content = input.content.trim().slice(0, 1000);

  try {
    const delegate = (prisma as unknown as {
      agentMemory?: {
        upsert: (args: unknown) => Promise<{
          id: string;
          orgId: string;
          userId: string | null;
          ticker: string;
          scope: string;
          key: string;
          content: string;
          pinned: boolean;
          confidence: number;
          sourceMessageId: string | null;
          lastAccessedAt: Date;
          createdAt: Date;
          updatedAt: Date;
        }>;
      };
    }).agentMemory;

    if (!delegate || typeof delegate.upsert !== "function") {
      console.error("[AgentMemory] prisma.agentMemory delegate is missing (Prisma Client may need regenerate/server restart)");
      return null;
    }

    const row = await delegate.upsert({
      where: {
        orgId_ticker_scope_key: {
          orgId: input.orgId,
          ticker,
          scope: input.scope,
          key,
        },
      },
      update: {
        content,
        userId: input.userId ?? undefined,
        pinned: input.pinned ?? undefined,
        confidence: input.confidence ?? 1.0,
        sourceMessageId: input.sourceMessageId ?? undefined,
        lastAccessedAt: new Date(),
      },
      create: {
        orgId: input.orgId,
        userId: input.userId ?? null,
        ticker,
        scope: input.scope,
        key,
        content,
        pinned: input.pinned ?? false,
        confidence: input.confidence ?? 1.0,
        sourceMessageId: input.sourceMessageId ?? null,
      },
    });
    return mapPrismaMemory(row);
  } catch (err) {
    console.error("[AgentMemory] upsertAgentMemory failed:", err);
    return null;
  }
}

/**
 * Deletes a memory matching key/id for an orgId.
 */
export async function deleteAgentMemoryByKeyOrId(params: {
  orgId: string;
  id?: string;
  key?: string;
  ticker?: string | null;
}): Promise<boolean> {
  if (!params.orgId) return false;

  try {
    const delegate = (prisma as unknown as {
      agentMemory?: {
        deleteMany: (args: unknown) => Promise<{ count: number }>;
      };
    }).agentMemory;
    if (!delegate || typeof delegate.deleteMany !== "function") return false;

    if (params.id) {
      const res = await delegate.deleteMany({
        where: { id: params.id, orgId: params.orgId },
      });
      return res.count > 0;
    }
    if (params.key) {
      const cleanKey = normalizeMemoryKey(params.key);
      const targetTicker = normalizeMemoryTicker(params.ticker);
      const res = await delegate.deleteMany({
        where: {
          orgId: params.orgId,
          key: cleanKey,
          ticker: { in: [GLOBAL_MEMORY_TICKER, targetTicker] },
        },
      });
      return res.count > 0;
    }
    return false;
  } catch {
    return false;
  }
}

export interface DetectedMemoryIntent {
  action: "save" | "forget";
  scope: AgentMemoryScope;
  key: string;
  content: string;
  isGlobal: boolean;
}

/**
 * Deterministically detects explicit analyst memory commands like:
 *  - "Remember that I prefer EV/EBITDA multiples over P/E"
 *  - "Always use 11.5% WACC for Reliance"
 *  - "From now on, format tables in INR Cr"
 *  - "Forget my rule about..."
 */
export function extractExplicitMemoryIntent(
  prompt: string,
  ticker?: string | null
): DetectedMemoryIntent | null {
  const clean = prompt.trim();
  if (!clean || clean.length > 600) return null;

  const forgetMatch = clean.match(/^(?:please\s+)?forget\s+(?:that\s+|the\s+rule\s+about\s+|about\s+)?(.+)/i);
  if (forgetMatch) {
    const topic = forgetMatch[1].replace(/[.!?]+$/, "").trim();
    if (topic.length >= 3) {
      return {
        action: "forget",
        scope: "company_fact",
        key: normalizeMemoryKey(topic.slice(0, 60)),
        content: topic,
        isGlobal: /\b(i\s+prefer|my\s+style|always|format|currency)\b/i.test(topic),
      };
    }
  }

  const savePatterns = [
    /^(?:please\s+)?remember(?:\s+that)?[:\s]+(.+)/i,
    /^(?:from\s+now\s+on|going\s+forward)[,:\s]+(.+)/i,
    /^(?:note\s+that\s+i\s+prefer|i\s+always\s+prefer|always\s+use)[:\s]+(.+)/i,
  ];

  for (const re of savePatterns) {
    const m = clean.match(re);
    if (!m) continue;
    const fact = m[1].trim();
    if (fact.length < 6) continue;

    const mentionsGlobalStyle =
      /\b(i\s+prefer|always\s+format|in\s+my\s+notes|bullet|concise|inr\s*cr|crores|all\s+reports)\b/i.test(fact) &&
      (!ticker || !fact.toLowerCase().includes(ticker.toLowerCase()));

    const scope: AgentMemoryScope = mentionsGlobalStyle
      ? "analyst_preference"
      : /\b(wacc|margin|tax|multiple|formula|terminal\s+growth|sheet|assumption)\b/i.test(fact)
        ? "model_convention"
        : "company_fact";

    const keySeed = fact.split(/[.,;:\n]/)[0].slice(0, 56);
    return {
      action: "save",
      scope,
      key: normalizeMemoryKey(keySeed),
      content: fact,
      isGlobal: mentionsGlobalStyle,
    };
  }

  return null;
}

/**
 * Formats active durable memories for inclusion inside system context.
 */
export function formatAgentMemoriesMarkdown(memories: AgentMemoryRecord[]): string {
  if (!memories || memories.length === 0) return "";

  const globalMemories = memories.filter((m) => m.ticker === GLOBAL_MEMORY_TICKER);
  const companyMemories = memories.filter((m) => m.ticker !== GLOBAL_MEMORY_TICKER);

  const lines: string[] = ["### Persistent Analyst & Workspace Memory"];
  if (globalMemories.length > 0) {
    lines.push("**Global Analyst Preferences (apply across all companies):**");
    for (const m of globalMemories.slice(0, 12)) {
      lines.push(`- ${m.pinned ? "[PINNED] " : ""}[${m.scope}] (${m.key}): ${m.content}`);
    }
  }
  if (companyMemories.length > 0) {
    lines.push("**Active Company / Model Memory:**");
    for (const m of companyMemories.slice(0, 16)) {
      lines.push(`- ${m.pinned ? "[PINNED] " : ""}[${m.ticker} · ${m.scope}] (${m.key}): ${m.content}`);
    }
  }
  return lines.join("\n");
}

