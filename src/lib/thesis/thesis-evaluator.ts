/**
 * Living Thesis Claim Evaluator (Week 8: W8-1, W8-2)
 *
 * Tracks analyst thesis claims across quarterly results cycles:
 *  - Evaluates each claim as "intact", "drifting", or "broken" based on filing actuals.
 *  - Enforces Rule W8-2: "unknown stays not assessed — zero fabricated status".
 *  - Cites exact numeric evidence and computes drift margin.
 */

export type ThesisStatus = "intact" | "drifting" | "broken" | "not_assessed";

export interface ThesisClaimDefinition {
  id?: string;
  ticker: string;
  claim: string;
  driver: string;             // "ebitda_margin" | "revenue_growth" | "nim" | "credit_cost" | "roe" | "gnpa"
  modelValue: number;         // e.g. 0.18 for 18% margin
  breakThreshold: number;     // e.g. 0.15 for 15% margin
  direction: "greater_than" | "less_than";
  sourceSection?: string;
}

export interface ThesisEvaluationInput {
  claim: ThesisClaimDefinition;
  fiscalQuarter: string;
  observedMetrics: Record<string, number | null | undefined>; // e.g. { ebitda_margin: 0.182, revenue_growth: 0.14 }
  filingCitation?: string;
}

export interface ThesisEvaluationResult {
  ticker: string;
  fiscalQuarter: string;
  claim: string;
  driver: string;
  status: ThesisStatus;
  observedValue: number | null;
  modelValue: number;
  breakThreshold: number;
  evidence: string;
  verdictNote: string;
  assessedAt: string;
}

/**
 * Deterministically evaluates a single thesis claim against reported filing actuals.
 */
export function evaluateThesisClaim(input: ThesisEvaluationInput): ThesisEvaluationResult {
  const { claim, fiscalQuarter, observedMetrics, filingCitation } = input;
  const observed = observedMetrics[claim.driver];

  const now = new Date().toISOString();

  // Fail-closed rule (W8-2): Unknown stays not assessed
  if (observed === null || observed === undefined || !Number.isFinite(observed)) {
    return {
      ticker: claim.ticker,
      fiscalQuarter,
      claim: claim.claim,
      driver: claim.driver,
      status: "not_assessed",
      observedValue: null,
      modelValue: claim.modelValue,
      breakThreshold: claim.breakThreshold,
      evidence: "Metric not reported or unavailable in filing.",
      verdictNote: "Not Assessed: Filing did not provide a verifiable metric for this driver.",
      assessedAt: now,
    };
  }

  let status: ThesisStatus = "intact";
  let verdictNote = "";

  const isPct = Math.abs(claim.modelValue) <= 1.0;
  const fmt = (n: number) => isPct ? `${(n * 100).toFixed(1)}%` : n.toLocaleString();

  if (claim.direction === "greater_than") {
    if (observed >= claim.modelValue) {
      status = "intact";
      verdictNote = `Intact: Observed ${fmt(observed)} meets or exceeds model baseline of ${fmt(claim.modelValue)}.`;
    } else if (observed >= claim.breakThreshold) {
      status = "drifting";
      verdictNote = `Drifting: Observed ${fmt(observed)} trailed model baseline ${fmt(claim.modelValue)} but remains above thesis break threshold ${fmt(claim.breakThreshold)}.`;
    } else {
      status = "broken";
      verdictNote = `Broken: Observed ${fmt(observed)} breached thesis break threshold of ${fmt(claim.breakThreshold)}. Thesis impaired.`;
    }
  } else {
    // "less_than" (e.g. credit cost, GNPA, debt)
    if (observed <= claim.modelValue) {
      status = "intact";
      verdictNote = `Intact: Observed ${fmt(observed)} remained strictly within guided ceiling of ${fmt(claim.modelValue)}.`;
    } else if (observed <= claim.breakThreshold) {
      status = "drifting";
      verdictNote = `Drifting: Observed ${fmt(observed)} exceeded model baseline ${fmt(claim.modelValue)} but remains below break threshold ${fmt(claim.breakThreshold)}.`;
    } else {
      status = "broken";
      verdictNote = `Broken: Observed ${fmt(observed)} breached critical maximum tolerance of ${fmt(claim.breakThreshold)}. Thesis impaired.`;
    }
  }

  const citation = filingCitation ? ` Source: ${filingCitation}.` : "";
  const evidence = `${claim.driver} observed at ${fmt(observed)} in ${fiscalQuarter}.${citation}`;

  return {
    ticker: claim.ticker,
    fiscalQuarter,
    claim: claim.claim,
    driver: claim.driver,
    status,
    observedValue: observed,
    modelValue: claim.modelValue,
    breakThreshold: claim.breakThreshold,
    evidence,
    verdictNote,
    assessedAt: now,
  };
}

/**
 * Batch evaluates an array of thesis claims for a company against reported quarterly results.
 */
export function evaluateAllCompanyClaims(
  claims: ThesisClaimDefinition[],
  fiscalQuarter: string,
  observedMetrics: Record<string, number | null | undefined>,
  filingCitation?: string
): ThesisEvaluationResult[] {
  return claims.map((claim) =>
    evaluateThesisClaim({
      claim,
      fiscalQuarter,
      observedMetrics,
      filingCitation,
    })
  );
}
