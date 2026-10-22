import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST as postWhatIf } from "@/app/api/what-if/route";
import { POST as postApproveEstimate } from "@/app/api/what-if/approve/route";
import { GET as getEstimateChanges } from "@/app/api/audit/estimate-changes/route";
import { prisma } from "@/lib/db";
import { signJWT } from "@/lib/utils/jwt";

const userSessionStore = new Map<string, { userId: string; expiresAt: Date }>();

vi.mock("@/lib/db", () => ({
  prisma: {
    estimateChange: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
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
  userSessionStore.set(token, { userId: `user-${orgId}`, expiresAt });

  const req = new NextRequest(url, {
    method: options?.method ?? (options?.body ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
    },
    ...(options?.body ? { body: JSON.stringify(options.body) } : {}),
  });
  req.cookies.set("session_token", token);
  return req;
}

describe("What-If and Estimate Change API Routes (Week 6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userSessionStore.clear();
  });

  describe("POST /api/what-if", () => {
    it("runs what-if scenario and returns revised target price diff", async () => {
      const req = await makeAuthRequest("http://localhost:3000/api/what-if", "org-alpha", {
        body: {
          ticker: "TATASTEEL",
          sector: "industrial",
          baselineCorporateDrivers: {
            baseRevenue: 10000,
            sharesOutstandingCr: 50,
            revenueGrowthRate: 0.12,
            ebitdaMargin: 0.18,
            capexAsPercentRevenue: 0.05,
            wacc: 0.115,
            terminalGrowth: 0.04,
            taxRate: 0.25,
            dso: 55,
            dio: 45,
            dpo: 40,
            baseDebt: 1000,
            baseCash: 200,
          },
          deltas: {
            revenueGrowthRateDelta: 0.015,
            ebitdaMarginDelta: 0.01,
          },
        },
      });

      const res = await postWhatIf(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.ticker).toBe("TATASTEEL");
      expect(data.engineUsed).toBe("three_statement_dcf");
      expect(data.comparison.targetPriceDelta).toBeGreaterThan(0);
      expect(data.arithmeticAudit.stepLog.length).toBeGreaterThan(0);
    });

    it("rejects request if ticker is missing", async () => {
      const req = await makeAuthRequest("http://localhost:3000/api/what-if", "org-alpha", {
        body: {
          sector: "industrial",
          deltas: { revenueGrowthRateDelta: 0.02 },
        },
      });

      const res = await postWhatIf(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.error).toMatch(/ticker is required/);
    });
  });

  describe("POST /api/what-if/approve", () => {
    it("records approved estimate change in EstimateChange and AuditLog", async () => {
      const mockSavedChange = {
        id: "ec-123",
        orgId: "org-alpha",
        ticker: "TATASTEEL",
        triggerEvent: "quarterly_earnings_variance",
        oldTargetPrice: 150,
        newTargetPrice: 165,
        targetPriceDelta: 15,
        targetPriceChangePct: 10,
        approvedBy: "user-org-alpha",
        valuationEngine: "three_statement_dcf",
        createdAt: new Date(),
      };

      vi.mocked(prisma.estimateChange.create).mockResolvedValueOnce(mockSavedChange as never);
      vi.mocked(prisma.auditLog.create).mockResolvedValueOnce({ id: "audit-123" } as never);

      const req = await makeAuthRequest("http://localhost:3000/api/what-if/approve", "org-alpha", {
        body: {
          ticker: "TATASTEEL",
          triggerEvent: "quarterly_earnings_variance",
          oldDrivers: { revenueGrowth: "12%", ebitdaMargin: "18%" },
          newDrivers: { revenueGrowth: "14%", ebitdaMargin: "19%" },
          driverDeltas: { revenueGrowthRateDelta: 0.02 },
          oldTargetPrice: 150,
          newTargetPrice: 165,
          valuationEngine: "three_statement_dcf",
          notes: "Approved after strong Q2 results beat",
        },
      });

      const res = await postApproveEstimate(req);
      const data = await res.json();

      expect(res.status).toBe(201);
      expect(data.success).toBe(true);
      expect(data.estimateChange.id).toBe("ec-123");
      expect(prisma.estimateChange.create).toHaveBeenCalledTimes(1);
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "estimate_change",
            actorType: "human",
          }),
        })
      );
    });
  });

  describe("GET /api/audit/estimate-changes", () => {
    it("fetches organization estimate change history filtered by ticker", async () => {
      const mockList = [
        {
          id: "ec-1",
          ticker: "HDFCBANK",
          orgId: "org-alpha",
          targetPriceDelta: 50,
          createdAt: new Date(),
        },
      ];

      vi.mocked(prisma.estimateChange.findMany).mockResolvedValueOnce(mockList as never);

      const req = await makeAuthRequest(
        "http://localhost:3000/api/audit/estimate-changes?ticker=HDFCBANK",
        "org-alpha"
      );

      const res = await getEstimateChanges(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.estimateChanges).toHaveLength(1);
      expect(prisma.estimateChange.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            orgId: "org-alpha",
            ticker: "HDFCBANK",
          }),
        })
      );
    });
  });
});
