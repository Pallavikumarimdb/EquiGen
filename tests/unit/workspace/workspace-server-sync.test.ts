import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getWorkspaceVersions,
  createWorkspaceVersion,
  syncWorkspaceVersionsFromServer,
  syncWorkspaceChangelogFromServer,
} from "@/lib/workspace/workspaceManager";

describe("Priority 3: Workspace State Persistence & Server Synchronization", () => {
  const ticker = "TATAMOTORS";

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches server versions from PostgreSQL and merges with local versions", async () => {
    const mockServerVersions = [
      {
        id: "tatamotors-v1",
        versionTag: "v1",
        versionNumber: 1,
        title: "Baseline 3-Statement & DCF Model",
        author: "Vikram Malhotra (SEBI RA)",
        status: "baseline",
        targetPrice: 948,
        wacc: 0.115,
        recordHash: "a".repeat(64),
        previousHash: "0".repeat(64),
        createdAt: "2025-07-15T11:15:00Z",
      },
      {
        id: "tatamotors-v2",
        versionTag: "v2",
        versionNumber: 2,
        title: "Q2 Results Calibration",
        author: "Vikram Malhotra (SEBI RA)",
        status: "committed",
        targetPrice: 1140,
        wacc: 0.112,
        recordHash: "b".repeat(64),
        previousHash: "a".repeat(64),
        createdAt: "2025-10-25T16:42:00Z",
      },
      {
        id: "tatamotors-v3",
        versionTag: "v3",
        versionNumber: 3,
        title: "Server Committed Scenario v3",
        author: "Ananya Roy (Analyst)",
        status: "committed",
        targetPrice: 1180,
        wacc: 0.110,
        recordHash: "c".repeat(64),
        previousHash: "b".repeat(64),
        createdAt: "2025-11-01T10:00:00Z",
      },
    ];

    // Mock global fetch
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (typeof url === "string" && url.includes(`/api/workspace/${ticker}`)) {
        return {
          ok: true,
          json: async () => ({
            workspace: { ticker, currentVersion: "v3" },
            versions: mockServerVersions,
          }),
        } as Response;
      }
      return { ok: false } as Response;
    });

    const synced = await syncWorkspaceVersionsFromServer(ticker);
    expect(synced.length).toBeGreaterThanOrEqual(3);
    const v3 = synced.find((v) => v.versionTag.toLowerCase() === "v3");
    expect(v3).toBeDefined();
    expect(v3?.title).toBe("Server Committed Scenario v3");
    expect(v3?.targetPrice).toBe(1180);
    expect(fetchSpy).toHaveBeenCalled();
  });

  it("gracefully falls back to local version store when server is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network connection offline"));

    const versions = await syncWorkspaceVersionsFromServer(ticker);
    expect(versions).toBeDefined();
    expect(Array.isArray(versions)).toBe(true);
    expect(versions.length).toBeGreaterThanOrEqual(2);
  });

  it("dispatches server sync when a new workspace version is committed", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    } as Response);

    const initialCount = getWorkspaceVersions(ticker).length;
    const { version: newVersion } = createWorkspaceVersion(ticker, {
      title: "Festive Season Demand Re-estimate",
      author: "Vikram Malhotra (SEBI RA)",
      targetPrice: 1195,
      wacc: 0.11,
      changes: [
        {
          cellId: "Assumptions!B2",
          metric: "JLR EBIT Margin",
          sheet: "Assumptions",
          oldValue: "15.8%",
          newValue: "16.4%",
          delta: "+60 bps",
          reason: "Favorable model mix and higher luxury realizations.",
        },
      ],
    });

    expect(newVersion.title).toBe("Festive Season Demand Re-estimate");
    expect(getWorkspaceVersions(ticker).length).toBe(initialCount + 1);

    // Verify background sync fetch was invoked
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining(`/api/workspace/${ticker}`),
      expect.objectContaining({ method: "POST" })
    );
  });
});
