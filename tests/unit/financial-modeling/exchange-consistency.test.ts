import { describe, it, expect } from "vitest";
import {
  resolveCompanyTicker,
  resolveDesignatedExchange,
  isBseOnlyTicker,
} from "@/lib/ai/tools/ticker-resolver";
import {
  buildValuationBands,
  type RawHistoricalCandle,
} from "@/lib/financial-modeling/valuation-bands-engine";
import { normalizeEquityResearchData } from "@/lib/utils/report-normalizer";

describe("Exchange Selection & Single-Exchange Consistency Rules", () => {
  describe("Rule 1: Default to NSE for stocks listed on both exchanges", () => {
    it("resolves dual-listed large caps to NSE by default", async () => {
      const reliance = await resolveCompanyTicker("Reliance Industries Limited", "RELIANCE");
      expect(reliance.exchange).toBe("NSE");
      expect(reliance.symbol).toBe("RELIANCE.NS");
      expect(reliance.ticker).toBe("RELIANCE");
      expect(reliance.isDualListed).toBe(true);

      const tcs = await resolveCompanyTicker("Tata Consultancy Services Limited", "TCS");
      expect(tcs.exchange).toBe("NSE");
      expect(tcs.symbol).toBe("TCS.NS");
      expect(tcs.isDualListed).toBe(true);

      const infy = await resolveCompanyTicker("Infosys Limited", "INFY");
      expect(infy.exchange).toBe("NSE");
      expect(infy.symbol).toBe("INFY.NS");
      expect(infy.isDualListed).toBe(true);
    });

    it("defaults designated exchange to NSE for dual-listed equities", () => {
      expect(resolveDesignatedExchange("RELIANCE")).toBe("NSE");
      expect(resolveDesignatedExchange("TCS")).toBe("NSE");
      expect(resolveDesignatedExchange("HDFCBANK")).toBe("NSE");
      expect(resolveDesignatedExchange("ICICIBANK")).toBe("NSE");
    });

    it("resolves dual-listed BSE scrip code to NSE by default when no preference is specified", async () => {
      // 500325 is Reliance Industries BSE scrip code
      const resolved = await resolveCompanyTicker("Reliance Industries Limited", "500325");
      expect(resolved.ticker).toBe("RELIANCE");
      expect(resolved.symbol).toBe("RELIANCE.NS");
      expect(resolved.exchange).toBe("NSE");
      expect(resolved.isDualListed).toBe(true);
    });
  });

  describe("Rule 2: Use BSE when a stock is BSE-only", () => {
    it("identifies BSE-only stocks and routes them to BSE", async () => {
      expect(isBseOnlyTicker("INDAG")).toBe(true);
      expect(isBseOnlyTicker("ELIXIR")).toBe(true);
      expect(isBseOnlyTicker("SCANPOINT")).toBe(true);
      expect(isBseOnlyTicker("543210.BO")).toBe(true);

      expect(resolveDesignatedExchange("ELIXIR")).toBe("BSE");
      expect(resolveDesignatedExchange("SCANPOINT")).toBe("BSE");
      expect(resolveDesignatedExchange("543210.BO")).toBe("BSE");
    });

    it("does not classify dual-listed stocks as BSE-only", () => {
      expect(isBseOnlyTicker("RELIANCE")).toBe(false);
      expect(isBseOnlyTicker("TCS")).toBe(false);
      expect(isBseOnlyTicker("INFY")).toBe(false);
    });
  });

  describe("Rule 3: Allow per-company override if an analyst prefers the other exchange", () => {
    it("allows analyst to override a dual-listed stock to BSE", async () => {
      const resBse = await resolveCompanyTicker("Reliance Industries Limited", "RELIANCE", {
        preferredExchange: "BSE",
      });
      expect(resBse.exchange).toBe("BSE");
      expect(resBse.symbol).toBe("RELIANCE.BO");
      expect(resBse.ticker).toBe("RELIANCE");
      expect(resBse.isDualListed).toBe(true);

      expect(resolveDesignatedExchange("RELIANCE", "BSE")).toBe("BSE");
      expect(resolveDesignatedExchange("TCS", "BSE")).toBe("BSE");
    });

    it("allows analyst to override a dual-listed BSE scrip code to BSE", async () => {
      const resBse = await resolveCompanyTicker("Reliance Industries Limited", "500325", {
        preferredExchange: "BSE",
      });
      expect(resBse.exchange).toBe("BSE");
      expect(resBse.symbol).toBe("RELIANCE.BO");
    });

    it("allows analyst to explicitly specify NSE preference", async () => {
      const resNse = await resolveCompanyTicker("Reliance Industries Limited", "RELIANCE", {
        preferredExchange: "NSE",
      });
      expect(resNse.exchange).toBe("NSE");
      expect(resNse.symbol).toBe("RELIANCE.NS");
      expect(resolveDesignatedExchange("500325.BO", "NSE")).toBe("NSE");
    });
  });

  describe("Rule 4: Never mix exchanges within one company's market cap, P/E, valuation bands or return history", () => {
    // Generate 36 synthetic monthly candles for deterministic valuation bands testing
    const candles: RawHistoricalCandle[] = [];
    const baseDate = new Date("2023-11-01T00:00:00Z");
    for (let i = 0; i < 36; i++) {
      const d = new Date(baseDate);
      d.setUTCMonth(d.getUTCMonth() + i);
      candles.push({
        timestamp: Math.floor(d.getTime() / 1000),
        close: 1000 + i * 10,
      });
    }

    it("valuation bands engine stamps designated exchange consistently", async () => {
      // 1. Default to NSE
      const nseBands = await buildValuationBands({
        ticker: "RELIANCE",
        historicalCandles: candles,
        currentPrice: 1360,
      });
      expect(nseBands.exchange).toBe("NSE");
      expect(nseBands.currentPrice).toBe(1360);

      // 2. Analyst override to BSE
      const bseBands = await buildValuationBands({
        ticker: "RELIANCE",
        historicalCandles: candles,
        currentPrice: 1358,
        preferredExchange: "BSE",
      });
      expect(bseBands.exchange).toBe("BSE");
      expect(bseBands.currentPrice).toBe(1358);
    });

    it("report normalizer preserves designated exchange without cross-exchange contamination", () => {
      // Report designated on NSE
      const nseReport = normalizeEquityResearchData({
        ticker: "RELIANCE",
        companyName: "Reliance Industries Limited",
        companyData: {
          exchange: "NSE",
          marketCap: 1850000,
          pe: "24.2",
          highLow52W: "₹1,150 - ₹1,610",
        },
        recommendation: {
          currentPrice: 1365,
        },
      });

      expect(nseReport.company.exchange).toBe("NSE");
      expect(nseReport.companyData?.exchange).toBe("NSE");
      expect(nseReport.companyData?.marketCap).toBe(1850000);
      expect(nseReport.companyData?.pe).toBe(24.2);

      // Report designated on BSE via analyst override
      const bseReport = normalizeEquityResearchData({
        ticker: "RELIANCE",
        companyName: "Reliance Industries Limited",
        companyData: {
          exchange: "BSE",
          marketCap: 1848500,
          pe: "24.1",
          highLow52W: "₹1,148 - ₹1,608",
        },
        recommendation: {
          currentPrice: 1363,
        },
      });

      expect(bseReport.company.exchange).toBe("BSE");
      expect(bseReport.companyData?.exchange).toBe("BSE");
      expect(bseReport.companyData?.marketCap).toBe(1848500);
      expect(bseReport.companyData?.pe).toBe(24.1);
    });
  });
});
