import { describe, expect, it } from "vitest";
import {
  PILOT_COMPANIES,
  classifyCriticalEvent,
  generateEventHash,
  resolveCompany,
} from "@/lib/events/registry";
import {
  QUARTERLY_GOLDEN_DATASET,
  getGoldenQuarterlyFiling,
} from "@/lib/eval/golden-examples/quarterly/quarterly-golden-dataset";
import { EventPollerService } from "@/lib/events/event-poller-service";
import type { EventSource, RawExchangeAnnouncement } from "@/lib/events/types";

describe("W1-2 & W2-5: Pilot Companies & Entity Resolution", () => {
  it("defines exactly 10 pilot companies (5 Industrial/Consumer + 5 BFSI)", () => {
    expect(PILOT_COMPANIES).toHaveLength(10);

    const industrial = PILOT_COMPANIES.filter((c) => c.pillar === "industrial_consumer");
    const bfsi = PILOT_COMPANIES.filter((c) => c.pillar === "financial_sector");

    expect(industrial).toHaveLength(5);
    expect(bfsi).toHaveLength(5);
  });

  it("resolves companies by ISIN", () => {
    const tataSteel = resolveCompany({ isin: "INE081A01020" });
    expect(tataSteel?.ticker).toBe("TATASTEEL");
    expect(tataSteel?.bseCode).toBe("500470");

    const hdfc = resolveCompany({ isin: "INE040A01034" });
    expect(hdfc?.ticker).toBe("HDFCBANK");
  });

  it("resolves companies by BSE Scrip Code", () => {
    const rli = resolveCompany({ bseCode: "500325" });
    expect(rli?.ticker).toBe("RELIANCE");

    const icici = resolveCompany({ bseCode: "532174" });
    expect(icici?.ticker).toBe("ICICIBANK");
  });

  it("resolves companies by NSE Symbol or Ticker", () => {
    const hul = resolveCompany({ ticker: "HINDUNILVR.NS" });
    expect(hul?.ticker).toBe("HINDUNILVR");

    const sbi = resolveCompany({ nseCode: "SBIN" });
    expect(sbi?.ticker).toBe("SBIN");
  });

  it("resolves companies by fuzzy name match", () => {
    const titan = resolveCompany({ companyName: "Titan Company Limited" });
    expect(titan?.ticker).toBe("TITAN");

    const bajaj = resolveCompany({ companyName: "Bajaj Finance Ltd" });
    expect(bajaj?.ticker).toBe("BAJFINANCE");
  });

  it("returns null for unknown companies", () => {
    expect(resolveCompany({ isin: "INE999UNKNOWN" })).toBeNull();
    expect(resolveCompany({ bseCode: "999999" })).toBeNull();
  });
});

describe("W3-5: Deterministic Critical Event Classifier", () => {
  it("detects auditor resignations", () => {
    const res = classifyCriticalEvent(
      "Resignation of Statutory Auditor of the Company",
      "Company Update",
    );
    expect(res.isCritical).toBe(true);
    expect(res.category).toBe("auditor_resignation");
  });

  it("detects CEO/CFO leadership changes", () => {
    const cfo = classifyCriticalEvent(
      "Cessation of Chief Financial Officer (CFO) and KMP",
      "Announcement under Reg 30",
    );
    expect(cfo.isCritical).toBe(true);
    expect(cfo.category).toBe("leadership_change");

    const ceo = classifyCriticalEvent(
      "Appointment of Managing Director and CEO",
      "Board Outcome",
    );
    expect(ceo.isCritical).toBe(true);
    expect(ceo.category).toBe("leadership_change");
  });

  it("detects credit rating downgrades", () => {
    const rating = classifyCriticalEvent(
      "Credit Rating Downgrade by CRISIL Ratings to AA- with negative watch",
      "Credit Rating",
    );
    expect(rating.isCritical).toBe(true);
    expect(rating.category).toBe("rating_downgrade");
  });

  it("detects fraud, defaults, and insolvency", () => {
    const fraud = classifyCriticalEvent(
      "Intimation of Forensic Audit ordered by Lead Bank",
      "Disclosures",
    );
    expect(fraud.isCritical).toBe(true);
    expect(fraud.category).toBe("fraud_default");
  });

  it("detects M&A, demergers, and delisting", () => {
    const ma = classifyCriticalEvent(
      "Approval of Scheme of Arrangement and Demerger of Commercial Vehicles",
      "Board Outcome",
    );
    expect(ma.isCritical).toBe(true);
    expect(ma.category).toBe("ma_delisting");
  });

  it("detects financial results and guidance revisions", () => {
    const results = classifyCriticalEvent(
      "Outcome of Board Meeting - Unaudited Financial Results for Q2 FY25",
      "Financial Results",
    );
    expect(results.isCritical).toBe(true);
    expect(results.category).toBe("results_guidance");
  });

  it("ignores routine noise like loss of share certificates", () => {
    const noise = classifyCriticalEvent(
      "Loss of Share Certificate / Issue of Duplicate Share Certificate",
      "Loss of Share Certificates",
    );
    expect(noise.isCritical).toBe(false);
  });
});

describe("W2-1: Event Deduplication & Hashing", () => {
  it("produces identical hashes for identical filings", () => {
    const h1 = generateEventHash({
      exchange: "BSE",
      scripCode: "500470",
      headline: "Financial Results for Q2 FY25",
      filingTime: "2026-10-22T10:00:00.000Z",
    });

    const h2 = generateEventHash({
      exchange: "BSE",
      scripCode: "500470",
      headline: "Financial Results for Q2 FY25",
      filingTime: new Date("2026-10-22T10:00:00.000Z"),
    });

    expect(h1).toBe(h2);
  });

  it("produces distinct hashes for different headlines or times", () => {
    const h1 = generateEventHash({
      exchange: "BSE",
      scripCode: "500470",
      headline: "Financial Results for Q2 FY25",
      filingTime: "2026-10-22T10:00:00.000Z",
    });

    const h2 = generateEventHash({
      exchange: "BSE",
      scripCode: "500470",
      headline: "Outcome of Board Meeting",
      filingTime: "2026-10-22T10:00:00.000Z",
    });

    expect(h1).not.toBe(h2);
  });
});

describe("W2-4: Quarterly Results Golden Dataset", () => {
  it("contains exactly 20 verified quarterly filings", () => {
    expect(QUARTERLY_GOLDEN_DATASET).toHaveLength(20);
  });

  it("contains exactly 2 quarters (Q1 FY25 & Q2 FY25) for each of the 10 pilot companies", () => {
    for (const comp of PILOT_COMPANIES) {
      const q1 = getGoldenQuarterlyFiling(comp.ticker, "Q1 FY25");
      const q2 = getGoldenQuarterlyFiling(comp.ticker, "Q2 FY25");

      expect(q1, `Missing Q1 FY25 for ${comp.ticker}`).toBeDefined();
      expect(q2, `Missing Q2 FY25 for ${comp.ticker}`).toBeDefined();
      expect(q1?.isin).toBe(comp.isin);
      expect(q2?.isin).toBe(comp.isin);
    }
  });

  it("validates that all verified numbers are strictly bounded within min and max", () => {
    for (const filing of QUARTERLY_GOLDEN_DATASET) {
      const { revenueCr, patCr, eps, ebitdaCr, operatingProfitCr } = filing.figures;

      expect(revenueCr.verified).toBeGreaterThanOrEqual(revenueCr.min);
      expect(revenueCr.verified).toBeLessThanOrEqual(revenueCr.max);

      expect(patCr.verified).toBeGreaterThanOrEqual(patCr.min);
      expect(patCr.verified).toBeLessThanOrEqual(patCr.max);

      expect(eps.verified).toBeGreaterThanOrEqual(eps.min);
      expect(eps.verified).toBeLessThanOrEqual(eps.max);

      if (ebitdaCr) {
        expect(ebitdaCr.verified).toBeGreaterThanOrEqual(ebitdaCr.min);
        expect(ebitdaCr.verified).toBeLessThanOrEqual(ebitdaCr.max);
      }

      if (operatingProfitCr) {
        expect(operatingProfitCr.verified).toBeGreaterThanOrEqual(operatingProfitCr.min);
        expect(operatingProfitCr.verified).toBeLessThanOrEqual(operatingProfitCr.max);
      }
    }
  });
});

describe("W2-1: EventPollerService processing", () => {
  it("correctly normalizes raw exchange announcements into ProcessedMarketEvent", () => {
    const mockSource: EventSource = {
      name: "mock_exchange",
      exchange: "BSE",
      fetchRecentAnnouncements: async () => [
        {
          id: "ANN_101",
          exchange: "BSE",
          scripCode: "500470",
          companyName: "Tata Steel Limited",
          headline: "Resignation of Statutory Auditor of the Company",
          category: "Company Update",
          attachmentUrl: "https://www.bseindia.com/xml-data/corpfiling/AttachLive/auditor.pdf",
          filingTime: "2026-10-22T08:30:00.000Z",
        },
      ],
    };

    const poller = new EventPollerService([mockSource]);
    const raw: RawExchangeAnnouncement = {
      id: "ANN_101",
      exchange: "BSE",
      scripCode: "500470",
      companyName: "Tata Steel Limited",
      headline: "Resignation of Statutory Auditor of the Company",
      category: "Company Update",
      attachmentUrl: "https://www.bseindia.com/xml-data/corpfiling/AttachLive/auditor.pdf",
      filingTime: "2026-10-22T08:30:00.000Z",
    };

    const processed = poller.processAnnouncement(raw);

    expect(processed.ticker).toBe("TATASTEEL");
    expect(processed.isin).toBe("INE081A01020");
    expect(processed.isCritical).toBe(true);
    expect(processed.criticalCategory).toBe("auditor_resignation");
    expect(processed.verified).toBe(true);
    expect(processed.source).toBe("exchange_filing");
    expect(processed.hash).toBeTruthy();
  });
});
