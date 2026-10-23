import { describe, it, expect } from "vitest";
import { computeSotpValuation, CONGLOMERATE_BLUEPRINTS } from "@/lib/financial-modeling/sotp-valuation-engine";

describe("Sum-of-the-Parts (SOTP) Valuation Engine", () => {
  it("computes institutional SOTP valuation for Reliance Industries across discrete divisions", () => {
    // Post-bonus share count for Reliance is ~1,353.3 Cr shares
    // Consolidated net debt is ~₹1,15,000 Cr
    const result = computeSotpValuation({
      ticker: "RELIANCE",
      companyName: "Reliance Industries Limited",
      sharesOutstandingCr: 1353.3,
      consolidatedNetDebtCr: 115000,
      holdingCompanyDiscountPct: 0.05,
    });

    expect(result.segments.length).toBeGreaterThanOrEqual(4);
    expect(result.totalSegmentEvCr).toBeGreaterThan(1500000); // Over ₹15 Lakh Cr total EV
    expect(result.netEquityValueCr).toBeGreaterThan(1200000);
    expect(result.baseTargetPrice).toBeGreaterThan(900);
    expect(result.baseTargetPrice).toBeLessThan(2000);

    // Monotonicity: Bull >= Base >= Bear
    expect(result.bullTargetPrice).toBeGreaterThanOrEqual(result.baseTargetPrice);
    expect(result.baseTargetPrice).toBeGreaterThanOrEqual(result.bearTargetPrice);

    // Verify key divisions are represented
    const segmentNames = result.segments.map((s) => s.name);
    expect(segmentNames.some((n) => n.includes("Retail"))).toBe(true);
    expect(segmentNames.some((n) => n.includes("Jio"))).toBe(true);
    expect(segmentNames.some((n) => n.includes("Oil-to-Chemicals"))).toBe(true);

    // Verify percentage breakdown sums to approximately 100%
    const totalPct = result.segmentBreakdownTable.reduce((sum, s) => sum + s.pctOfTotalValue, 0);
    expect(totalPct).toBeGreaterThanOrEqual(99.0);
    expect(totalPct).toBeLessThanOrEqual(101.0);
  });

  it("computes SOTP valuation for Tata Motors across JLR, CV, PV and Tata Technologies", () => {
    const result = computeSotpValuation({
      ticker: "TATAMOTORS",
      companyName: "Tata Motors Limited",
      sharesOutstandingCr: 368.0,
      consolidatedNetDebtCr: 25000,
      holdingCompanyDiscountPct: 0.05,
    });

    expect(result.segments.length).toBe(4);
    expect(result.baseTargetPrice).toBeGreaterThan(700);
    expect(result.baseTargetPrice).toBeLessThan(1600);
    expect(result.bullTargetPrice).toBeGreaterThan(result.baseTargetPrice);
  });

  it("handles custom segment configurations deterministically", () => {
    const customResult = computeSotpValuation({
      ticker: "CUSTOM_HOLDCO",
      companyName: "Custom Holding Corp",
      sharesOutstandingCr: 100,
      consolidatedNetDebtCr: 10000,
      holdingCompanyDiscountPct: 0.10,
      segments: [
        {
          id: "div_a",
          name: "Division A",
          industry: "Manufacturing",
          valuationMethod: "EV_EBITDA",
          baseMetricCr: 5000,
          multiple: 10.0,
          ownershipPct: 1.0,
          enterpriseValueCr: 50000,
        },
        {
          id: "div_b",
          name: "Division B",
          industry: "Software",
          valuationMethod: "EV_EBITDA",
          baseMetricCr: 2000,
          multiple: 20.0,
          ownershipPct: 0.50,
          enterpriseValueCr: 20000,
        },
      ],
    });

    // Total EV = 50,000 + 20,000 = 70,000
    // Net Equity Pre-discount = 70,000 - 10,000 = 60,000
    // 10% HoldCo Discount = 6,000 -> Net Equity = 54,000
    // Per share = 54,000 / 100 = 540
    expect(customResult.totalSegmentEvCr).toBe(70000);
    expect(customResult.holdingCompanyDiscountCr).toBe(6000);
    expect(customResult.netEquityValueCr).toBe(54000);
    expect(customResult.baseTargetPrice).toBe(540);
  });
});
