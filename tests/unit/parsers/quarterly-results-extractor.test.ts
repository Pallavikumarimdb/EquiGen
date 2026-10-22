import { describe, expect, it } from "vitest";
import { extractQuarterlyResults } from "@/lib/parsers/quarterly-results-extractor";

describe("W3-1 & W3-2: Quarterly Results Structured Extractor & Math Auditor", () => {
  it("extracts consolidated figures and detects Crores reporting unit", () => {
    const rawFiling = `
      TATA STEEL LIMITED
      STATEMENT OF CONSOLIDATED FINANCIAL RESULTS FOR THE QUARTER ENDED JUNE 30, 2024
      (₹ in Crores)

      1. Revenue from operations: 54,771.20
      2. Operating Profit / EBITDA: 6,694.50
      3. Profit before Tax (PBT): 1,350.10
      4. Net Profit for the period (PAT): 919.40
      5. Diluted Earnings Per Share (in ₹): 0.74
    `;

    const res = extractQuarterlyResults({
      text: rawFiling,
      ticker: "TATASTEEL",
    });

    expect(res.reportingStandard).toBe("IndAS Consolidated");
    expect(res.rawUnit).toBe("crores");
    expect(res.unitConversionMultiplier).toBe(1.0);
    expect(res.revenueCr).toBe(54771.2);
    expect(res.ebitdaCr).toBe(6694.5);
    expect(res.pbtCr).toBe(1350.1);
    expect(res.patCr).toBe(919.4);
    expect(res.eps).toBe(0.74);
    expect(res.mathAudit.isConsistent).toBe(true);
    expect(res.mathAudit.errors).toHaveLength(0);
  });

  it("handles unit mismatch by automatically converting Lakhs to Crores", () => {
    // 15,339 Crores reported in Lakhs is 1,533,900 Lakhs
    const rawLakhsFiling = `
      HINDUSTAN UNILEVER LIMITED
      STANDALONE FINANCIAL RESULTS FOR THE QUARTER ENDED JUNE 30, 2024
      (Rs. in Lakhs)

      Revenue from operations: 1533900
      Operating EBITDA: 360600
      Profit after Tax: 253800
      Basic and Diluted EPS: 10.80
    `;

    const res = extractQuarterlyResults({
      text: rawLakhsFiling,
      ticker: "HINDUNILVR",
    });

    expect(res.reportingStandard).toBe("IndAS Standalone");
    expect(res.rawUnit).toBe("lakhs");
    expect(res.unitConversionMultiplier).toBe(0.01);

    // Converted to Crores
    expect(res.revenueCr).toBe(15339);
    expect(res.ebitdaCr).toBe(3606);
    expect(res.patCr).toBe(2538);
    // EPS is in ₹/share, so it is NOT scaled by Lakhs multiplier
    expect(res.eps).toBe(10.8);
    expect(res.mathAudit.isConsistent).toBe(true);
  });

  it("extracts banking metrics including NII, Operating Profit, and NPA ratios", () => {
    const rawBankFiling = `
      HDFC BANK LIMITED
      STATEMENT OF STANDALONE FINANCIAL RESULTS FOR THE QUARTER ENDED JUNE 30, 2024
      (₹ in Crores)

      Total Income: 82,705.40
      Net Interest Income: 29,837.10
      Operating Profit before Provisions: 23,838.20
      Net Profit after Tax: 16,175.00
      Diluted EPS: 21.32
      Gross NPA Ratio: 1.33%
      Net NPA Ratio: 0.39%
    `;

    const res = extractQuarterlyResults({
      text: rawBankFiling,
      ticker: "HDFCBANK",
    });

    expect(res.revenueCr).toBe(82705.4);
    expect(res.netInterestIncomeCr).toBe(29837.1);
    expect(res.operatingProfitCr).toBe(23838.2);
    expect(res.patCr).toBe(16175);
    expect(res.eps).toBe(21.32);
    expect(res.gnpaPercent).toBe(1.33);
    expect(res.nnpaPercent).toBe(0.39);
    expect(res.mathAudit.isConsistent).toBe(true);
  });

  it("detects math violations when Net NPA exceeds Gross NPA", () => {
    const invertedBank = `
      Total Income: 10000
      Gross NPA Ratio: 1.2%
      Net NPA Ratio: 2.5%
    `;

    const res = extractQuarterlyResults({ text: invertedBank });
    expect(res.mathAudit.isConsistent).toBe(false);
    expect(res.mathAudit.errors.some((e) => e.includes("Net NPA"))).toBe(true);
  });

  it("detects unit mismatch errors when PAT exceeds Revenue", () => {
    const brokenFiling = `
      Revenue from operations: 500
      Profit after Tax: 2500
    `;

    const res = extractQuarterlyResults({ text: brokenFiling });
    expect(res.mathAudit.isConsistent).toBe(false);
    expect(res.mathAudit.errors.some((e) => e.includes("exceeds Total Revenue"))).toBe(true);
  });
});
