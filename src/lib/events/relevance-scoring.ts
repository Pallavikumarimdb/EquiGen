/**
 * Stage 1 Deterministic Event Relevance Scoring & Lane Routing (Week 9: W9-1)
 *
 * Implements deterministic relevance scoring (Rule W9-1: zero LLM) to separate
 * market announcements into:
 *  - Priority Lane (Score >= 70): Immediate pop-ups, SSE push, Critical Alert banner.
 *  - Digest Lane (Score < 70): Grouped digest, quiet timeline feed.
 */

import type { CriticalCategory } from "./types";

export type EventLane = "priority" | "digest";

export interface EventRelevanceInput {
  category?: CriticalCategory;
  headline: string;
  isCoveredPilotCompany?: boolean;
  hasAttachmentPdf?: boolean;
  sourceTier?: "tier_1_exchange" | "tier_2_regulatory" | "tier_3_media";
}

export interface EventRelevanceScore {
  score: number;             // 0 to 100
  lane: EventLane;           // "priority" | "digest"
  isPriority: boolean;
  factors: string[];
  explanation: string;
}

const CATEGORY_BASE_SCORES: Record<CriticalCategory, number> = {
  fraud_default: 95,
  auditor_resignation: 90,
  results_guidance: 85,
  rating_downgrade: 80,
  regulatory_action: 78,
  ma_delisting: 75,
  leadership_change: 65,
  promoter_stake: 60,
  fund_raise: 55,
};

const HIGH_URGENCY_KEYWORDS = [
  "resignation",
  "default",
  "fraud",
  "qualified opinion",
  "adverse opinion",
  "disclaimer of opinion",
  "sebi order",
  "investigation",
  "penalty",
  "insolvency",
  "nclt",
  "forensic audit",
  "search and seizure",
  "income tax raid",
  "enforcement directorate",
];

const ROUTINE_NOISE_KEYWORDS = [
  "newspaper publication",
  "loss of share certificate",
  "duplicate share certificate",
  "investor meet audio",
  "audio recording",
  "transcript of earnings call",
  "press release copy",
  "analyst meet schedule",
  "intimation of closure of trading window",
  "closure of trading window",
  "postal ballot notice",
];

/**
 * Deterministically computes an announcement's relevance score and assigns its lane.
 */
export function scoreEventRelevance(input: EventRelevanceInput): EventRelevanceScore {
  const { category, headline, isCoveredPilotCompany = false, hasAttachmentPdf = true, sourceTier = "tier_1_exchange" } = input;
  const factors: string[] = [];

  // 1. Base category weight
  let score = (category && CATEGORY_BASE_SCORES[category]) ?? 35;
  factors.push(`Base category "${category || "general"}": +${score}`);

  const lowerHeadline = headline.toLowerCase();

  // 2. High urgency keywords boost
  const matchedUrgent = HIGH_URGENCY_KEYWORDS.filter((kw) => lowerHeadline.includes(kw));
  if (matchedUrgent.length > 0) {
    score += 10;
    factors.push(`Urgent keywords detected (${matchedUrgent.join(", ")}): +10`);
  }

  // 3. Routine noise dampening
  const matchedNoise = ROUTINE_NOISE_KEYWORDS.filter((kw) => lowerHeadline.includes(kw));
  if (matchedNoise.length > 0) {
    score -= 30;
    factors.push(`Routine procedural disclosure (${matchedNoise.join(", ")}): -30`);
  }

  // 4. Pilot coverage boost
  if (isCoveredPilotCompany) {
    score += 10;
    factors.push("Active covered pilot company: +10");
  }

  // 5. Official filing attachment
  if (hasAttachmentPdf) {
    score += 5;
    factors.push("Official Exchange Attachment PDF verified: +5");
  }

  // 6. Source Tier weighting
  if (sourceTier === "tier_1_exchange") {
    score += 5;
    factors.push("Tier-1 Official Stock Exchange Source: +5");
  } else if (sourceTier === "tier_3_media") {
    score -= 15;
    factors.push("Tier-3 Unverified Media Source: -15");
  }

  // Clamp score between 0 and 100
  const finalScore = Math.max(0, Math.min(100, score));
  const lane: EventLane = finalScore >= 70 ? "priority" : "digest";
  const isPriority = lane === "priority";

  const explanation = isPriority
    ? `Assigned to Priority Lane (Score ${finalScore}/100): High fundamental materiality requiring immediate analyst attention.`
    : `Assigned to Digest Lane (Score ${finalScore}/100): Routine or procedural filing routed to scheduled digest.`;

  return {
    score: finalScore,
    lane,
    isPriority,
    factors,
    explanation,
  };
}
