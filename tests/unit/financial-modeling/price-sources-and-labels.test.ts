import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  computeValuationBands,
  isMonthComplete,
  getMonthCloseLabel,
  type RawHistoricalCandle,
} from "@/lib/financial-modeling/valuation-bands-engine";

describe("Task 8: Price sources, truthful labels and incomplete month gating", () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
    vi.useRealTimers();
  });

  it("determines whether a given month is completed based on asOf timestamp", () => {
    // Set date to Oct 23, 2026 (mid-month)
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-23T12:13:00Z"));

    // September 2026 is fully ended
    expect(isMonthComplete("2026-09", new Date("2026-10-23T12:13:00Z"))).toBe(true);
    expect(getMonthCloseLabel("2026-09", new Date("2026-10-23T12:13:00Z"))).toBe("Month-End Close");

    // October 2026 is currently active and NOT ended
    expect(isMonthComplete("2026-10", new Date("2026-10-23T12:13:00Z"))).toBe(false);
    expect(getMonthCloseLabel("2026-10", new Date("2026-10-23T12:13:00Z"))).toBe(
      "Month-to-Date Close (Incomplete Month)"
    );
  });

  it("never labels a partial month as month-end close in valuation bands output", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-23T12:13:00Z"));

    // Generate 36 monthly candles ending in October 2026
    const candles: RawHistoricalCandle[] = [];
    const baseDate = new Date("2023-11-01T00:00:00Z");
    for (let i = 0; i < 36; i++) {
      const d = new Date(baseDate);
      d.setUTCMonth(d.getUTCMonth() + i);
      candles.push({
        timestamp: Math.floor(d.getTime() / 1000),
        close: 1000 + i * 5,
      });
    }

    const res = await computeValuationBands({
      ticker: "RELIANCE",
      historicalCandles: candles,
      currentPrice: 1167,
      source: "BSE Direct Feed",
    });

    expect(res.monthEndDate).toBe("2026-10");
    expect(res.isMonthEnded).toBe(false);
    expect(res.monthEndLabel).toBe("Month-to-Date Close (Incomplete Month)");
    expect(res.source).toBe("BSE Direct Feed");
  });

  it("labels Yahoo-derived prices truthfully as Yahoo Finance (Unverified)", async () => {
    const candles: RawHistoricalCandle[] = [];
    for (let i = 0; i < 36; i++) {
      candles.push({
        timestamp: 1600000000 + i * 2500000,
        close: 1000 + i,
      });
    }

    const res = await computeValuationBands({
      ticker: "RELIANCE",
      historicalCandles: candles,
      source: "Yahoo Finance",
    });

    // Truthful label matching the adapter that produced the value
    expect(res.source).toBe("Yahoo Finance (Unverified)");
  });

  it("gates unverified Yahoo feeds in production environments", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.ALLOW_UNVERIFIED_PRICE_SOURCES;

    // Attempting to run with no candles (triggering Yahoo fetch) in production should fail
    await expect(
      computeValuationBands({
        ticker: "RELIANCE",
        currentPrice: 1167,
        allowSyntheticHistory: false,
      })
    ).rejects.toThrow();
  });
});
