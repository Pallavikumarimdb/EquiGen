import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { signJWT } from "@/lib/utils/jwt";
import { POST as whatIfApprovePost } from "@/app/api/what-if/approve/route";
import { POST as excelImportPost } from "@/app/api/excel/import/route";
import { GET as tenantKeysGet, DELETE as tenantKeysDelete } from "@/app/api/settings/tenant-keys/route";
import { resetRateLimits } from "@/lib/utils/rate-limit";

// In-memory test state
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const reportStore = new Map<string, any>();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tenantKeyStore = new Map<string, any>();
const userSessionStore = new Map<string, { userId: string; expiresAt: Date }>();

vi.mock("@/lib/db", () => ({
  prisma: {
    userSession: {
      findUnique: vi.fn(({ where }: { where: { token: string } }) =>
        Promise.resolve(userSessionStore.get(where.token) ?? null)
      ),
    },
    reportHistory: {
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(reportStore.get(where.id) ?? null)
      ),
    },
    estimateChange: {
      create: vi.fn(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: `chg-${Date.now()}`, ...data })
      ),
    },
    tenantApiKey: {
      findMany: vi.fn(({ where }: { where: { orgId: string } }) => {
        const matches = [];
        for (const rec of tenantKeyStore.values()) {
          if (rec.orgId === where.orgId) matches.push(rec);
        }
        return Promise.resolve(matches);
      }),
      findFirst: vi.fn(({ where }: { where: { id: string; orgId: string } }) => {
        for (const rec of tenantKeyStore.values()) {
          if (rec.id === where.id && rec.orgId === where.orgId) return Promise.resolve(rec);
        }
        return Promise.resolve(null);
      }),
      findUnique: vi.fn(({ where }: { where: { keyHash: string } }) => {
        for (const rec of tenantKeyStore.values()) {
          if (rec.keyHash === where.keyHash) return Promise.resolve(rec);
        }
        return Promise.resolve(null);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const rec = tenantKeyStore.get(where.id);
        if (rec) Object.assign(rec, data);
        return Promise.resolve(rec ?? null);
      }),
    },
  },
}));

async function makeSessionReq(
  url: string,
  method: string,
  orgId: string,
  role = "analyst",
  body?: unknown
): Promise<NextRequest> {
  const expiresAt = new Date(Date.now() + 60_000);
  const token = await signJWT(
    {
      userId: `user-${orgId}`,
      email: `analyst@${orgId}.com`,
      name: "Test Analyst",
      role,
      orgId,
      sebiRegNo: "INH000012345",
    },
    expiresAt
  );

  userSessionStore.set(token, { userId: `user-${orgId}`, expiresAt });

  const headers = new Headers();
  headers.set("cookie", `session_token=${token}`);
  if (body) {
    headers.set("content-type", "application/json");
  }

  const req = new NextRequest(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  return req;
}

describe("Multi-Route Tenant Isolation Regression Suite (Week 11: W11-1)", () => {
  beforeEach(() => {
    resetRateLimits();
    reportStore.clear();
    tenantKeyStore.clear();
    userSessionStore.clear();

    // Firm B owns Report B
    reportStore.set("rep-firm-b", {
      id: "rep-firm-b",
      orgId: "org-firm-b",
      companyName: "Reliance Industries",
      status: "draft",
      reportData: {
        modelingData: {
          assumptions: {
            baseRevenue: 800000,
            revenueGrowthRate: 0.12,
            sharesOutstandingCr: 676,
            ebitdaMargin: 0.18,
            wacc: 0.11,
            terminalGrowth: 0.04,
          },
        },
      },
    });

    // Firm B owns Key B
    tenantKeyStore.set("key-firm-b", {
      id: "key-firm-b",
      orgId: "org-firm-b",
      name: "Firm B Terminal",
      keyPrefix: "eq_live_b...",
      keyHash: "hash-b",
      rateLimitRpm: 60,
      scopes: ["read", "valuation"],
      revokedAt: null,
    });
  });

  it("blocks Firm A from approving an estimate change on Firm B's research report", async () => {
    const req = await makeSessionReq(
      "http://localhost:3000/api/what-if/approve",
      "POST",
      "org-firm-a", // Authenticated as Firm A
      "analyst",
      {
        ticker: "RELIANCE",
        reportId: "rep-firm-b", // Target is Firm B's report
        triggerEvent: "analyst_what_if",
        oldDrivers: { revenueGrowthRate: 0.12 },
        newDrivers: { revenueGrowthRate: 0.15 },
        valuationEngine: "three_statement_dcf",
      }
    );

    const res = await whatIfApprovePost(req);
    // Must fail closed with 403 Forbidden (cross-tenant violation)
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("Forbidden");
  });

  it("blocks Firm A from revoking Firm B's programmatic tenant API key", async () => {
    const req = await makeSessionReq(
      "http://localhost:3000/api/settings/tenant-keys?keyId=key-firm-b",
      "DELETE",
      "org-firm-a", // Authenticated as Firm A Admin
      "admin"
    );

    const res = await tenantKeysDelete(req);
    expect(res.status).toBe(404); // Not found in Firm A's tenant scope
    const json = await res.json();
    expect(json.error).toContain("not found");

    // Key B must NOT be revoked
    const keyB = tenantKeyStore.get("key-firm-b");
    expect(keyB.revokedAt).toBeNull();
  });

  it("does not leak Firm B's API keys when Firm A lists keys", async () => {
    const req = await makeSessionReq(
      "http://localhost:3000/api/settings/tenant-keys",
      "GET",
      "org-firm-a", // Firm A
      "admin"
    );

    const res = await tenantKeysGet(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.keys).toHaveLength(0); // None belong to Firm A
  });

  it("fails closed on unauthenticated Excel import requests", async () => {
    const req = new NextRequest("http://localhost:3000/api/excel/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ base64: "dGVzdA==" }),
    });

    const res = await excelImportPost(req);
    expect(res.status).toBe(401);
  });
});
