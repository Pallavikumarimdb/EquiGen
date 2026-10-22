import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { evaluateThesisClaim } from "@/lib/thesis/thesis-evaluator";

/**
 * POST /api/thesis/assess (Week 8: W8-2)
 *
 * Assesses claims against reported quarterly metrics and records evidence history.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const { ticker, fiscalQuarter, observedMetrics, filingCitation } = body;

    if (!ticker || !fiscalQuarter || !observedMetrics) {
      return NextResponse.json(
        { error: "ticker, fiscalQuarter, and observedMetrics object are required" },
        { status: 400 }
      );
    }

    const claims = await prisma.thesisClaim.findMany({
      where: {
        orgId: session.orgId,
        ticker: ticker.toUpperCase(),
      },
    });

    if (claims.length === 0) {
      return NextResponse.json({ message: "No active thesis claims found for this ticker", evaluated: [] });
    }

    const evaluationResults = [];

    for (const claim of claims) {
      const evaluation = evaluateThesisClaim({
        claim: {
          ticker: claim.ticker,
          claim: claim.claim,
          driver: claim.driver,
          modelValue: claim.modelValue,
          breakThreshold: claim.breakThreshold,
          direction: claim.direction as "greater_than" | "less_than",
          sourceSection: claim.sourceSection,
        },
        fiscalQuarter,
        observedMetrics,
        filingCitation,
      });

      // Update current status on ThesisClaim
      await prisma.thesisClaim.update({
        where: { id: claim.id },
        data: {
          status: evaluation.status,
          lastAssessedAt: new Date(evaluation.assessedAt),
          evidence: evaluation.evidence,
          verdictNote: evaluation.verdictNote,
        },
      });

      // Persist snapshot to ThesisClaimHistory
      await prisma.thesisClaimHistory.create({
        data: {
          claimId: claim.id,
          fiscalQuarter,
          observedValue: evaluation.observedValue,
          status: evaluation.status,
          evidence: evaluation.evidence,
          assessedAt: new Date(evaluation.assessedAt),
        },
      });

      evaluationResults.push(evaluation);
    }

    return NextResponse.json({ success: true, evaluated: evaluationResults });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[POST /api/thesis/assess] Error:", msg);
    return NextResponse.json({ error: "Failed to assess thesis claims" }, { status: 500 });
  }
}
