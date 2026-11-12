import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { signJWT } from "@/lib/utils/jwt";
import {
  GENESIS_CHAIN_HASH,
  sha256HexSync,
  computeChangelogRecordHash,
  verifyChangelogChain,
  calculateChangeDelta,
  diffChangelogRevisions,
  formatChangelogCsv,
  type ChangelogChainItem,
} from "@/lib/workspace/changelogChain";
import {
  resetWorkspaceStores,
  getWorkspaceChangelog,
  appendWorkspaceChangelogEvent,
  annotateWorkspaceChangelogEvent,
  rollbackWorkspaceToEvent,
  getWorkspaceWorkbook,
} from "@/lib/workspace/workspaceManager";
import {
  GET as getChangelogApi,
  POST as postChangelogApi,
} from "@/app/api/workspace/[ticker]/changelog/route";

const userSessionStore = new Map<string, { userId: string; expiresAt: Date }>();
const workspaceStore = new Map<
  string,
  { id: string; ticker: string; orgId: string | null; companyName: string; currentVersion: string }
>();
const changeEventStore = new Map<
  string,
  {
    id: string;
    workspaceId: string;
    orgId: string | null;
    ticker: string;
    sequenceNumber: number;
    eventType: string;
    versionTag: string;
    title: string;
    triggerType: string;
    triggerSource: string;
    filingRef: string | null;
    exchange: string | null;
    actorId: string | null;
    actorName: string;
    actorRole: string;
    actorSebiRegNo: string | null;
    recordHash: string;
    previousHash: string;
    changesJson: unknown;
    valuationJson: unknown;
    notesJson: unknown;
    createdAt: Date;
  }
>();
const estimateChangeStore: Array<Record<string, unknown>> = [];

vi.mock("@/lib/db", () => ({
  prisma: {
    userSession: {
      findUnique: vi.fn(({ where }: { where: { token: string } }) =>
        Promise.resolve(userSessionStore.get(where.token) ?? null)
      ),
    },
    companyWorkspace: {
      findUnique: vi.fn(
        ({
          where,
        }: {
          where: { id?: string; orgId_ticker?: { orgId: string; ticker: string } };
        }) => {
          if (where.id) return Promise.resolve(workspaceStore.get(where.id) ?? null);
          if (where.orgId_ticker) {
            for (const ws of workspaceStore.values()) {
              if (
                ws.orgId === where.orgId_ticker.orgId &&
                ws.ticker === where.orgId_ticker.ticker
              ) {
                return Promise.resolve(ws);
              }
            }
          }
          return Promise.resolve(null);
        }
      ),
      findFirst: vi.fn(({ where }: { where: { ticker?: string; orgId?: string } }) => {
        for (const ws of workspaceStore.values()) {
          if (
            (!where.ticker || ws.ticker === where.ticker) &&
            (!where.orgId || ws.orgId === where.orgId)
          ) {
            return Promise.resolve(ws);
          }
        }
        return Promise.resolve(null);
      }),
      upsert: vi.fn(
        ({
          where,
          create,
        }: {
          where: { orgId_ticker?: { orgId: string; ticker: string } };
          create: { ticker: string; orgId?: string | null; companyName: string; currentVersion?: string };
        }) => {
          if (where.orgId_ticker) {
            for (const ws of workspaceStore.values()) {
              if (
                ws.orgId === where.orgId_ticker.orgId &&
                ws.ticker === where.orgId_ticker.ticker
              ) {
                return Promise.resolve(ws);
              }
            }
          }
          const id = `ws-${workspaceStore.size + 1}`;
          const ws = {
            id,
            ticker: create.ticker,
            orgId: create.orgId ?? null,
            companyName: create.companyName,
            currentVersion: create.currentVersion || "v1",
          };
          workspaceStore.set(id, ws);
          return Promise.resolve(ws);
        }
      ),
      create: vi.fn(
        ({
          data,
        }: {
          data: { ticker: string; orgId?: string | null; companyName: string; currentVersion?: string };
        }) => {
          const id = `ws-${workspaceStore.size + 1}`;
          const ws = {
            id,
            ticker: data.ticker,
            orgId: data.orgId ?? null,
            companyName: data.companyName,
            currentVersion: data.currentVersion || "v1",
          };
          workspaceStore.set(id, ws);
          return Promise.resolve(ws);
        }
      ),
    },
    workspaceChangeEvent: {
      findMany: vi.fn(
        ({
          where,
          take = 100,
        }: {
          where: { workspaceId?: string; ticker?: string; orgId?: string | null };
          take?: number;
        }) => {
          const rows = Array.from(changeEventStore.values())
            .filter(
              (r) =>
                (!where.workspaceId || r.workspaceId === where.workspaceId) &&
                (!where.ticker || r.ticker === where.ticker) &&
                (where.orgId === undefined || r.orgId === where.orgId)
            )
            .sort((a, b) => b.sequenceNumber - a.sequenceNumber || b.createdAt.getTime() - a.createdAt.getTime())
            .slice(0, take);
          return Promise.resolve(rows);
        }
      ),
      findFirst: vi.fn(
        ({
          where,
        }: {
          where: { id?: string; workspaceId?: string; ticker?: string; orgId?: string | null };
        }) => {
          const rows = Array.from(changeEventStore.values())
            .filter(
              (r) =>
                (!where.id || r.id === where.id) &&
                (!where.workspaceId || r.workspaceId === where.workspaceId) &&
                (!where.ticker || r.ticker === where.ticker) &&
                (where.orgId === undefined || r.orgId === where.orgId)
            )
            .sort((a, b) => b.sequenceNumber - a.sequenceNumber || b.createdAt.getTime() - a.createdAt.getTime());
          return Promise.resolve(rows[0] ?? null);
        }
      ),
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(changeEventStore.get(where.id) ?? null)
      ),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const id = `chg-${changeEventStore.size + 1}`;
        const row = {
          id,
          workspaceId: data.workspaceId as string,
          orgId: (data.orgId as string | null) ?? null,
          ticker: data.ticker as string,
          sequenceNumber: Number(data.sequenceNumber ?? changeEventStore.size + 1),
          eventType: data.eventType as string,
          versionTag: data.versionTag as string,
          title: data.title as string,
          triggerType: data.triggerType as string,
          triggerSource: data.triggerSource as string,
          filingRef: (data.filingRef as string | null) ?? null,
          exchange: (data.exchange as string | null) ?? null,
          actorId: (data.actorId as string | null) ?? null,
          actorName: data.actorName as string,
          actorRole: data.actorRole as string,
          actorSebiRegNo: (data.actorSebiRegNo as string | null) ?? null,
          recordHash: data.recordHash as string,
          previousHash: data.previousHash as string,
          changesJson: data.changesJson ?? [],
          valuationJson: data.valuationJson ?? null,
          notesJson: data.notesJson ?? [],
          createdAt: (data.createdAt as Date) || new Date(Date.now() + changeEventStore.size * 1000),
        };
        changeEventStore.set(id, row);
        return Promise.resolve(row);
      }),
      update: vi.fn(
        ({ where, data }: { where: { id: string }; data: { notesJson?: unknown } }) => {
          const existing = changeEventStore.get(where.id);
          if (!existing) throw new Error("Not found");
          const updated = {
            ...existing,
            notesJson: data.notesJson !== undefined ? data.notesJson : existing.notesJson,
          };
          changeEventStore.set(where.id, updated);
          return Promise.resolve(updated);
        }
      ),
    },
    estimateChange: {
      findMany: vi.fn(() => Promise.resolve(estimateChangeStore)),
    },
  },
}));

async function authCookie(
  userId: string,
  orgId: string,
  role: "admin" | "analyst" | "reviewer" = "analyst"
) {
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const token = await signJWT(
    {
      userId,
      orgId,
      role,
      email: `${userId}@desk.equigen.in`,
      name: userId,
      sebiRegNo: null,
    },
    expiresAt
  );
  userSessionStore.set(token, {
    userId,
    expiresAt,
  });
  return `session_token=${token}`;
}

const memoryLocalStorage = new Map<string, string>();
if (typeof globalThis.localStorage === "undefined") {
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (k: string) => memoryLocalStorage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memoryLocalStorage.set(k, v);
      },
      removeItem: (k: string) => {
        memoryLocalStorage.delete(k);
      },
      clear: () => {
        memoryLocalStorage.clear();
      },
    },
    configurable: true,
  });
}

describe("SHA-256 Cryptographic Changelog Chain & Audit History", () => {
  beforeEach(() => {
    resetWorkspaceStores();
    memoryLocalStorage.clear();
    localStorage.clear();
    userSessionStore.clear();
    workspaceStore.clear();
    changeEventStore.clear();
    estimateChangeStore.length = 0;
  });

  it("produces bit-exact FIPS 180-4 SHA-256 digests matching node:crypto for ASCII and UTF-8 inputs", () => {
    const samples = [
      "",
      "equigen",
      "RELIANCE|v3|Jio ARPU ₹208.50 (+6.9%) — SEBI RA INH000084321",
      JSON.stringify({ ticker: "RELIANCE", tp: 1243, prev: GENESIS_CHAIN_HASH }),
    ];
    for (const s of samples) {
      const nodeDigest = crypto.createHash("sha256").update(s, "utf8").digest("hex");
      expect(sha256HexSync(s)).toBe(nodeDigest);
    }
  });

  it("verifies authentic SHA-256 linked chains and detects both payload tampering and broken previousHash links", () => {
    const ts1 = "2026-11-12T04:00:00.000Z";
    const changes1 = [
      {
        cellId: "Assumptions!C2",
        metric: "Jio ARPU FY26E (₹/month)",
        sheet: "Assumptions",
        oldValue: "₹181.70",
        newValue: "₹195.10",
        delta: "+7.4%",
        reason: "Tariff hike flow-through",
      },
    ];
    const hash1 = computeChangelogRecordHash({
      previousHash: GENESIS_CHAIN_HASH,
      ticker: "RELIANCE",
      versionTag: "v2.0",
      eventType: "version_commit",
      title: "Jio ARPU Upgrade",
      actorName: "Vikram Malhotra",
      triggerSource: "BSE Q2 Results",
      isoTimestamp: ts1,
      changes: changes1,
      valuationImpact: { priorTP: "₹1,015", newTP: "₹1,077", deltaPct: "+6.1%" },
    });

    const ts2 = "2026-11-12T04:10:00.000Z";
    const changes2 = [
      {
        cellId: "Assumptions!C3",
        metric: "Retail Store Growth",
        sheet: "Assumptions",
        oldValue: "12.0%",
        newValue: "14.5%",
        delta: "+2.5%",
        reason: "Store rollout guidance",
      },
    ];
    const hash2 = computeChangelogRecordHash({
      previousHash: hash1,
      ticker: "RELIANCE",
      versionTag: "v2.1",
      eventType: "manual_edit",
      title: "Retail Footprint Calibration",
      actorName: "Analyst",
      triggerSource: "Direct Grid Edit",
      isoTimestamp: ts2,
      changes: changes2,
    });

    const eventsDescending: ChangelogChainItem[] = [
      {
        id: "evt-2",
        date: "12 Nov 2026",
        eventType: "manual_edit",
        versionTag: "v2.1",
        isoTimestamp: ts2,
        title: "Retail Footprint Calibration",
        trigger: { type: "manual", source: "Direct Grid Edit" },
        actor: { name: "Analyst", role: "Equity Research Analyst" },
        recordHash: hash2,
        previousHash: hash1,
        hashVersion: 2,
        isVerifiedChain: true,
        changes: changes2,
      },
      {
        id: "evt-1",
        date: "12 Nov 2026",
        eventType: "version_commit",
        versionTag: "v2.0",
        isoTimestamp: ts1,
        title: "Jio ARPU Upgrade",
        trigger: { type: "filing", source: "BSE Q2 Results" },
        actor: { name: "Vikram Malhotra", role: "Lead Analyst" },
        recordHash: hash1,
        previousHash: GENESIS_CHAIN_HASH,
        hashVersion: 2,
        isVerifiedChain: true,
        changes: changes1,
        valuationImpact: { priorTP: "₹1,015", newTP: "₹1,077", deltaPct: "+6.1%" },
      },
    ];

    const okReport = verifyChangelogChain(eventsDescending, "RELIANCE");
    expect(okReport.isValid).toBe(true);
    expect(okReport.brokenLinks).toHaveLength(0);
    expect(okReport.nodeStatus["evt-1"]).toBe("verified");
    expect(okReport.nodeStatus["evt-2"]).toBe("verified");
    expect(okReport.verifiedCount).toBe(2);

    // 1) Payload tamper check on evt-1
    const tampered = structuredClone(eventsDescending);
    tampered[1].changes[0].newValue = "₹999.00";
    const tamperReport = verifyChangelogChain(tampered, "RELIANCE");
    expect(tamperReport.isValid).toBe(false);
    expect(tamperReport.nodeStatus["evt-1"]).toBe("broken");
    expect(tamperReport.brokenLinks[0].eventId).toBe("evt-1");

    // 2) Broken previousHash link check on evt-2
    const brokenLink = structuredClone(eventsDescending);
    brokenLink[0].previousHash = "0".repeat(64);
    const brokenReport = verifyChangelogChain(brokenLink, "RELIANCE");
    expect(brokenReport.isValid).toBe(false);
    expect(brokenReport.nodeStatus["evt-2"]).toBe("broken");
    expect(brokenReport.brokenLinks[0]).toMatchObject({
      eventId: "evt-2",
      expectedPreviousHash: hash1,
      actualPreviousHash: "0".repeat(64),
    });
  });

  it("tracks manual edits, AI Copilot patches, annotations, side-by-side diffs, CSV exports, and audit-safe rollbacks", () => {
    const first = appendWorkspaceChangelogEvent("RELIANCE", {
      eventType: "manual_edit",
      title: "Edited Jio ARPU in Grid",
      triggerType: "manual",
      triggerSource: "Interactive Excel Grid",
      actorName: "Meghana",
      actorRole: "Senior Analyst",
      changes: [
        {
          cellId: "Assumptions!C2",
          metric: "Jio ARPU FY26E (₹/month)",
          sheet: "Assumptions",
          oldValue: "₹195.10",
          newValue: "₹210.00",
          oldFormula: "=195.1",
          newFormula: "=210.0",
          delta: calculateChangeDelta("₹195.10", "₹210.00").delta,
          reason: "Direct analyst calibration",
        },
      ],
    });

    expect(first.hashVersion).toBe(2);
    expect(first.recordHash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.changes[0].delta).toBe("+14.9 (+7.64%)");

    const note = annotateWorkspaceChangelogEvent("RELIANCE", first.id, {
      author: "Vikram Malhotra",
      role: "Head of Research",
      note: "Verified against Q2FY26 presentation slide 14.",
    });
    expect(note?.note).toContain("Verified against Q2FY26");

    const second = appendWorkspaceChangelogEvent("RELIANCE", {
      eventType: "copilot_patch",
      title: "AI Copilot: Updated Jio ARPU to ₹225.00",
      triggerType: "ai_copilot",
      triggerSource: "AI Copilot Diff-Card",
      actorName: "Analyst + Copilot",
      actorRole: "Equity Research Analyst",
      changes: [
        {
          cellId: "Assumptions!C2",
          metric: "Jio ARPU FY26E (₹/month)",
          sheet: "Assumptions",
          oldValue: "₹210.00",
          newValue: "₹225.00",
          oldFormula: "=210.0",
          newFormula: "=225.0",
          delta: "+7.1%",
          reason: "Copilot tariff sensitivity",
        },
      ],
    });

    const historyBeforeRollback = getWorkspaceChangelog("RELIANCE");
    const chainCheck = verifyChangelogChain(historyBeforeRollback, "RELIANCE");
    expect(chainCheck.isValid).toBe(true);

    // Side-by-side revision diff between first and second
    const diffRows = diffChangelogRevisions(historyBeforeRollback, first.id, second.id);
    const arpuDiff = diffRows.find((r) => r.cellId === "Assumptions!C2");
    expect(arpuDiff).toBeDefined();
    expect(arpuDiff?.olderValue).toBe("₹210.00");
    expect(arpuDiff?.newerValue).toBe("₹225.00");
    expect(arpuDiff?.changedInEventIds).toContain(second.id);

    // CSV export
    const csv = formatChangelogCsv("RELIANCE", historyBeforeRollback);
    expect(csv).toContain('"Ticker","VersionTag","EventType","Timestamp"');
    expect(csv).toContain("Assumptions!C2");

    // Audit-safe Rollback of `second` restores `₹210.00` into the live Excel grid and appends an immutable `rollback` event
    const rollbackEvt = rollbackWorkspaceToEvent(
      "RELIANCE",
      second.id,
      { name: "Meghana", role: "Supervisory Override" }
    );
    expect(rollbackEvt).not.toBeNull();
    expect(rollbackEvt?.eventType).toBe("rollback");
    expect(rollbackEvt?.previousHash).toBe(second.recordHash);
    expect(rollbackEvt?.changes[0].newValue).toBe("₹210.00");

    const wb = getWorkspaceWorkbook("RELIANCE");
    expect(wb.Assumptions?.data?.C2?.value).toBe("₹210.00");
    expect(wb.Assumptions?.data?.C2?.formula).toBe("=210.0");

    const finalChain = verifyChangelogChain(getWorkspaceChangelog("RELIANCE"), "RELIANCE");
    expect(finalChain.isValid).toBe(true);
  });

  it("enforces fail-closed auth and strict orgId tenant isolation on GET/POST /api/workspace/[ticker]/changelog", async () => {
    // 1. Unauthenticated request must return 401
    const unauthReq = new NextRequest("http://localhost:3000/api/workspace/RELIANCE/changelog");
    const unauthRes = await getChangelogApi(unauthReq, {
      params: Promise.resolve({ ticker: "RELIANCE" }),
    });
    expect(unauthRes.status).toBe(401);

    // 2. Org A records an event
    const cookieOrgA = await authCookie("user-a", "org-a", "analyst");
    const cookieOrgB = await authCookie("user-b", "org-b", "analyst");

    const postReq = new NextRequest("http://localhost:3000/api/workspace/RELIANCE/changelog", {
      method: "POST",
      headers: { cookie: cookieOrgA, "content-type": "application/json" },
      body: JSON.stringify({
        action: "record",
        versionTag: "v3.1",
        eventType: "manual_edit",
        title: "Org A Private Model Update",
        triggerType: "manual",
        triggerSource: "Interactive Excel Grid",
        actorName: "User A",
        actorRole: "Analyst",
        changes: [
          {
            cellId: "Assumptions!C2",
            metric: "Jio ARPU",
            sheet: "Assumptions",
            oldValue: "₹195.10",
            newValue: "₹205.00",
            delta: "+5.1%",
            reason: "Org A proprietary channel check",
          },
        ],
      }),
    });
    const postRes = await postChangelogApi(postReq, {
      params: Promise.resolve({ ticker: "RELIANCE" }),
    });
    expect(postRes.status).toBe(201);
    const postJson = await postRes.json();
    expect(postJson.event.recordHash).toMatch(/^[0-9a-f]{64}$/);

    // 3. Org A sees its event with verified server SHA-256 chain
    const getOrgAReq = new NextRequest("http://localhost:3000/api/workspace/RELIANCE/changelog", {
      headers: { cookie: cookieOrgA },
    });
    const getOrgARes = await getChangelogApi(getOrgAReq, {
      params: Promise.resolve({ ticker: "RELIANCE" }),
    });
    expect(getOrgARes.status).toBe(200);
    const getOrgAJson = await getOrgARes.json();
    expect(getOrgAJson.events).toHaveLength(1);
    expect(getOrgAJson.events[0].title).toBe("Org A Private Model Update");
    expect(getOrgAJson.chainVerification.isValid).toBe(true);

    // 4. Org B cannot read Org A's events OR annotate Org A's event
    const getOrgBReq = new NextRequest("http://localhost:3000/api/workspace/RELIANCE/changelog", {
      headers: { cookie: cookieOrgB },
    });
    const getOrgBRes = await getChangelogApi(getOrgBReq, {
      params: Promise.resolve({ ticker: "RELIANCE" }),
    });
    expect(getOrgBRes.status).toBe(200);
    const getOrgBJson = await getOrgBRes.json();
    expect(getOrgBJson.events).toHaveLength(0);

    const crossAnnotateReq = new NextRequest(
      "http://localhost:3000/api/workspace/RELIANCE/changelog",
      {
        method: "POST",
        headers: { cookie: cookieOrgB, "content-type": "application/json" },
        body: JSON.stringify({
          action: "annotate",
          eventId: postJson.event.id,
          note: "Cross-tenant tamper attempt",
        }),
      }
    );
    const crossAnnotateRes = await postChangelogApi(crossAnnotateReq, {
      params: Promise.resolve({ ticker: "RELIANCE" }),
    });
    expect(crossAnnotateRes.status).toBe(404);
  });
});
