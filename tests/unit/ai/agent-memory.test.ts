import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  extractExplicitMemoryIntent,
  formatAgentMemoriesMarkdown,
  GLOBAL_MEMORY_TICKER,
  listAgentMemories,
  upsertAgentMemory,
  deleteAgentMemoryByKeyOrId,
  AgentMemoryRecord,
} from "@/lib/ai/memory/agent-memory";
import { prisma } from "@/lib/db";

vi.mock("@/lib/db", () => {
  const rows: Array<{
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
  }> = [];

  return {
    prisma: {
      agentMemory: {
        findMany: vi.fn(async ({ where }: { where: { orgId: string; ticker: { in: string[] } } }) =>
          rows.filter((r) => r.orgId === where.orgId && where.ticker.in.includes(r.ticker))
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { orgId_ticker_scope_key: { orgId: string; ticker: string; scope: string; key: string } };
            create: {
              orgId: string;
              userId: string | null;
              ticker: string;
              scope: string;
              key: string;
              content: string;
              pinned: boolean;
              confidence: number;
              sourceMessageId: string | null;
            };
            update: {
              content: string;
              pinned?: boolean;
              confidence?: number;
            };
          }) => {
            const k = where.orgId_ticker_scope_key;
            const idx = rows.findIndex(
              (r) =>
                r.orgId === k.orgId &&
                r.ticker === k.ticker &&
                r.scope === k.scope &&
                r.key === k.key
            );
            const now = new Date();
            if (idx >= 0) {
              rows[idx] = {
                ...rows[idx],
                content: update.content,
                pinned: update.pinned ?? rows[idx].pinned,
                confidence: update.confidence ?? rows[idx].confidence,
                lastAccessedAt: now,
                updatedAt: now,
              };
              return rows[idx];
            }
            const created = {
              id: `mem-${rows.length + 1}`,
              ...create,
              lastAccessedAt: now,
              createdAt: now,
              updatedAt: now,
            };
            rows.push(created);
            return created;
          }
        ),
        deleteMany: vi.fn(async ({ where }: { where: { id?: string; orgId: string; key?: string } }) => {
          const before = rows.length;
          for (let i = rows.length - 1; i >= 0; i--) {
            const matchId = !where.id || rows[i].id === where.id;
            const matchKey = !where.key || rows[i].key === where.key;
            if (rows[i].orgId === where.orgId && matchId && matchKey) {
              rows.splice(i, 1);
            }
          }
          return { count: before - rows.length };
        }),
      },
    },
  };
});

describe("Durable Agent Memory Engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts explicit global preference intents and ticker model conventions", () => {
    const globalPref = extractExplicitMemoryIntent(
      "Remember that I prefer bullet-point EBITDA tables in INR Cr across all reports",
      "RELIANCE"
    );
    expect(globalPref).not.toBeNull();
    expect(globalPref?.action).toBe("save");
    expect(globalPref?.scope).toBe("analyst_preference");
    expect(globalPref?.isGlobal).toBe(true);

    const waccConvention = extractExplicitMemoryIntent(
      "Always use 11.5% WACC for RELIANCE DCF sensitivity",
      "RELIANCE"
    );
    expect(waccConvention).not.toBeNull();
    expect(waccConvention?.action).toBe("save");
    expect(waccConvention?.scope).toBe("model_convention");
    expect(waccConvention?.isGlobal).toBe(false);

    const forgetIntent = extractExplicitMemoryIntent("Please forget the rule about WACC");
    expect(forgetIntent).not.toBeNull();
    expect(forgetIntent?.action).toBe("forget");
    expect(forgetIntent?.key).toContain("wacc");
  });

  it("formats global analyst preferences separately from company memories with PINNED markers", () => {
    const memories: AgentMemoryRecord[] = [
      {
        id: "m1",
        orgId: "org-1",
        ticker: GLOBAL_MEMORY_TICKER,
        scope: "analyst_preference",
        key: "units",
        content: "Always express currency in INR Crores",
        pinned: true,
        confidence: 1,
        lastAccessedAt: "2026-11-12T00:00:00Z",
        createdAt: "2026-11-12T00:00:00Z",
        updatedAt: "2026-11-12T00:00:00Z",
      },
      {
        id: "m2",
        orgId: "org-1",
        ticker: "RELIANCE",
        scope: "model_convention",
        key: "jio_arpu_target",
        content: "Model Jio ARPU rising to Rs 215 by FY27E",
        pinned: false,
        confidence: 1,
        lastAccessedAt: "2026-11-12T00:00:00Z",
        createdAt: "2026-11-12T00:00:00Z",
        updatedAt: "2026-11-12T00:00:00Z",
      },
    ];

    const md = formatAgentMemoriesMarkdown(memories);
    expect(md).toContain("Global Analyst Preferences");
    expect(md).toContain("[PINNED] [analyst_preference] (units)");
    expect(md).toContain("[RELIANCE · model_convention] (jio_arpu_target)");
  });

  it("upserts, lists across global+ticker, and deletes memories via Prisma delegate", async () => {
    const globalMem = await upsertAgentMemory({
      orgId: "org-alpha",
      userId: "user-1",
      ticker: "RELIANCE",
      scope: "analyst_preference",
      key: "preferred_currency",
      content: "Display tables in INR Cr",
      pinned: true,
    });
    expect(globalMem?.ticker).toBe(GLOBAL_MEMORY_TICKER);

    const companyMem = await upsertAgentMemory({
      orgId: "org-alpha",
      userId: "user-1",
      ticker: "RELIANCE",
      scope: "company_fact",
      key: "retail_guidance",
      content: "Store count target raised by 450 stores",
    });
    expect(companyMem?.ticker).toBe("RELIANCE");

    const listed = await listAgentMemories({ orgId: "org-alpha", ticker: "RELIANCE" });
    expect(listed.map((m) => m.key)).toEqual(["preferred_currency", "retail_guidance"]);
    expect(prisma.agentMemory.findMany).toHaveBeenCalled();

    const deleted = await deleteAgentMemoryByKeyOrId({
      orgId: "org-alpha",
      key: "retail_guidance",
      ticker: "RELIANCE",
    });
    expect(deleted).toBe(true);
  });
});

