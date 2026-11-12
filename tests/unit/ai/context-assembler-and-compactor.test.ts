import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  assembleChatContext,
  resolveContextBudgetTokens,
} from "@/lib/ai/context-assembler";
import {
  buildDeterministicTurnDigest,
  compactAndPersistSessionSummary,
} from "@/lib/ai/context-compactor";
import { prisma } from "@/lib/db";

vi.mock("@/lib/db", () => ({
  prisma: {
    researchSession: {
      update: vi.fn(async () => ({ id: "sess-1" })),
    },
  },
}));

vi.mock("@/lib/ai/model-router", () => ({
  getModelForRequest: vi.fn(() => {
    throw new Error("Force deterministic compaction fallback in unit test");
  }),
}));

describe("Context Assembler & Persisted Rolling Compactor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("assigns tighter token budgets for Groq and larger windows for OpenAI/Anthropic", () => {
    expect(resolveContextBudgetTokens({ provider: "groq" })).toBe(11000);
    expect(resolveContextBudgetTokens({ provider: "openai" })).toBe(32000);
    expect(resolveContextBudgetTokens({ provider: "anthropic" })).toBe(32000);
    expect(resolveContextBudgetTokens({ provider: "openrouter" })).toBe(24000);
  });

  it("preserves recent turns verbatim, splits older turns to turnsToCompact, and clamps oversized telemetry", () => {
    const historyPairs: Array<[string, string]> = Array.from({ length: 12 }, (_, idx) => [
      idx % 2 === 0 ? "human" : "assistant",
      `Turn ${idx + 1}: ` + "Detailed EBITDA bridge commentary ".repeat(18),
    ]);

    const res = assembleChatContext({
      memories: [
        {
          id: "m1",
          orgId: "org-1",
          ticker: "__GLOBAL__",
          scope: "analyst_preference",
          key: "tone",
          content: "Be concise and institutional",
          pinned: true,
          confidence: 1,
          lastAccessedAt: "2026-11-12T00:00:00Z",
          createdAt: "2026-11-12T00:00:00Z",
          updatedAt: "2026-11-12T00:00:00Z",
        },
      ],
      telemetry: {
        ticker: "RELIANCE",
        activeVersionTag: "v2",
        activeSubTab: "workbook",
        activeSheetName: "Assumptions",
        selectedRange: "A1:E6",
        selectedCellValues: [
          { coord: "B2", value: 181.7, fillHex: "#FEF08A" },
          { coord: "C2", value: 195.1, formula: "=B2*1.074" },
        ],
        activeSheetCharts: [{ id: "ch1", title: "ARPU Bridge", type: "column" }],
        recentEdits: [{ sheet: "Assumptions", coord: "B2", oldValue: "180", newValue: "181.7", timestamp: "2026-11-12T00:00:00Z" }],
        updatedAt: "2026-11-12T00:00:00Z",
      },
      workspaceContext: "X".repeat(20000),
      rollingSummary: "Earlier we validated Jio ARPU expansion.",
      historyPairs,
      budgetOptions: { maxContextTokens: 1600 },
    });

    expect(res.memoryMarkdown).toContain("Be concise and institutional");
    expect(res.telemetryMarkdown).toContain("A1:E6");
    expect(res.telemetryMarkdown).toContain("ARPU Bridge");
    expect(res.workspaceSnapshot).toContain("clipped to");
    expect(res.recentTurns.length).toBeGreaterThanOrEqual(4);
    expect(res.turnsToCompact.length).toBe(historyPairs.length - res.recentTurns.length);
  });

  it("builds deterministic digests and persists compacted summary to ResearchSession", async () => {
    const turns: Array<[string, string]> = [
      ["human", "Check Reliance Q2FY26 Jio ARPU and Capex assumptions."],
      ["assistant", "Jio ARPU rose 7.4% to Rs 195.10 and Capex % trimmed by 30 bps."],
      ["human", "Compute fair value under 11.5% WACC."],
    ];
    const digest = buildDeterministicTurnDigest(turns);
    expect(digest).toContain("**HUMAN**");
    expect(digest).toContain("Jio ARPU");

    const summary = await compactAndPersistSessionSummary({
      sessionId: "sess-123",
      turns,
      existingSummary: "Initial model onboarding.",
    });

    expect(summary).toContain("Jio ARPU");
    expect(prisma.researchSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "sess-123" },
        data: expect.objectContaining({
          rollingSummary: expect.stringContaining("Jio ARPU"),
        }),
      })
    );
  });
});

