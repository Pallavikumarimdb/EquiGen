import { describe, it, expect } from "vitest";
import {
  verifyGroundedNarrative,
  extractNumbersFromText,
  extractNumbersFromStructuredData,
} from "@/lib/ai/tools/narrative-verifier";

describe("Task 6: Grounded narrative text & number verification", () => {
  const structuredReportData = {
    company: {
      ticker: "RELIANCE",
      name: "Reliance Industries Limited",
    },
    valuation: {
      currentMarketPrice: 1167,
      baseTargetPrice: 1185.7,
      wacc: 0.115, // 11.5%
      revenueGrowth: 0.1242, // 12.42%
      ebitdaMargin: 0.18, // 18%
    },
    financials: {
      salesFY26: 1055780,
      ebitdaTTM: 183561,
      patTTM: 88167,
      epsTTM: 55.22,
      borrowingsFY26: 402962,
      netDebt: 243634,
      evEbitda: 10.3,
    },
  };

  it("extracts all valid numbers from structured data including scaled percentages", () => {
    const numbers = extractNumbersFromStructuredData(structuredReportData);
    expect(numbers.has(1167)).toBe(true);
    expect(numbers.has(1185.7)).toBe(true);
    expect(numbers.has(183561)).toBe(true);
    expect(numbers.has(88167)).toBe(true);
    expect(numbers.has(55.22)).toBe(true);
    // Multiplied percentages (11.5%, 12.42%, 18%)
    expect(numbers.has(11.5)).toBe(true);
    expect(numbers.has(18)).toBe(true);
  });

  it("approves narrative where every cited number is present in the structured data", () => {
    const text =
      "Reliance Industries reported TTM EBITDA of ₹183,561 Cr and TTM PAT of ₹88,167 Cr, resulting in EPS of 55.22. " +
      "At CMP of ₹1,167, the valuation model yields a fair value of ₹1,185.7 based on 18% EBITDA margin.";
    const result = verifyGroundedNarrative(text, structuredReportData);
    expect(result.isValid).toBe(true);
    expect(result.ungroundedNumbers).toHaveLength(0);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects a draft containing an unsupported / hallucinated number", () => {
    const hallucinatedText =
      "Reliance Industries reported sales of ₹1,055,780 Cr and TTM EBITDA of ₹183,561 Cr. " +
      "Management projected an aggressive growth of 45.8% driven by a new ₹99,999 Cr unannounced expansion.";
    const result = verifyGroundedNarrative(hallucinatedText, structuredReportData);
    expect(result.isValid).toBe(false);
    expect(result.ungroundedNumbers).toContain(45.8);
    expect(result.ungroundedNumbers).toContain(99999);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("strips sentences with ungrounded numbers when strip mode is requested", () => {
    const mixedText =
      "Reliance reported TTM EBITDA of ₹183,561 Cr. " +
      "The firm also supposedly won a secret contract worth ₹77,777 Cr in overseas markets. " +
      "Current market price trades at ₹1,167 per share.";
    const result = verifyGroundedNarrative(mixedText, structuredReportData, {
      stripUngroundedSentences: true,
    });
    expect(result.sanitizedText).toContain("Reliance reported TTM EBITDA of ₹183,561 Cr.");
    expect(result.sanitizedText).toContain("Current market price trades at ₹1,167 per share.");
    expect(result.sanitizedText).not.toContain("77,777");
    expect(result.rejectedSentences).toHaveLength(1);
  });
});
