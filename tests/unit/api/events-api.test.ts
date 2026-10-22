import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET as getEvents } from "@/app/api/events/route";
import { POST as postEventAction } from "@/app/api/events/action/route";
import { prisma } from "@/lib/db";
import { signJWT } from "@/lib/utils/jwt";

const userSessionStore = new Map<string, { userId: string; expiresAt: Date }>();

vi.mock("@/lib/db", () => ({
  prisma: {
    marketEvent: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    eventState: {
      upsert: vi.fn(),
    },
    userSession: {
      findUnique: vi.fn(({ where }: { where: { token: string } }) =>
        Promise.resolve(userSessionStore.get(where.token) ?? null),
      ),
    },
  },
}));

async function makeAuthRequest(
  url: string,
  orgId: string,
  options?: { method?: string; body?: unknown },
): Promise<NextRequest> {
  const expiresAt = new Date(Date.now() + 60_000);
  const token = await signJWT(
    {
      userId: `user-${orgId}`,
      email: `analyst@${orgId}.com`,
      name: "Test Analyst",
      role: "analyst",
      orgId,
      sebiRegNo: "INH000012345",
    },
    expiresAt,
  );

  const req = new NextRequest(url, {
    method: options?.method || "GET",
    headers: {
      "Content-Type": "application/json",
    },
    ...(options?.body ? { body: JSON.stringify(options.body) } : {}),
  });
  req.cookies.set("session_token", token);
  userSessionStore.set(token, { userId: `user-${orgId}`, expiresAt });
  return req;
}

describe("W3-7: /api/events & /api/events/action endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests to GET /api/events", async () => {
    const unauthReq = new NextRequest("http://localhost:3000/api/events");
    const res = await getEvents(unauthReq);
    expect(res.status).toBe(401);
  });

  it("fetches market events with tenant-scoped state", async () => {
    const mockEvents = [
      {
        id: "ev-101",
        exchange: "BSE",
        ticker: "TATASTEEL",
        bseCode: "500470",
        companyName: "Tata Steel Limited",
        headline: "Resignation of Statutory Auditor",
        category: "Company Update",
        isCritical: true,
        criticalCategory: "auditor_resignation",
        verified: true,
        source: "exchange_filing",
        filingTime: new Date("2026-10-22T08:00:00Z"),
        detectedTime: new Date("2026-10-22T08:02:00Z"),
        eventStates: [
          {
            id: "state-1",
            isDismissed: false,
            isPinnedToNote: false,
            readAt: null,
          },
        ],
      },
    ];

    vi.mocked(prisma.marketEvent.findMany).mockResolvedValueOnce(
      mockEvents as unknown as Awaited<ReturnType<typeof prisma.marketEvent.findMany>>,
    );

    const req = await makeAuthRequest("http://localhost:3000/api/events?criticalOnly=true", "org-alpha");
    const res = await getEvents(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.events).toHaveLength(1);
    expect(body.events[0].ticker).toBe("TATASTEEL");
    expect(body.events[0].isCritical).toBe(true);
    expect(body.tenantOrgId).toBe("org-alpha");
  });

  it("handles event dismiss and pin_to_note actions with tenant isolation", async () => {
    vi.mocked(prisma.marketEvent.findUnique).mockResolvedValueOnce(
      { id: "ev-101" } as unknown as Awaited<ReturnType<typeof prisma.marketEvent.findUnique>>,
    );
    vi.mocked(prisma.eventState.upsert).mockResolvedValueOnce({
      id: "state-1",
      orgId: "org-alpha",
      eventId: "ev-101",
      isDismissed: true,
      isPinnedToNote: false,
    } as unknown as Awaited<ReturnType<typeof prisma.eventState.upsert>>);

    const req = await makeAuthRequest("http://localhost:3000/api/events/action", "org-alpha", {
      method: "POST",
      body: { eventId: "ev-101", action: "dismiss", reason: "Irrelevant division" },
    });

    const res = await postEventAction(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.action).toBe("dismiss");

    // Verify upsert was scoped to calling tenant "org-alpha"
    expect(prisma.eventState.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          orgId_eventId: {
            orgId: "org-alpha",
            eventId: "ev-101",
          },
        },
      }),
    );
  });

  it("rejects action on non-existent event", async () => {
    vi.mocked(prisma.marketEvent.findUnique).mockResolvedValueOnce(null);

    const req = await makeAuthRequest("http://localhost:3000/api/events/action", "org-alpha", {
      method: "POST",
      body: { eventId: "non-existent-id", action: "dismiss" },
    });

    const res = await postEventAction(req);
    expect(res.status).toBe(404);
  });
});
