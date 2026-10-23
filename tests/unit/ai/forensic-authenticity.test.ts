import { describe, it, expect } from "vitest";
import { computeForensicQuality } from "@/lib/ai/tools/forensic-accounting-tool";
import { FinancialEvaluationEngine } from "@/lib/eval/financial-eval-engine";

describe("Task 7: Forensic Tab & Authenticity Score", () => {
  it("returns null overallHealthScore and riskLevel NOT ASSESSED when every input is missing", () => {
    const emptyResult = computeForensicQuality({
      ticker: "RELIANCE",
      companyName: "Reliance Industries Limited",
      // No financials provided
    });

    expect(emptyResult.riskLevel).toBe("NOT ASSESSED");
    expect(emptyResult.overallHealthScore).toBeNull();
    expect(emptyResult.coverage?.isEmpty).toBe(true);
    // Metrics should have null scores and status not_assessed
    expect(emptyResult.cfoToPatRatio.ratio).toBeNull();
    expect(emptyResult.cfoToPatRatio.status).toBe("not_assessed");
    expect(emptyResult.altmanZScore.score).toBeNull();
    expect(emptyResult.altmanZScore.status).toBe("not_assessed");
  });

  it("does not emit zero-pledged claim when promoter pledge data is missing or null", () => {
    const resultWithoutPledge = computeForensicQuality({
      ticker: "RELIANCE",
      companyName: "Reliance Industries Limited",
      revenueCr: 1055780,
      patCr: 95754,
      cfoCr: 192113,
      promoterPledgePct: null, // explicitly missing
      promoterHoldingPct: 50.44,
    });

    expect(resultWithoutPledge.governanceFlags.promoterPledgePct).toBeNull();
    expect(resultWithoutPledge.governanceFlags.promoterHoldingPct).toBe(50.44);
    // Flags must not state zero pledged shares
    const zeroPledgeFlag = resultWithoutPledge.governanceFlags.flags.find((f) =>
      f.detail.toLowerCase().includes("zero pledged")
    );
    expect(zeroPledgeFlag).toBeUndefined();
  });

  it("authenticity score reflects live source coverage: 3/6 sources live cannot show 100/100", () => {
    const engine = new FinancialEvaluationEngine();
    const evaluation = engine.evaluate({
      ticker: "RELIANCE",
      companyName: "Reliance Industries Limited",
      marketData: {
        isLiveData: true,
        dataSource: "bse_api",
        currentPrice: 1167,
        peRatio: 21.5,
        marketCapCr: 1750000,
        fetchedAt: new Date().toISOString(),
      },
      dataSources: {
        bseNseFilings: { isLive: true },
        concallTranscript: { isLive: false },
        screenerMarketData: { isLive: true },
        creditRating: { isLive: false },
        news: { isLive: true },
        dcfModel: { isDerivedFromRealData: false },
      }, // 3 out of 6 sources live
      modelingData: {
        baseTargetPrice: 1185.7,
        bullCasePrice: 1350,
        bearCasePrice: 950,
        assumptions: {
          wacc: 0.115,
          terminalGrowth: 0.05,
        },
      },
      sections: [
        {
          name: "executive_summary",
          content: "Reliance Industries trades at ₹1,167 with target ₹1,185.7.",
        },
      ],
    });

    // Score must reflect the 3/6 (50%) source coverage ceiling and CANNOT be 100
    expect(evaluation.overallScore).toBeLessThanOrEqual(75);
    expect(evaluation.overallScore).not.toBe(100);
    expect(evaluation.verdict).not.toBe("CERTIFIED_AUTHENTIC");
  });
});
