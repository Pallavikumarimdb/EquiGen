import { describe, it, expect } from "vitest";
import { scoreEventRelevance } from "@/lib/events/relevance-scoring";

describe("Event Relevance Scoring & Lane Routing (Week 9: W9-1)", () => {
  it("routes financial results announcements to the Priority Lane", () => {
    const scoring = scoreEventRelevance({
      category: "results_guidance",
      headline: "Financial Results for the Quarter and Half Year ended September 30, 2024",
      isCoveredPilotCompany: true,
      hasAttachmentPdf: true,
      sourceTier: "tier_1_exchange",
    });

    expect(scoring.isPriority).toBe(true);
    expect(scoring.lane).toBe("priority");
    expect(scoring.score).toBeGreaterThanOrEqual(85);
    expect(scoring.explanation).toContain("Priority Lane");
  });

  it("routes auditor resignations and fraud disclosures with highest priority", () => {
    const scoring = scoreEventRelevance({
      category: "auditor_resignation",
      headline: "Resignation of Statutory Auditors under Regulation 30",
      isCoveredPilotCompany: true,
    });

    expect(scoring.isPriority).toBe(true);
    expect(scoring.lane).toBe("priority");
    expect(scoring.score).toBeGreaterThanOrEqual(90);
    expect(scoring.factors.some((f) => f.includes("auditor_resignation"))).toBe(true);
  });

  it("routes routine procedural filings into the Digest Lane (dampened score)", () => {
    const scoring = scoreEventRelevance({
      category: "results_guidance",
      headline: "Newspaper publication regarding loss of share certificate and issue of duplicate share certificate",
      isCoveredPilotCompany: false,
    });

    expect(scoring.isPriority).toBe(false);
    expect(scoring.lane).toBe("digest");
    expect(scoring.score).toBeLessThan(70);
    expect(scoring.factors.some((f) => f.includes("Routine procedural disclosure"))).toBe(true);
  });

  it("penalizes unverified tier-3 media sources", () => {
    const exchangeScoring = scoreEventRelevance({
      category: "ma_delisting",
      headline: "Company announces acquisition of 51% stake in European subsidiary",
      sourceTier: "tier_1_exchange",
    });

    const mediaScoring = scoreEventRelevance({
      category: "ma_delisting",
      headline: "Company announces acquisition of 51% stake in European subsidiary",
      sourceTier: "tier_3_media",
    });

    expect(exchangeScoring.score).toBeGreaterThan(mediaScoring.score);
  });
});
