import { describe, it, expect, beforeEach } from "vitest";
import {
  getWorkspaceVersions,
  createWorkspaceVersion,
  acceptWorkspaceVersion,
  rejectWorkspaceVersion,
  getWorkspaceVersionComparison,
  getWorkspaceChangelog,
  resetWorkspaceStores,
} from "@/lib/workspace/workspaceManager";

describe("Workspace Versioning & SEBI Audit Manager", () => {
  beforeEach(() => {
    resetWorkspaceStores();
    if (typeof window !== "undefined") {
      localStorage.clear();
    }
  });

  it("initializes clean baseline v1 model for RELIANCE", () => {
    const versions = getWorkspaceVersions("RELIANCE");
    expect(versions.length).toBeGreaterThanOrEqual(1);
    expect(versions[0].versionTag).toBe("v1");
    expect(versions[0].fileName).toContain("RELIANCE_3Statement_DCF.xlsx");
  });

  it("creates a new v3 model with today's date, SEBI RA attestation, and SHA-256 hash chaining", () => {
    const { version, changelogEvent } = createWorkspaceVersion("RELIANCE", {
      versionTag: "v3",
      title: "Jio IPO SOTP Recalibration & Deleveraging",
      targetPrice: 1243,
      priorTargetPrice: 1077,
      wacc: 10.8,
      changes: [
        {
          cellId: "Assumptions!B2",
          metric: "Jio ARPU FY27E (₹/month)",
          sheet: "Assumptions",
          oldValue: "₹195.10",
          newValue: "₹208.50",
          delta: "+6.87%",
          reason: "Post-IPO tariff escalation and uncapped 5G monetization",
        },
        {
          cellId: "DCF Valuation!B16",
          metric: "Target Price",
          sheet: "DCF Valuation",
          oldValue: "₹1,077",
          newValue: "₹1,243",
          delta: "+15.4%",
          reason: "SOTP listing multiple re-rating to 12.5x EV/EBITDA",
        },
      ],
    });

    expect(version.versionTag).toBe("v3");
    expect(version.versionNumber).toBe(2);
    expect(version.targetPrice).toBe(1243);
    expect(version.fileName).toBe("RELIANCE_Model_v3.xlsx");

    // Change log audit verification
    expect(changelogEvent.versionTag).toBe("v3.0");
    expect(changelogEvent.isVerifiedChain).toBe(true);
    expect(changelogEvent.recordHash).toBeDefined();
    expect(changelogEvent.previousHash).toBeDefined();
    expect(changelogEvent.valuationImpact?.newTP).toContain("1,243");

    // Verify versions list now has v3
    const allVersions = getWorkspaceVersions("RELIANCE");
    expect(allVersions.some((v) => v.versionTag === "v3")).toBe(true);
  });

  it("supports formal acceptance of model version with SEBI attestation", () => {
    createWorkspaceVersion("RELIANCE", {
      versionTag: "v3",
      title: "Jio IPO SOTP Recalibration",
      targetPrice: 1243,
      priorTargetPrice: 1077,
      changes: [],
    });

    const { version, changelogEvent } = acceptWorkspaceVersion("RELIANCE", "v3", "Vikram Malhotra (SEBI RA)");
    expect(version.status).toBe("accepted");
    expect(changelogEvent.title).toContain("Accepted & Adopted");
    expect(changelogEvent.actor.name).toContain("Vikram Malhotra");
    expect(changelogEvent.isVerifiedChain).toBe(true);

    const updated = getWorkspaceVersions("RELIANCE");
    const v3 = updated.find((v) => v.versionTag === "v3");
    expect(v3?.status).toBe("accepted");
  });

  it("supports rejection and rollback of a model version", () => {
    createWorkspaceVersion("RELIANCE", {
      versionTag: "v3",
      title: "Jio IPO SOTP Recalibration",
      targetPrice: 1243,
      priorTargetPrice: 1077,
      changes: [
        {
          cellId: "Assumptions!B2",
          metric: "Jio ARPU",
          sheet: "Assumptions",
          oldValue: "₹195.10",
          newValue: "₹208.50",
          delta: "+6.87%",
          reason: "monetization",
        },
      ],
    });

    const { revertedToVersion, changelogEvent } = rejectWorkspaceVersion(
      "RELIANCE",
      "v3",
      "Analyst declined ARPU assumption"
    );
    expect(revertedToVersion.versionTag).toBe("v1");
    expect(changelogEvent.title).toContain("Rejected");

    const updated = getWorkspaceVersions("RELIANCE");
    const v3 = updated.find((v) => v.versionTag === "v3");
    expect(v3?.status).toBe("rejected");
  });

  it("provides dynamic version comparison between v2 and v3", () => {
    createWorkspaceVersion("RELIANCE", {
      versionTag: "v3",
      title: "Jio IPO Recalibration",
      targetPrice: 1243,
      priorTargetPrice: 1077,
      changes: [],
    });

    const comparison = getWorkspaceVersionComparison("RELIANCE", "v2", "v3");
    expect(comparison.baseVersion).toBe("v2");
    expect(comparison.targetVersion).toBe("v3");
    expect(comparison.targetPrice.updated).toBe(1243);
    expect(comparison.sheets.Assumptions).toBeDefined();

    const arpuRow = comparison.sheets.Assumptions.rows.find((r) => r.metric.includes("ARPU"));
    expect(arpuRow).toBeDefined();
    expect(arpuRow?.v1).toBe("₹195.10");
    expect(arpuRow?.v2).toBe("₹208.50");
    expect(arpuRow?.hasChanged).toBe(true);
  });

  it("starts with an empty changelog until authentic commits are recorded", () => {
    const initial = getWorkspaceChangelog("RELIANCE");
    expect(Array.isArray(initial)).toBe(true);
    expect(initial.length).toBe(0);

    createWorkspaceVersion("RELIANCE", {
      versionTag: "v3",
      title: "Update from BSE Q3 filing",
      targetPrice: 1243,
      priorTargetPrice: 1077,
      author: "Test Analyst",
      triggerSource: "BSE Filing",
      changes: [],
    });
    const changelog = getWorkspaceChangelog("RELIANCE");
    expect(changelog.length).toBeGreaterThanOrEqual(1);
    expect(changelog.some((item) => item.trigger.source.includes("BSE"))).toBe(true);
    expect(changelog.some((item) => item.actor.name === "Test Analyst")).toBe(true);
  });
});
