import { NextRequest, NextResponse } from "next/server";
import { synthesisAgent, SynthesisInput } from "@/lib/ai/subagents/synthesis-agent";
import { getDecryptedApiKey } from "@/lib/utils/api-keys";
import { assertPlanOwnership, isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

/**
 * POST /api/agent/run-synthesis
 * Triggers the Synthesis & Report Generation Subagent.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    // The tenant guard guarantees a concrete orgId; tenancy fails closed rather than defaulting.
    const orgId = session.orgId;
    const body = await req.json();
    const { planId, runId, ticker, companyName, depth, documentData, modelingData, marketIntelData } = body;

    if (!planId || !ticker || !companyName) {
      return NextResponse.json(
        { message: "planId, ticker, and companyName are required fields." },
        { status: 400 }
      );
    }

    // SECURITY: this route performed no plan lookup at all — `planId` went straight
    // into the synthesis agent, so any authenticated user could write a subagentRun
    // into another tenant's plan. Ownership must be proven from the row.
    if (!(await assertPlanOwnership(session, planId))) {
      return NextResponse.json(
        { message: "Forbidden. This research plan belongs to another organization." },
        { status: 403 }
      );
    }

    const input: SynthesisInput = {
      planId,
      runId,
      ticker: ticker.toUpperCase(),
      companyName,
      depth: depth ?? "standard",
      documentData,
      modelingData,
      marketIntelData,
    };

    let apiKey: string | null | undefined = req.headers.get("x-groq-api-key");
    if (!apiKey) {
      const dbKey = await getDecryptedApiKey(orgId, "groq").catch(() => null);
      if (dbKey) apiKey = dbKey;
    }
    if (!apiKey) {
      apiKey = process.env.GROQ_API_KEY || null;
    }
    const result = await synthesisAgent.run(input, apiKey ?? undefined);

    return NextResponse.json({ success: true, result });
  } catch (error: unknown) {
    console.error("[/api/agent/run-synthesis POST] Error:", error);
    return NextResponse.json({ message: "Internal Server Error." }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
