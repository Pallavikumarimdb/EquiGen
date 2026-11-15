import { describe, it, expect } from "vitest";
import {
  getCompanyProfile,
  isCompanyVerified,
  getVerifiedCompanyTickers,
  COMPANY_REGISTRY,
} from "@/lib/companies/companyRegistry";

describe("Priority 1: Authoritative Company Registry & Fail-Closed Gating", () => {
  it("marks all registry entries as verified with authentic statutory figures", () => {
    const verifiedTickers = getVerifiedCompanyTickers();
    expect(verifiedTickers.length).toBeGreaterThanOrEqual(7);
    expect(verifiedTickers).toContain("INFY");
    expect(verifiedTickers).toContain("RELIANCE");
    expect(verifiedTickers).toContain("HDFCBANK");
    expect(verifiedTickers).toContain("TCS");
    expect(verifiedTickers).toContain("BHARTIARTL");
    expect(verifiedTickers).toContain("TATAMOTORS");
    expect(verifiedTickers).toContain("TATASTEEL");

    for (const ticker of verifiedTickers) {
      const entry = COMPANY_REGISTRY[ticker];
      expect(entry.isVerified).toBe(true);
      expect(entry.dataStatus).toBe("verified");
      expect(entry.bseScripCode).toMatch(/^\d{6}$/);
      expect(entry.cin).toMatch(/^L\d{5}[A-Z]{2}\d{4}PLC\d{6}$/);
      expect(entry.financials.revenueCr).toBeGreaterThan(0);
      expect(entry.financials.operatingProfitCr).toBeGreaterThan(0);
      expect(entry.financials.targetPrice).toBeGreaterThan(0);
      expect(entry.keyDrivers.length).toBeGreaterThanOrEqual(2);
      expect(isCompanyVerified(ticker)).toBe(true);
    }
  });

  it("fails closed on unassessed or unknown tickers without hallucinating metrics", () => {
    const unknownTickers = ["UNKNOWN_CORP", "RANDOM_TICKER", "XYZ_UNLISTED"];

    for (const ticker of unknownTickers) {
      expect(isCompanyVerified(ticker)).toBe(false);

      const profile = getCompanyProfile(ticker);

      // Core fail-closed assertions
      expect(profile.isVerified).toBe(false);
      expect(profile.dataStatus).toBe("not_assessed");

      // No hallucinated statutory identifiers
      expect(profile.bseScripCode).toBe("");
      expect(profile.cin).toBe("");
      expect(profile.registeredOffice).toContain("statutory filing required");
      expect(profile.ceoName).toBe("Not Assessed");
      expect(profile.cfoName).toBe("Not Assessed");
      expect(profile.sector).toBe("Not Assessed");
      expect(profile.industry).toBe("Not Assessed");

      // Zero financial hallucinations (strictly no fake ₹25,000 Cr revenue or ₹1,250 TP)
      expect(profile.financials.revenueCr).toBe(0);
      expect(profile.financials.operatingProfitCr).toBe(0);
      expect(profile.financials.patCr).toBe(0);
      expect(profile.financials.targetPrice).toBe(0);
      expect(profile.financials.baselinePrice).toBe(0);
      expect(profile.financials.totalAssetsCr).toBe(0);
      expect(profile.financials.totalEquityCr).toBe(0);
      expect(profile.financials.totalDebtCr).toBe(0);
      expect(profile.financials.filingRef).toBe("NOT_ASSESSED");

      // Management quotes must state not ingested rather than fabricating statements
      expect(profile.managementQuote.ceoQuote).toContain("not yet ingested");
      expect(profile.managementQuote.cfoQuote).toContain("ingestion via PDF upload");

      // No fake driver proposals
      expect(profile.keyDrivers).toEqual([]);
    }
  });

  it("resolves Tata Steel with verified manufacturing and metallurgical financials", () => {
    const tataSteel = getCompanyProfile("TATASTEEL");
    expect(tataSteel.isVerified).toBe(true);
    expect(tataSteel.dataStatus).toBe("verified");
    expect(tataSteel.bseScripCode).toBe("500470");
    expect(tataSteel.financials.revenueCr).toBe(53905);
    expect(tataSteel.financials.operatingProfitCr).toBe(6224);
    expect(tataSteel.financials.targetPrice).toBe(168.00);
    expect(tataSteel.ceoName).toBe("T. V. Narendran");
    expect(tataSteel.cfoName).toBe("Koushik Chatterjee");
  });
});
