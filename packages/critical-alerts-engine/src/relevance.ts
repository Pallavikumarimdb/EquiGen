import { CriticalCategory } from "./types.js";

export interface RelevanceScoreOptions {
  category?: CriticalCategory;
  headline: string;
  isCoveredCompany: boolean;
  hasAttachmentPdf: boolean;
  sourceTier: "tier_1_exchange" | "tier_2_regulatory" | "tier_3_media";
}

export interface RelevanceScoreResult {
  score: number; // 0 - 100
  lane: "priority" | "digest";
  reasons: string[];
}

const CATEGORY_SCORES: Record<CriticalCategory, number> = {
  auditor_resignation: 95,
  fraud_default: 90,
  regulatory_action: 85,
  leadership_change: 80,
  rating_downgrade: 75,
  ma_delisting: 70,
  promoter_stake: 65,
  fund_raise: 55,
  results_guidance: 50,
};

/**
 * Institutional Relevance Scorer:
 * Gives highest priority to covered companies and high-severity regulatory triggers,
 * ensuring analysts aren't spammed with extraneous market noise.
 */
export function scoreEventRelevance(options: RelevanceScoreOptions): RelevanceScoreResult {
  let score = 0;
  const reasons: string[] = [];

  // 1. Critical Category Base Score
  if (options.category && CATEGORY_SCORES[options.category]) {
    const base = CATEGORY_SCORES[options.category];
    score += base;
    reasons.push(`Material disclosure category: ${options.category} (+${base})`);
  } else {
    score += 15;
    reasons.push("Routine regulatory disclosure (+15)");
  }

  // 2. Analyst Target Company Match (Heaviest Weighting)
  if (options.isCoveredCompany) {
    score += 25;
    reasons.push("Target company in active coverage model (+25)");
  } else {
    // Non-covered companies get penalized so they don't drown out the analyst's primary model
    score = Math.round(score * 0.5);
    reasons.push("Non-modeled company (0.5x penalty)");
  }

  // 3. Official Filing Attachment Verified
  if (options.hasAttachmentPdf) {
    score += 10;
    reasons.push("Verified exchange filing PDF attached (+10)");
  }

  // 4. Source Tier Verification
  if (options.sourceTier === "tier_1_exchange") {
    score += 10;
    reasons.push("Primary exchange source (BSE/NSE) (+10)");
  }

  // Cap between 0 and 100
  const finalScore = Math.min(100, Math.max(0, score));

  // Priority Lane threshold: Score >= 65 and belongs to covered company, or any critical score >= 85
  const isPriority = finalScore >= 65 || (options.isCoveredCompany && Boolean(options.category));

  return {
    score: finalScore,
    lane: isPriority ? "priority" : "digest",
    reasons,
  };
}
