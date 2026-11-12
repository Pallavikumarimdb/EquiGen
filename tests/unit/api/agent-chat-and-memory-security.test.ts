import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { signJWT } from "@/lib/utils/jwt";
import {
  GET as getMemory,
  POST as postMemory,
  PATCH as patchMemory,
  DELETE as deleteMemory,
} from "@/app/api/agent/memory/route";
import {
  GET as getChat,
  PATCH as patchChat,
  DELETE as deleteChat,
} from "@/app/api/agent/chat/route";

const userSessionStore = new Map<string, { userId: string; expiresAt: Date }>();
const memoryStore = new Map<
  string,
  {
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
  }
>();
const sessionStore = new Map<
  string,
  {
    id: string;
    orgId: string | null;
    userId: string | null;
    ticker: string | null;
    reportId: string | null;
    activeLeafId: string | null;
    rollingSummary: string | null;
    messages: Array<Record<string, unknown>>;
    createdAt: Date;
    updatedAt: Date;
  }
>();

vi.mock("@/lib/db", () => ({
  prisma: {
    userSession: {
      findUnique: vi.fn(({ where }: { where: { token: string } }) =>
        Promise.resolve(userSessionStore.get(where.token) ?? null)
      ),
    },
    agentMemory: {
      findMany: vi.fn(({ where }: { where: { orgId: string; ticker: { in: string[] } } }) =>
        Promise.resolve(
          Array.from(memoryStore.values()).filter(
            (m) => m.orgId === where.orgId && where.ticker.in.includes(m.ticker)
          )
        )
      ),
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(memoryStore.get(where.id) ?? null)
      ),
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => {
        const now = new Date();
        const rec = {
          id: `mem-${memoryStore.size + 1}`,
          orgId: create.orgId as string,
          userId: (create.userId as string | null) ?? null,
          ticker: create.ticker as string,
          scope: create.scope as string,
          key: create.key as string,
          content: create.content as string,
          pinned: Boolean(create.pinned),
          confidence: Number(create.confidence ?? 1),
          sourceMessageId: null,
          lastAccessedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        memoryStore.set(rec.id, rec);
        return rec;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const cur = memoryStore.get(where.id)!;
        const next = { ...cur, ...data, updatedAt: new Date() };
        memoryStore.set(where.id, next);
        return next;
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const cur = memoryStore.get(where.id);
        memoryStore.delete(where.id);
        return cur;
      }),
    },
    researchSession: {
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(sessionStore.get(where.id) ?? null)
      ),
      findFirst: vi.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(
          Array.from(sessionStore.values()).find(
            (s) => s.orgId === where.orgId && (!where.ticker || s.ticker === where.ticker)
          ) ?? null
        )
      ),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const cur = sessionStore.get(where.id)!;
        const next = { ...cur, ...data, updatedAt: new Date() };
        sessionStore.set(where.id, next);
        return next;
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        sessionStore.delete(where.id);
        return { id: where.id };
      }),
    },
    conversationMessage: {
      findMany: vi.fn(async () => []),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
  },
}));

async function authHeaders(orgId: string, userId: string) {
  const expiresAt = new Date(Date.now() + 60_000);
  const token = await signJWT(
    {
      userId,
      email: `${userId}@${orgId}.example`,
      name: userId,
      role: "analyst",
      orgId,
      sebiRegNo: null,
    },
    expiresAt
  );
  userSessionStore.set(token, { userId, expiresAt });
  return {
    "Content-Type": "application/json",
    Cookie: `session_token=${token}`,
  };
}

describe("Agent Chat & Memory API Tenant Isolation", () => {
  beforeEach(() => {
    memoryStore.clear();
    sessionStore.clear();
    vi.clearAllMocks();
  });

  it("blocks unauthenticated requests (401) and cross-tenant memory mutations (403)", async () => {
    const unauthRes = await getMemory(new NextRequest("http://localhost:3000/api/agent/memory"));
    expect(unauthRes.status).toBe(401);

    const orgA = await authHeaders("org-a", "user-a");
    const orgB = await authHeaders("org-b", "user-b");

    const createRes = await postMemory(
      new NextRequest("http://localhost:3000/api/agent/memory", {
        method: "POST",
        headers: orgA,
        body: JSON.stringify({
          ticker: "RELIANCE",
          scope: "company_fact",
          content: "Org A confidential Jio note",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const memId = created.memory.id;

    const crossPatch = await patchMemory(
      new NextRequest("http://localhost:3000/api/agent/memory", {
        method: "PATCH",
        headers: orgB,
        body: JSON.stringify({ id: memId, pinned: true }),
      })
    );
    expect(crossPatch.status).toBe(403);

    const crossDelete = await deleteMemory(
      new NextRequest(`http://localhost:3000/api/agent/memory?id=${memId}`, {
        method: "DELETE",
        headers: orgB,
      })
    );
    expect(crossDelete.status).toBe(403);

    const ownerDelete = await deleteMemory(
      new NextRequest(`http://localhost:3000/api/agent/memory?id=${memId}`, {
        method: "DELETE",
        headers: orgA,
      })
    );
    expect(ownerDelete.status).toBe(200);
  });

  it("enforces tenant ownership on GET / PATCH / DELETE /api/agent/chat sessions", async () => {
    const orgA = await authHeaders("org-a", "user-a");
    const orgB = await authHeaders("org-b", "user-b");
    const sessUuid = "11111111-1111-4111-8111-111111111111";

    sessionStore.set(sessUuid, {
      id: sessUuid,
      orgId: "org-a",
      userId: "user-a",
      ticker: "RELIANCE",
      reportId: null,
      activeLeafId: "msg-1",
      rollingSummary: "Summary",
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const ownerGet = await getChat(
      new NextRequest("http://localhost:3000/api/agent/chat?ticker=RELIANCE", {
        headers: orgA,
      })
    );
    expect(ownerGet.status).toBe(200);
    const ownerBody = await ownerGet.json();
    expect(ownerBody.sessionId).toBe(sessUuid);

    const crossGet = await getChat(
      new NextRequest(`http://localhost:3000/api/agent/chat?sessionId=${sessUuid}`, {
        headers: orgB,
      })
    );
    expect(crossGet.status).toBe(403);

    const crossPatch = await patchChat(
      new NextRequest("http://localhost:3000/api/agent/chat", {
        method: "PATCH",
        headers: orgB,
        body: JSON.stringify({ sessionId: sessUuid, activeLeafId: "hijack" }),
      })
    );
    expect(crossPatch.status).toBe(403);

    const crossDelete = await deleteChat(
      new NextRequest(`http://localhost:3000/api/agent/chat?sessionId=${sessUuid}`, {
        method: "DELETE",
        headers: orgB,
      })
    );
    expect(crossDelete.status).toBe(403);
  });
});
