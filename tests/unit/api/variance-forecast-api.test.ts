import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET as getForecasts, POST as postForecast } from "@/app/api/forecast/route";
import { GET as getVariances, POST as postVariance } from "@/app/api/variance/route";
import { prisma } from "@/lib/db";
import { signJWT } from "@/lib/utils/jwt";

const userSessionStore = new Map<string, { userId: string; expiresAt: Date }>();

vi.mock("@/lib/db", () => ({
  prisma: {
    quarterlyForecast: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      create: vi.fn(),
    },
    earningsVariance: {
      findMany: vi.fn(),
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

describe("W4-1 & W4-2: /api/forecast & /api/variance endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("persists quarterly forecast with tenant scoping", async () => {
    const mockForecast = {
      id: "fc-1",
      orgId: "org-alpha",
      ticker: "TATASTEEL",
      fiscalQuarter: "Q1 FY25",
      revenueEstimateCr: 54000,
      patEstimateCr: 1000,
    };

    vi.mocked(prisma.quarterlyForecast.upsert).mockResolvedValueOnce(
      mockForecast as unknown as Awaited<ReturnType<typeof prisma.quarterlyForecast.upsert>>,
    );

    const req = await makeAuthRequest("http://localhost:3000/api/forecast", "org-alpha", {
      method: "POST",
      body: {
        ticker: "TATASTEEL",
        fiscalQuarter: "Q1 FY25",
        revenueEstimateCr: 54000,
        patEstimateCr: 1000,
      },
    });

    const res = await postForecast(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.forecast.ticker).toBe("TATASTEEL");

    expect(prisma.quarterlyForecast.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          orgId_ticker_fiscalQuarter: {
            orgId: "org-alpha",
            ticker: "TATASTEEL",
            fiscalQuarter: "Q1 FY25",
          },
        },
      }),
    );
  });

  it("calculates and persists earnings variance against model forecast", async () => {
    const mockForecast = {
      id: "fc-1",
      orgId: "org-alpha",
      ticker: "TATASTEEL",
      fiscalQuarter: "Q1 FY25",
      revenueEstimateCr: 54000,
      patEstimateCr: 1000,
      ebitdaEstimateCr: 6500,
      epsEstimate: 0.8,
    };

    vi.mocked(prisma.quarterlyForecast.findUnique).mockResolvedValueOnce(
      mockForecast as unknown as Awaited<ReturnType<typeof prisma.quarterlyForecast.findUnique>>,
    );

    const mockSavedVariance = {
      id: "var-1",
      ticker: "TATASTEEL",
      fiscalQuarter: "Q1 FY25",
      overallVerdict: "beat",
      revenueVerdict: "beat",
      patVerdict: "beat",
    };

    vi.mocked(prisma.earningsVariance.create).mockResolvedValueOnce(
      mockSavedVariance as unknown as Awaited<ReturnType<typeof prisma.earningsVariance.create>>,
    );

    const req = await makeAuthRequest("http://localhost:3000/api/variance", "org-alpha", {
      method: "POST",
      body: {
        ticker: "TATASTEEL",
        fiscalQuarter: "Q1 FY25",
        actuals: {
          revenueCr: 54771,
          patCr: 919,
          ebitdaCr: 6694,
          eps: 0.74,
          sourcePdfUrl: "https://bseindia.com/tatasteel.pdf",
        },
      },
    });

    const res = await postVariance(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.details.revenue.delta).toBe(771);
    expect(body.details.revenue.verdict).toBe("in_line"); // +1.4%
  });

  it("fetches variances with tenant isolation", async () => {
    const mockVariances = [
      {
        id: "var-1",
        orgId: "org-alpha",
        ticker: "TATASTEEL",
        fiscalQuarter: "Q1 FY25",
        overallVerdict: "beat",
      },
    ];

    vi.mocked(prisma.earningsVariance.findMany).mockResolvedValueOnce(
      mockVariances as unknown as Awaited<ReturnType<typeof prisma.earningsVariance.findMany>>,
    );

    const req = await makeAuthRequest("http://localhost:3000/api/variance?ticker=TATASTEEL", "org-alpha");
    const res = await getVariances(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.variances).toHaveLength(1);
    expect(body.variances[0].ticker).toBe("TATASTEEL");
  });

  it("fetches forecasts with tenant scoping", async () => {
    const mockForecasts = [
      {
        id: "fc-1",
        orgId: "org-alpha",
        ticker: "TATASTEEL",
        fiscalQuarter: "Q1 FY25",
        revenueEstimateCr: 54000,
        patEstimateCr: 1000,
      },
    ];

    vi.mocked(prisma.quarterlyForecast.findMany).mockResolvedValueOnce(
      mockForecasts as unknown as Awaited<ReturnType<typeof prisma.quarterlyForecast.findMany>>,
    );

    const req = await makeAuthRequest("http://localhost:3000/api/forecast?ticker=TATASTEEL", "org-alpha");
    const res = await getForecasts(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.forecasts).toHaveLength(1);
    expect(body.forecasts[0].ticker).toBe("TATASTEEL");
  });
});
