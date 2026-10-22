import { describe, it, expect } from "vitest";
import { NseAnnouncementsAdapter } from "@/lib/events/nse-announcements-adapter";

describe("NSE Corporate Announcements Adapter (Week 9: W9-5)", () => {
  const adapter = new NseAnnouncementsAdapter();

  it("normalizes official NSE API announcement row into canonical format", () => {
    const rawRow = {
      symbol: "TATASTEEL",
      companyName: "Tata Steel Limited",
      desc: "Financial Results for the Quarter and Half Year ended September 30, 2024",
      sub: "Financial Results",
      attmnt: "TATASTEEL_22102024_results.pdf",
      sort_date: "2024-11-06T15:30:00.000Z",
    };

    const normalized = adapter.normalizeNseRow(rawRow);
    expect(normalized).not.toBeNull();
    expect(normalized?.exchange).toBe("NSE");
    expect(normalized?.scripCode).toBe("TATASTEEL");
    expect(normalized?.headline).toContain("Financial Results");
    expect(normalized?.attachmentUrl).toBe("https://nsearchives.nseindia.com/corporate/TATASTEEL_22102024_results.pdf");
    expect(typeof normalized?.filingTime).toBe("string");
  });

  it("returns null when required fields are missing", () => {
    const incompleteRow = {
      desc: "Missing symbol entirely",
    };

    const normalized = adapter.normalizeNseRow(incompleteRow);
    expect(normalized).toBeNull();
  });

  it("preserves direct HTTP PDF links if already fully qualified", () => {
    const rawRow = {
      symbol: "RELIANCE",
      desc: "Outcome of Board Meeting",
      attmnt: "https://custom.nseindia.com/files/outcome.pdf",
    };

    const normalized = adapter.normalizeNseRow(rawRow);
    expect(normalized?.attachmentUrl).toBe("https://custom.nseindia.com/files/outcome.pdf");
  });
});
