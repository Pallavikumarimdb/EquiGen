import { describe, it, expect } from "vitest";
import { generateResultsUpdateNote } from "@/lib/report/results-update-generator";
import { auditResultsUpdateDraft } from "@/lib/report/results-update-compliance-gate";
import { generateResultsUpdateHtml } from "@/lib/pdf/results-update-pdf-template";
import { runHistoricalResultsUpdateDryRun } from "@/lib/eval/results-update-eval";
import { calculateEarningsVariance } from "@/lib/variance/variance-calculator";

describe("Results Update Note Suite (Week 7: W7-1 to W7-5)", () => {
  const sampleVariance = calculateEarningsVariance({
    ticker: "TATASTEEL",
    fiscalQuarter: "Q2 FY25",
    actuals: {
      revenueCr: 53905,
      patCr: 833,
      ebitdaCr: 6224,
      eps: 0.67,
    },
    forecast: {
      revenueEstimateCr: 52500,
      patEstimateCr: 750,
      ebitdaEstimateCr: 5900,
      epsEstimate: 0.60,
    },
  });

  describe("W7-1: Note Generation", () => {
    it("generates a complete Results Update Note with all institutional sections", () => {
      const note = generateResultsUpdateNote({
        companyName: "Tata Steel Limited",
        ticker: "TATASTEEL",
        sector: "industrial",
        varianceData: sampleVariance,
        currentMarketPrice: 150,
        previousTargetPrice: 165,
        revisedTargetPrice: 180,
      });

      expect(note.header.ticker).toBe("TATASTEEL");
      expect(note.header.recommendation).toBe("BUY"); // Upside 20% >= 15%
      expect(note.header.targetUpsidePct).toBe(20);
      expect(note.headline.verdictBadge).toBe("BEAT");
      expect(note.varianceTable.revenue.actual).toBe(53905);
      expect(note.revisedEstimates.years).toHaveLength(2);
      expect(note.concallIntelligence.guidance.length).toBeGreaterThan(0);
      expect(note.keyRisks.length).toBeGreaterThan(0);
      expect(note.sebiCompliance.analystCertification).toContain("certify that all views expressed");
    });
  });

  describe("W7-2: Concall Intelligence Extraction", () => {
    it("tags speaker roles, tone, and transcript locations correctly", () => {
      const note = generateResultsUpdateNote({
        companyName: "Tata Steel Limited",
        ticker: "TATASTEEL",
        sector: "industrial",
        varianceData: sampleVariance,
        currentMarketPrice: 150,
        previousTargetPrice: 165,
        revisedTargetPrice: 170,
        rawConcallQuotes: [
          {
            quote: "We maintain our FY25 capex guidance of 16000 crores.",
            speakerRole: "CFO",
            topic: "capex",
            sentiment: "positive",
            location: "Page 8, Para 2",
          },
        ],
      });

      expect(note.concallIntelligence.commitments[0].speaker).toBe("CFO");
      expect(note.concallIntelligence.commitments[0].transcriptLocation).toBe("Page 8, Para 2");
      expect(note.concallIntelligence.commitments[0].verbatimQuote).toContain("16000 crores");
    });
  });

  describe("W7-3: Compliance & Consistency Gate", () => {
    it("passes numerical consistency and enforces SEBI registration gate fail-closed", () => {
      const note = generateResultsUpdateNote({
        companyName: "Tata Steel Limited",
        ticker: "TATASTEEL",
        sector: "industrial",
        varianceData: sampleVariance,
        currentMarketPrice: 150,
        previousTargetPrice: 165,
        revisedTargetPrice: 180,
      });

      const audit = auditResultsUpdateDraft(note);
      expect(audit.isConsistent).toBe(true);
      if (process.env.SEBI_REG_NO && /^INH\d{9}$/.test(process.env.SEBI_REG_NO)) {
        expect(audit.status).toBe("APPROVED_FOR_DISTRIBUTION");
        expect(audit.isSebiCompliant).toBe(true);
        expect(audit.blockingReasons).toHaveLength(0);
      } else {
        expect(audit.status).toBe("BLOCKED");
        expect(audit.isSebiCompliant).toBe(false);
        expect(audit.sebiViolations.map((v) => v.rule)).toEqual([
          "SEBI RA Registration Number Validity",
        ]);
      }
    });

    it("blocks distribution if SEBI registration number is invalid", () => {
      const note = generateResultsUpdateNote({
        companyName: "Tata Steel Limited",
        ticker: "TATASTEEL",
        sector: "industrial",
        varianceData: sampleVariance,
        currentMarketPrice: 150,
        previousTargetPrice: 165,
        revisedTargetPrice: 180,
        sebiRegNo: "INVALID_REG_123", // Does not match INH[0-9]{9}
      });

      const audit = auditResultsUpdateDraft(note);
      expect(audit.status).toBe("BLOCKED");
      expect(audit.isSebiCompliant).toBe(false);
      expect(audit.blockingReasons.some((r) => r.includes("SEBI Registration Number"))).toBe(true);
    });

    it("blocks distribution if headline revenue contradicts variance table", () => {
      const note = generateResultsUpdateNote({
        companyName: "Tata Steel Limited",
        ticker: "TATASTEEL",
        sector: "industrial",
        varianceData: sampleVariance,
        currentMarketPrice: 150,
        previousTargetPrice: 165,
        revisedTargetPrice: 180,
      });

      // Deliberately corrupt executive summary text
      note.headline.executiveSummary = "Company reported revenue of ₹999,999 Cr which contradicts the filing.";

      const audit = auditResultsUpdateDraft(note);
      expect(audit.status).toBe("BLOCKED");
      expect(audit.isConsistent).toBe(false);
      expect(audit.blockingReasons.some((r) => r.includes("Revenue in executive summary contradicts"))).toBe(true);
    });
  });

  describe("W7-4: PDF HTML Template", () => {
    it("renders valid publication-grade HTML with print media rules", () => {
      const note = generateResultsUpdateNote({
        companyName: "Tata Steel Limited",
        ticker: "TATASTEEL",
        sector: "industrial",
        varianceData: sampleVariance,
        currentMarketPrice: 150,
        previousTargetPrice: 165,
        revisedTargetPrice: 180,
      });

      const html = generateResultsUpdateHtml(note);
      expect(html).toContain("<!DOCTYPE html>");
      expect(html).toContain("TATASTEEL Q2 FY25 Results Update Note");
      expect(html).toContain("SEBI (Research Analysts) Regulations, 2014");
      expect(html).toContain("53,905");
      expect(html).toContain("page-break-after: always;");
    });
  });

  describe("W7-5: 5-Result Historical Dry Run", () => {
    it("successfully evaluates all 5 historical results with 100% pass rate", () => {
      const suite = runHistoricalResultsUpdateDryRun();
      expect(suite.totalEvaluated).toBe(5);
      expect(suite.passedCount).toBe(5);
      expect(suite.allPassed).toBe(true);

      const hasValidSebiEnv = Boolean(
        process.env.SEBI_REG_NO && /^INH\d{9}$/.test(process.env.SEBI_REG_NO)
      );
      for (const res of suite.results) {
        expect(res.isComplete).toBe(true);
        expect(res.gateVerdict.isConsistent).toBe(true);
        if (hasValidSebiEnv) {
          expect(res.gateVerdict.status).toBe("APPROVED_FOR_DISTRIBUTION");
        } else {
          expect(res.gateVerdict.status).toBe("BLOCKED");
          expect(res.gateVerdict.sebiViolations.map((v) => v.rule)).toEqual([
            "SEBI RA Registration Number Validity",
          ]);
        }
        expect(res.htmlLength).toBeGreaterThan(1000);
      }
    });
  });
});
