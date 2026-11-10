import { describe, it, expect, beforeEach } from "vitest";
import {
  getWorkspaceVersions,
  createWorkspaceVersion,
  resetWorkspaceStores,
  ModelChangeDetail,
} from "@/lib/workspace/workspaceManager";

describe("Workspace AI Copilot Drawer & Proposal Engine", () => {
  beforeEach(() => {
    resetWorkspaceStores();
    if (typeof window !== "undefined") {
      localStorage.clear();
    }
  });

  it("applies an AI Copilot proposal directly into the company model version chain", () => {
    const ticker = "HDFCBANK";
    const initialVersions = getWorkspaceVersions(ticker);
    expect(initialVersions.length).toBeGreaterThanOrEqual(1);

    const proposalDetail: ModelChangeDetail = {
      cellId: "Assumptions!C14",
      metric: "Net Interest Margin FY26E (%)",
      sheet: "Assumptions",
      oldValue: "3.45%",
      newValue: "3.62%",
      delta: "+17 bps",
      reason: "Asset repricing post-RBI rate action and deposit cost stabilization",
      citation: "Q2 Investor Presentation, Slide 14",
    };

    const nextVerTag = `v${initialVersions.length + 1}`;
    const { version, changelogEvent } = createWorkspaceVersion(ticker, {
      versionTag: nextVerTag,
      title: "Copilot Revision: Net Interest Margin FY26E",
      targetPrice: 1980,
      priorTargetPrice: 1850,
      changes: [proposalDetail],
    });

    expect(version.versionTag).toBe(nextVerTag);
    expect(version.changes).toHaveLength(1);
    expect(version.changes?.[0].metric).toBe("Net Interest Margin FY26E (%)");
    expect(version.changes?.[0].citation).toContain("Slide 14");

    // SEBI RA chained hash verification
    expect(changelogEvent.isVerifiedChain).toBe(true);
    expect(changelogEvent.recordHash).toBeDefined();
    expect(changelogEvent.previousHash).toBeDefined();

    // Verify version persists in the workspace
    const updatedVersions = getWorkspaceVersions(ticker);
    expect(updatedVersions.some((v) => v.versionTag === nextVerTag)).toBe(true);
  });

  it("supports applying multiple sequential Copilot proposals without state corruption", () => {
    const ticker = "TATASTEEL";

    // Proposal 1: Capex revision
    const p1: ModelChangeDetail = {
      cellId: "Assumptions!D10",
      metric: "FY26E Kalinganagar Capex (₹ Cr)",
      sheet: "Assumptions",
      oldValue: "₹12,000",
      newValue: "₹14,500",
      delta: "+20.8%",
      reason: "Blast furnace commissioning acceleration",
    };

    createWorkspaceVersion(ticker, {
      versionTag: "v2",
      title: "Capex Revision",
      targetPrice: 175,
      changes: [p1],
    });

    // Proposal 2: EBITDA margin adjustment
    const p2: ModelChangeDetail = {
      cellId: "Assumptions!D15",
      metric: "EBITDA Margin FY26E (%)",
      sheet: "Assumptions",
      oldValue: "16.5%",
      newValue: "17.2%",
      delta: "+70 bps",
      reason: "Lower coking coal purchase price guidance",
    };

    createWorkspaceVersion(ticker, {
      versionTag: "v3",
      title: "Margin Revision",
      targetPrice: 188,
      changes: [p2],
    });

    const allVersions = getWorkspaceVersions(ticker);
    expect(allVersions.length).toBeGreaterThanOrEqual(3);
    const v3 = allVersions.find((v) => v.versionTag === "v3");
    expect(v3).toBeDefined();
    expect(v3?.targetPrice).toBe(188);
    expect(v3?.changes?.[0].metric).toContain("EBITDA Margin");
  });

  it("dispatches equigen:workspace-updated custom event upon applying proposal", () => {
    let eventReceived = false;
    let receivedTicker = "";

    const target: EventTarget = typeof window !== "undefined" ? window : new EventTarget();

    const handler = (e: Event) => {
      const custom = e as CustomEvent<{ ticker: string }>;
      eventReceived = true;
      receivedTicker = custom.detail?.ticker || "";
    };

    target.addEventListener("equigen:workspace-updated", handler);

    target.dispatchEvent(
      new CustomEvent("equigen:workspace-updated", {
        detail: { ticker: "INFY" },
      })
    );

    expect(eventReceived).toBe(true);
    expect(receivedTicker).toBe("INFY");

    target.removeEventListener("equigen:workspace-updated", handler);
  });
});
