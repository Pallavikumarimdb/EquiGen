/**
 * SEBI (Research Analysts) Regulations, 2014 Verification Gate — planv1.md (Week 7/10)
 *
 * Implements rule verification for equity research notes and MCP tools:
 * - Reg 19(1): Personal view certification by analyst
 * - Reg 19(2): Conflict of interest and securities ownership disclosure
 * - Reg 20: Registration number format check (e.g. INH...)
 * - Valuation Rationale: Price target method presence
 */

export interface SebiAuditInput {
  reportMarkdown: string;
  authorName?: string;
  sebiRegNo?: string;
  targetPrice?: number;
  currentPrice?: number;
}

export interface SebiAuditCheckItem {
  id: string;
  rule: string;
  passed: boolean;
  message: string;
}

export interface SebiAuditResult {
  passed: boolean;
  score: number; // 0 - 100
  checks: SebiAuditCheckItem[];
  missingDisclosures: string[];
}

export function verifySebiCompliance(input: SebiAuditInput): SebiAuditResult {
  const text = (input.reportMarkdown || "").toLowerCase();
  const checks: SebiAuditCheckItem[] = [];
  const missingDisclosures: string[] = [];

  // Check 1: Personal Certification (Reg 19(1))
  const hasCert =
    text.includes("certif") ||
    text.includes("personal views") ||
    text.includes("accurately reflect");
  checks.push({
    id: "reg_19_1_cert",
    rule: "SEBI Reg 19(1) - Analyst Views Certification",
    passed: hasCert,
    message: hasCert
      ? "Analyst certification statement present."
      : "Missing mandatory personal view certification under Reg 19(1).",
  });
  if (!hasCert) missingDisclosures.push("Personal Views Certification (Reg 19(1))");

  // Check 2: Conflict & Ownership Disclosure (Reg 19(2))
  const hasConflict =
    text.includes("conflict") ||
    text.includes("financial interest") ||
    text.includes("beneficial ownership");
  checks.push({
    id: "reg_19_2_conflict",
    rule: "SEBI Reg 19(2) - Conflict & Ownership Disclosure",
    passed: hasConflict,
    message: hasConflict
      ? "Conflict and ownership disclosures verified."
      : "Missing mandatory disclosure regarding financial interest or ownership.",
  });
  if (!hasConflict) missingDisclosures.push("Financial Interest Disclosure (Reg 19(2))");

  // Check 3: Registration Number Validation (Reg 20)
  // SEBI RA registration numbers are exactly INH + 9 digits (e.g. INH000012345).
  // The regex here intentionally matches the same format enforced in /api/auth/signup
  // and /api/approve to prevent a number that passes this check from failing sign-off.
  const regCandidate = input.sebiRegNo || (text.match(/inh[0-9]{9}/i) ? text.match(/inh[0-9]{9}/i)![0] : "");
  const hasValidReg = /^INH[0-9]{9}$/i.test(regCandidate.trim());
  checks.push({
    id: "reg_20_sebi_no",
    rule: "SEBI Reg 20 - Valid Registration Identifier",
    passed: hasValidReg,
    message: hasValidReg
      ? `Valid SEBI Registration (${regCandidate.toUpperCase()}) recorded.`
      : "Missing or invalid SEBI Research Analyst registration number (must match INH...).",
  });
  if (!hasValidReg) missingDisclosures.push("Valid SEBI RA Registration Number");

  // Check 4: Price Target & Valuation Rationale
  const hasPt =
    typeof input.targetPrice === "number" ||
    text.includes("target price") ||
    text.includes("price target") ||
    text.includes("dcf") ||
    text.includes("p/e") ||
    text.includes("p/bv");
  checks.push({
    id: "valuation_rationale",
    rule: "Fair Basis & Valuation Rationale",
    passed: hasPt,
    message: hasPt
      ? "Target price and valuation methodology identified."
      : "Missing explicit price target or valuation rationale.",
  });
  if (!hasPt) missingDisclosures.push("Valuation Methodology Rationale");

  // Check 5: AI-Use Disclosure & Non-Deflection Attestation (Reg 24(7))
  const hasAiDisclosure =
    text.includes("regulation 24(7)") ||
    text.includes("24(7)") ||
    text.includes("ai disclosure") ||
    text.includes("artificial intelligence") ||
    text.includes("copilot") ||
    text.includes("analyst-in-the-loop");
  checks.push({
    id: "reg_24_7_ai_disclosure",
    rule: "SEBI Reg 24(7) - AI-Use Disclosure & Human Accountability",
    passed: hasAiDisclosure,
    message: hasAiDisclosure
      ? "Institutional AI-use disclosure and human supervisory attestation present under Regulation 24(7)."
      : "Missing mandatory SEBI Regulation 24(7) institutional AI-use disclosure annexure.",
  });
  if (!hasAiDisclosure) missingDisclosures.push("Mandatory AI Disclosure Annexure (Reg 24(7))");

  // Statutory scoring weights: Core SEBI RA 2014 requirements account for 92%,
  // and Regulation 24(7) AI governance annexure accounts for 8% (total 100%).
  const weights: Record<string, number> = {
    reg_19_1_cert: 23,
    reg_19_2_conflict: 23,
    reg_20_sebi_no: 23,
    valuation_rationale: 23,
    reg_24_7_ai_disclosure: 8,
  };

  const score = checks.reduce((sum, c) => (c.passed ? sum + (weights[c.id] || 0) : sum), 0);

  return {
    passed: score >= 60 && hasCert && hasConflict && hasValidReg,
    score,
    checks,
    missingDisclosures,
  };
}

/**
 * Asserts whether a research report is publication-ready under SEBI RA 2014 rules.
 * Reports without certified reviewer credentials or missing mandatory disclosures cannot publish.
 */
export function assertSebiPublicationReady(params: {
  status: string;
  sebiRegNo?: string | null;
  reviewerName?: string | null;
  reportMarkdown?: string;
  isAuditChainVerified?: boolean;
}): { canPublish: boolean; blockerReasons: string[] } {
  const blockerReasons: string[] = [];

  const regNo = (params.sebiRegNo || "").trim();
  if (!/^INH[0-9]{9}$/i.test(regNo)) {
    blockerReasons.push("Reviewer must possess a valid SEBI Research Analyst registration number (format: INH followed by 9 digits).");
  }

  const reviewer = (params.reviewerName || "").trim();
  if (!reviewer || reviewer.length < 3) {
    blockerReasons.push("Supervisory certified reviewer digital signature is required before distribution.");
  }

  if (params.reportMarkdown) {
    const audit = verifySebiCompliance({
      reportMarkdown: params.reportMarkdown,
      sebiRegNo: regNo,
      authorName: reviewer,
    });
    if (!audit.passed) {
      blockerReasons.push(...audit.missingDisclosures.map((d) => `Missing statutory compliance requirement: ${d}`));
    }
  }

  if (params.isAuditChainVerified === false) {
    blockerReasons.push("Changelog cryptographic SHA-256 hash chain verification failed. Audit ledger may be corrupted or tampered.");
  }

  return {
    canPublish: blockerReasons.length === 0,
    blockerReasons,
  };
}
