import { describe, it, expect } from "vitest";
import { runGate2Review } from "@/lib/eval/gate2-review";

describe("Gate 2 Review Certification (Week 8: W8-4)", () => {
  it("certifies all 10 pilot companies through the complete results-day flow with zero numeric errors", () => {
    const certification = runGate2Review();

    expect(certification.gate).toBe("Gate 2 (Full Living Thesis & Results-Day Flow)");
    expect(certification.verdict).toBe("PASSED");
    expect(certification.totalFilingsEvaluated).toBe(10);
    expect(certification.passedCount).toBe(10);
    expect(certification.passRatePercent).toBe(100);
    expect(certification.unflaggedNumericErrors).toBe(0);

    // Verify all 10 companies have valid results
    const tickers = certification.companyResults.map((c) => c.ticker);
    expect(tickers).toEqual([
      "TATASTEEL",
      "TATAMOTORS",
      "RELIANCE",
      "HINDUNILVR",
      "TITAN",
      "HDFCBANK",
      "ICICIBANK",
      "SBIN",
      "KOTAKBANK",
      "BAJFINANCE",
    ]);

    for (const res of certification.companyResults) {
      expect(res.variancePassed).toBe(true);
      expect(res.whatIfPassed).toBe(true);
      expect(res.compliancePassed).toBe(true);
      expect(res.numericErrorsFound).toBe(0);
    }
  });
});
