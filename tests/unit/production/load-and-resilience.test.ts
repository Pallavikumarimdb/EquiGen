import { describe, it, expect, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import {
  MAX_CACHED_PLANS,
  trajectoryBus,
} from "@/lib/ai/trajectory-emitter";
import {
  MAX_RATE_LIMIT_KEYS,
  getRateLimitStoreSize,
  rateLimit,
  resetRateLimits,
} from "@/lib/utils/rate-limit";
import {
  ConcurrencyCapacityError,
  ConcurrencyLimiter,
} from "@/lib/queue/concurrency-guard";
import { assertSafeXlsxBuffer } from "@/lib/excel/zip-slip-guard";

describe("Production Load, Concurrency & Security Stress Tests", () => {
  beforeEach(() => {
    trajectoryBus.clearCache();
    resetRateLimits();
  });

  it("bounds TrajectoryBus memory across 2,000+ concurrent/sequential plan runs", () => {
    const totalPlans = 2000;
    for (let i = 0; i < totalPlans; i++) {
      const planId = `stress_plan_${i}`;
      trajectoryBus.emitEvent(planId, "planner_thought", { step: i });
      trajectoryBus.emitEvent(planId, "tool_result", { ok: true });
    }

    expect(trajectoryBus.getCacheSize()).toBeLessThanOrEqual(MAX_CACHED_PLANS);
    // Most recent plan is retained while oldest plans were evicted
    expect(trajectoryBus.getHistory(`stress_plan_${totalPlans - 1}`).length).toBe(2);
    expect(trajectoryBus.getHistory("stress_plan_0").length).toBe(0);
  });

  it("bounds rate-limiter Map size under 25,000 unique IP churn attack", () => {
    const start = Date.now();
    for (let i = 0; i < 25_000; i++) {
      const res = rateLimit(`stress:ip:${i}`, 5, 60_000);
      expect(res.allowed).toBe(true);
    }
    const elapsedMs = Date.now() - start;

    expect(getRateLimitStoreSize()).toBeLessThanOrEqual(MAX_RATE_LIMIT_KEYS);
    expect(elapsedMs).toBeLessThan(2000);

    // Verify enforcement still blocks abusive single caller
    for (let j = 0; j < 5; j++) {
      expect(rateLimit("attacker:ip:1", 5, 60_000).allowed).toBe(true);
    }
    expect(rateLimit("attacker:ip:1", 5, 60_000).allowed).toBe(false);
  });

  it("enforces max concurrency and 503 backpressure under burst load", async () => {
    const limiter = new ConcurrencyLimiter("StressWorker", 3, 5);
    let currentActive = 0;
    let peakActive = 0;

    const makeJob = (ms: number) =>
      limiter.run(async () => {
        currentActive += 1;
        peakActive = Math.max(peakActive, currentActive);
        await new Promise((r) => setTimeout(r, ms));
        currentActive -= 1;
        return true;
      });

    // Fire 15 concurrent jobs (3 active + 5 queued = 8 accepted, 7 rejected with 503)
    const results = await Promise.allSettled(
      Array.from({ length: 15 }, () => makeJob(25)),
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled").length;
    const rejectedCapacity = results.filter(
      (r) =>
        r.status === "rejected" && r.reason instanceof ConcurrencyCapacityError,
    ).length;

    expect(peakActive).toBeLessThanOrEqual(3);
    expect(fulfilled).toBe(8);
    expect(rejectedCapacity).toBe(7);
    expect(limiter.getStats().active).toBe(0);
    expect(limiter.getStats().queued).toBe(0);
  });

  it("accepts valid .xlsx buffers and blocks Zip-Slip path traversal payloads", async () => {
    // 1. Valid real ExcelJS workbook
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Assumptions").addRow(["Growth", 0.12]);
    const validBuf = Buffer.from(await wb.xlsx.writeBuffer());
    expect(() => assertSafeXlsxBuffer(validBuf)).not.toThrow();

    // 2. Crafted ZIP Local File Header containing "../evil.sh"
    const entryName = Buffer.from("../../evil.sh", "utf8");
    const header = Buffer.alloc(30 + entryName.length);
    header.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    header.writeUInt16LE(entryName.length, 26);
    entryName.copy(header, 30);

    expect(() => assertSafeXlsxBuffer(header)).toThrow(/Zip-Slip/i);

    // 3. Crafted absolute path "/etc/passwd"
    const absName = Buffer.from("/etc/passwd", "utf8");
    const absHeader = Buffer.alloc(30 + absName.length);
    absHeader.writeUInt32LE(0x04034b50, 0);
    absHeader.writeUInt16LE(absName.length, 26);
    absName.copy(absHeader, 30);

    expect(() => assertSafeXlsxBuffer(absHeader)).toThrow(/unsafe archive/i);
  });
});
