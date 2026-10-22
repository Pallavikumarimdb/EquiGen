import { NextRequest, NextResponse } from "next/server";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { runWhatIfScenario, type WhatIfInput } from "@/lib/financial-modeling/what-if-engine";

/**
 * POST /api/what-if (Week 6: W6-1)
 *
 * Runs a deterministic what-if re-valuation by applying driver deltas to baseline model
 * parameters using the single valuation engine. Returns baseline vs revised comparison,
 * target price diff, implied multiple diff, and arithmetic provenance audit.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;

  try {
    const body = (await req.json()) as WhatIfInput;
    const { ticker, sector, baselineCorporateDrivers, baselineBankingDrivers, deltas } = body;

    if (!ticker) {
      return NextResponse.json({ error: "ticker is required" }, { status: 400 });
    }

    if (!deltas || typeof deltas !== "object") {
      return NextResponse.json({ error: "deltas object is required" }, { status: 400 });
    }

    if (!baselineCorporateDrivers && !baselineBankingDrivers) {
      return NextResponse.json(
        { error: "Either baselineCorporateDrivers or baselineBankingDrivers must be provided" },
        { status: 400 }
      );
    }

    const output = runWhatIfScenario({
      ticker: ticker.toUpperCase(),
      sector,
      baselineCorporateDrivers,
      baselineBankingDrivers,
      deltas,
    });

    return NextResponse.json({ success: true, ...output });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[POST /api/what-if] Valuation failed:", msg);
    return NextResponse.json({ error: msg }, { status: 422 });
  }
}
