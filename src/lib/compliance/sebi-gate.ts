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

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);

  return {
    passed: score >= 75 && hasCert && hasConflict,
    score,
    checks,
    missingDisclosures,
  };
}
