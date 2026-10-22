import { describe, expect, it } from "vitest";
import { runGate1Review } from "@/lib/eval/gate1-review";

describe("W4-4: Gate 1 Review Harness", () => {
  it("executes Gate 1 review across all 20 golden quarterly filings and certifies readiness", async () => {
    const summary = await runGate1Review();

    expect(summary.totalFilingsAudited).toBe(20);
    expect(summary.fieldExtractionAccuracyPct).toBeGreaterThanOrEqual(98);
    expect(summary.varianceEngineAccuracyPct).toBe(100);
    expect(summary.gate1Status).toBe("PASSED");

    expect(summary.coreLineBreakdown.revenueAccuracyPct).toBe(100);
    expect(summary.coreLineBreakdown.patAccuracyPct).toBe(100);
    expect(summary.coreLineBreakdown.epsAccuracyPct).toBe(100);

    expect(summary.sampleVariances.length).toBeGreaterThanOrEqual(5);
    for (const sample of summary.sampleVariances) {
      expect(sample.arithmeticAudit.steps.length).toBeGreaterThan(0);
      expect(sample.overallVerdict).toBeTruthy();
    }
  });
});
