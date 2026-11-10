/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Unit tests for Workspace Persistence APIs:
 * - GET /api/workspace/[ticker]
 * - POST /api/workspace/[ticker]
 * - POST /api/workspace/[ticker]/proposal
 * - PATCH /api/workspace/[ticker]/proposal
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/workspace/[ticker]/route";
import {
  POST as POST_PROPOSAL,
  PATCH as PATCH_PROPOSAL,
} from "@/app/api/workspace/[ticker]/proposal/route";
import { signJWT } from "@/lib/utils/jwt";

const userSessionStore = new Map<string, { userId: string; expiresAt: Date }>();

// In-memory mock tables for workspace
const workspacesTable = new Map<string, any>();
const versionsTable = new Map<string, any>();
const proposalsTable = new Map<string, any>();

vi.mock("@/lib/db", () => ({
  prisma: {
    userSession: {
      findUnique: vi.fn(({ where }: { where: { token: string } }) =>
        Promise.resolve(userSessionStore.get(where.token) ?? null)
      ),
    },
    coverageCompany: {
      findFirst: vi.fn(() => Promise.resolve(null)),
    },
    companyWorkspace: {
      findUnique: vi.fn(({ where }: { where: any }) => {
        if (where.orgId_ticker) {
          const key = `${where.orgId_ticker.orgId}_${where.orgId_ticker.ticker}`;
          const ws = workspacesTable.get(key);
          if (!ws) return Promise.resolve(null);
          const versions = Array.from(versionsTable.values()).filter(
            (v) => v.workspaceId === ws.id
          );
          const proposals = Array.from(proposalsTable.values()).filter(
            (p) => p.workspaceId === ws.id
          );
          return Promise.resolve({ ...ws, versions, proposals });
        }
        return Promise.resolve(null);
      }),
      create: vi.fn(({ data }: { data: any }) => {
        const id = `ws_${Date.now()}_${Math.random()}`;
        const ws = {
          id,
          orgId: data.orgId,
          ticker: data.ticker,
          companyName: data.companyName,
          sector: data.sector || "General",
          currentVersion: data.currentVersion || "v1",
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        const key = `${data.orgId}_${data.ticker}`;
        workspacesTable.set(key, ws);

        let versions: any[] = [];
        if (data.versions?.create) {
          const v = {
            id: `ver_${Date.now()}`,
            workspaceId: id,
            ...data.versions.create,
            createdAt: new Date(),
          };
          versionsTable.set(v.id, v);
          versions = [v];
        }
        return Promise.resolve({ ...ws, versions, proposals: [] });
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: any }) => {
        for (const [key, ws] of workspacesTable.entries()) {
          if (ws.id === where.id) {
            const updated = { ...ws, ...data, updatedAt: new Date() };
            workspacesTable.set(key, updated);
            return Promise.resolve(updated);
          }
        }
        return Promise.resolve(null);
      }),
    },
    modelVersion: {
      create: vi.fn(({ data }: { data: any }) => {
        const v = {
          id: `ver_${Date.now()}_${Math.random()}`,
          ...data,
          createdAt: new Date(),
        };
        versionsTable.set(v.id, v);
        return Promise.resolve(v);
      }),
    },
    workspaceProposal: {
      create: vi.fn(({ data }: { data: any }) => {
        const p = {
          id: `prop_${Date.now()}_${Math.random()}`,
          ...data,
          createdAt: new Date(),
        };
        proposalsTable.set(p.id, p);
        return Promise.resolve(p);
      }),
      findUnique: vi.fn(({ where }: { where: { id: string } }) => {
        const p = proposalsTable.get(where.id);
        if (!p) return Promise.resolve(null);
        let ws: any = null;
        for (const item of workspacesTable.values()) {
          if (item.id === p.workspaceId) {
            ws = item;
            break;
          }
        }
        return Promise.resolve({ ...p, workspace: ws });
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: any }) => {
        const p = proposalsTable.get(where.id);
        if (!p) return Promise.resolve(null);
        const updated = { ...p, ...data };
        proposalsTable.set(where.id, updated);
        return Promise.resolve(updated);
      }),
    },
  },
}));

const makeAuthHeaders = async (orgId: string, role = "analyst") => {
  const expiresAt = new Date(Date.now() + 60_000);
  const token = await signJWT(
    {
      userId: `user-${orgId}`,
      email: `analyst@${orgId}.com`,
      name: "Lead Analyst",
      role,
      orgId,
      sebiRegNo: "INH000012345",
    },
    expiresAt
  );
  userSessionStore.set(token, { userId: `user-${orgId}`, expiresAt });
  return {
    cookie: `session_token=${token}`,
  };
};

describe("Workspace Persistence API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workspacesTable.clear();
    versionsTable.clear();
    proposalsTable.clear();
    userSessionStore.clear();
  });

  it("GET /api/workspace/[ticker] initializes a baseline v1 workspace for authorized tenant", async () => {
    const headers = await makeAuthHeaders("org-dalal");
    const req = new NextRequest("http://localhost:3000/api/workspace/HDFCBANK", {
      headers,
    });

    const res = await GET(req, { params: Promise.resolve({ ticker: "HDFCBANK" }) });
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.workspace.ticker).toBe("HDFCBANK");
    expect(data.workspace.currentVersion).toBe("v1");
    expect(data.versions).toHaveLength(1);
    expect(data.versions[0].versionTag).toBe("v1");
    expect(data.versions[0].status).toBe("baseline");
    expect(data.versions[0].recordHash).toBeDefined();
  });

  it("POST /api/workspace/[ticker] commits a new model version with chained SHA-256 audit hash", async () => {
    const headers = await makeAuthHeaders("org-dalal");

    // First ensure workspace exists
    const initReq = new NextRequest("http://localhost:3000/api/workspace/RELIANCE", {
      headers,
    });
    await GET(initReq, { params: Promise.resolve({ ticker: "RELIANCE" }) });

    // Commit v2 with driver changes
    const commitReq = new NextRequest("http://localhost:3000/api/workspace/RELIANCE", {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        versionTag: "v2",
        title: "Q2 Post-Earnings Margin Recalibration",
        targetPrice: 1540,
        priorTargetPrice: 1380,
        wacc: 11.2,
        changes: [
          {
            cellId: "Assumptions!C12",
            metric: "Retail EBITDA Margin FY26E (%)",
            oldValue: "7.8%",
            newValue: "8.4%",
            delta: "+60 bps",
            reason: "Operating leverage across tier-2/3 store formats",
          },
        ],
      }),
    });

    const res = await POST(commitReq, { params: Promise.resolve({ ticker: "RELIANCE" }) });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.version.versionTag).toBe("v2");
    expect(body.version.targetPrice).toBe(1540);
    expect(body.changelogEvent.recordHash).toBeDefined();
    expect(body.changelogEvent.previousHash).toBeDefined();
    expect(body.changelogEvent.isVerifiedChain).toBe(true);
  });

  it("POST & PATCH /api/workspace/[ticker]/proposal submits and reviews Copilot proposals", async () => {
    const headers = await makeAuthHeaders("org-dalal");

    // 1. Submit proposal
    const submitReq = new NextRequest(
      "http://localhost:3000/api/workspace/TATASTEEL/proposal",
      {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          cellId: "Assumptions!B14",
          metric: "Coking Coal Cost ($/tonne)",
          sheet: "Assumptions",
          oldValue: "245",
          newValue: "220",
          delta: "-$25/t",
          reason: "Australian spot market moderation cited in concall",
          citation: "Q2 Earnings Concall, Min 24",
          source: "copilot",
        }),
      }
    );

    const subRes = await POST_PROPOSAL(submitReq, {
      params: Promise.resolve({ ticker: "TATASTEEL" }),
    });
    expect(subRes.status).toBe(201);
    const subBody = await subRes.json();
    expect(subBody.proposal.status).toBe("pending");
    expect(subBody.proposal.cellId).toBe("Assumptions!B14");

    // 2. Approve proposal
    const approveReq = new NextRequest(
      "http://localhost:3000/api/workspace/TATASTEEL/proposal",
      {
        method: "PATCH",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          proposalId: subBody.proposal.id,
          status: "approved",
        }),
      }
    );

    const appRes = await PATCH_PROPOSAL(approveReq, {
      params: Promise.resolve({ ticker: "TATASTEEL" }),
    });
    expect(appRes.status).toBe(200);
    const appBody = await appRes.json();
    expect(appBody.proposal.status).toBe("approved");
    expect(appBody.proposal.reviewedBy).toBe("Lead Analyst");
  });

  it("enforces tenant isolation — cannot read or review proposals of other orgs", async () => {
    const org1Headers = await makeAuthHeaders("org-first");
    const org2Headers = await makeAuthHeaders("org-second");

    // Create proposal under org-first
    const submitReq = new NextRequest("http://localhost:3000/api/workspace/INFY/proposal", {
      method: "POST",
      headers: { ...org1Headers, "content-type": "application/json" },
      body: JSON.stringify({
        cellId: "Assumptions!C8",
        metric: "Attrition Rate",
        oldValue: "14%",
        newValue: "12%",
      }),
    });
    const subRes = await POST_PROPOSAL(submitReq, {
      params: Promise.resolve({ ticker: "INFY" }),
    });
    const { proposal } = await subRes.json();

    // Org-second attempts to patch org-first's proposal -> 404
    const rogueReq = new NextRequest("http://localhost:3000/api/workspace/INFY/proposal", {
      method: "PATCH",
      headers: { ...org2Headers, "content-type": "application/json" },
      body: JSON.stringify({
        proposalId: proposal.id,
        status: "approved",
      }),
    });

    const rogueRes = await PATCH_PROPOSAL(rogueReq, {
      params: Promise.resolve({ ticker: "INFY" }),
    });
    expect(rogueRes.status).toBe(404);
  });
});
