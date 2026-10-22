import { describe, it, expect } from "vitest";
import { runGate3Review } from "@/lib/eval/gate3-review";

describe("Gate 3 Certification Review (Week 12: W12-5)", () => {
  it("certifies Gate 3 as PASSED against all pilot and north-star criteria", () => {
    const certification = runGate3Review();

    expect(certification.gate).toBe("Gate 3 (Pilot Launch & North-Star Performance)");
    expect(certification.verdict).toBe("PASSED");
    expect(certification.criteria).toHaveLength(6);

    // Verify North Star Turnaround
    const turnaround = certification.criteria.find((c) => c.criterionId === "north_star_turnaround");
    expect(turnaround?.passed).toBe(true);
    expect(certification.northStarSnapshot.currentMedianMinutes).toBeLessThanOrEqual(30.0);

    // Verify Design Partner count
    const partners = certification.criteria.find((c) => c.criterionId === "active_partners");
    expect(partners?.passed).toBe(true);

    // Verify Feed Precision
    const precision = certification.criteria.find((c) => c.criterionId === "feed_precision");
    expect(precision?.passed).toBe(true);

    // Verify Living Thesis Claims count
    const thesis = certification.criteria.find((c) => c.criterionId === "living_thesis_claims");
    expect(thesis?.passed).toBe(true);

    expect(certification.summary).toContain("Gate 3 review PASSED");
  });
});
