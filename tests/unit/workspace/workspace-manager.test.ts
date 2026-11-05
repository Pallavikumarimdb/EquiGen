import { describe, it, expect, beforeEach } from "vitest";
import {
  getWorkspaceVersions,
  createWorkspaceVersion,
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

  it("initializes baseline v1 and committed v2 models for RELIANCE", () => {
    const versions = getWorkspaceVersions("RELIANCE");
    expect(versions.length).toBeGreaterThanOrEqual(2);
    expect(versions[0].versionTag).toBe("v1");
    expect(versions[1].versionTag).toBe("v2");
    expect(versions[1].fileName).toContain("RELIANCE_Model_v2.xlsx");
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
    expect(version.versionNumber).toBe(3);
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

  it("retrieves the SEBI RA immutable changelog for RELIANCE with authentic filings", () => {
    const changelog = getWorkspaceChangelog("RELIANCE");
    expect(changelog.length).toBeGreaterThanOrEqual(2);
    expect(changelog[0].trigger.source).toContain("BSE");
    expect(changelog[0].actor.sebiRegNo).toBe("INH000084321");
  });
});
