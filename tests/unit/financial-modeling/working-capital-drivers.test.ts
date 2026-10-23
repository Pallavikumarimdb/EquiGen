import { describe, it, expect } from "vitest";
import {
  deriveWorkingCapitalDrivers,
} from "@/lib/financial-modeling/working-capital-calculator";

describe("Task 10: Company-specific working-capital drivers", () => {
  it("derives DSO and cash conversion cycle for the Reliance fixture from statements", () => {
    // Reliance FY26 consolidated statement data:
    // Sales: 1,055,780 Cr
    // Receivables: ~57,851 Cr (yields 20 days DSO)
    // Debtor days FY26: 20
    // Cash conversion cycle FY26: 25
    const relianceStatements = {
      revenueCr: 1055780,
      debtorDays: 20,
      cashConversionCycleDays: 25,
      source: "Reliance Industries Annual Report FY26",
    };

    const drivers = deriveWorkingCapitalDrivers(relianceStatements);

    expect(drivers.dso).toBe(20);
    expect(drivers.cashConversionCycle).toBe(25);
    expect(drivers.dsoStatus).toBe("assessed");
    expect(drivers.cccStatus).toBe("assessed");
    expect(drivers.source).toContain("Reliance Industries");

    // Must be within 0.5 tolerance of Reliance fixture expectation (20d, 25d)
    expect(Math.abs((drivers.dso ?? 0) - 20)).toBeLessThanOrEqual(0.5);
    expect(Math.abs((drivers.cashConversionCycle ?? 0) - 25)).toBeLessThanOrEqual(0.5);
  });

  it("calculates DSO mathematically from receivables and revenue when direct days are not pre-calculated", () => {
    const rawStatement = {
      revenueCr: 100000,
      tradeReceivablesCr: 5479, // (5479 / 100000) * 365 = 20 days
      source: "Balance Sheet & P&L Disclosures",
    };

    const drivers = deriveWorkingCapitalDrivers(rawStatement);
    expect(drivers.dso).toBe(20);
    expect(drivers.dsoStatus).toBe("assessed");
  });

  it("fails closed to Not Assessed without defaulting to generic 55/60 days when statements lack working capital", () => {
    const emptyStatements = {
      revenueCr: 100000,
      // No receivables, no inventory, no payables, no debtor days
    };

    const drivers = deriveWorkingCapitalDrivers(emptyStatements);
    expect(drivers.dso).toBeNull();
    expect(drivers.cashConversionCycle).toBeNull();
    expect(drivers.dsoStatus).toBe("not_assessed");
    expect(drivers.cccStatus).toBe("not_assessed");
    expect(drivers.dso).not.toBe(55); // Never 55 default
    expect(drivers.cashConversionCycle).not.toBe(60); // Never 60 default
  });
});
