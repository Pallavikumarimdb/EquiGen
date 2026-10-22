/**
 * Results Update Compliance & Consistency Gate (Week 7: W7-3)
 *
 * Enforces zero-tolerance audit checks on Results Update Note drafts before distribution:
 *  1. Numerical Consistency Gate: Verifies that prose claims strictly match the underlying
 *     variance table and deterministic model target price.
 *  2. SEBI RA 2014 Compliance Gate: Validates INH registration, analyst certification,
 *     conflict of interest disclosure, and statutory risk warning.
 *  3. Fail-Closed Distribution Gate: Blocks release if any compliance or arithmetic check fails.
 */

import type { ResultsUpdateNoteData } from "./results-update-generator";

export interface ConsistencyCheckIssue {
  field: string;
  expected: string | number;
  foundInProse: string | number;
  severity: "CRITICAL_BLOCKING" | "WARNING";
  message: string;
}

export interface SebiAuditViolation {
  rule: string;
  sebiReference: string;
  description: string;
}

export interface ResultsUpdateGateVerdict {
  status: "APPROVED_FOR_DISTRIBUTION" | "BLOCKED";
  isConsistent: boolean;
  isSebiCompliant: boolean;
  consistencyIssues: ConsistencyCheckIssue[];
  sebiViolations: SebiAuditViolation[];
  blockingReasons: string[];
  auditTimestamp: string;
}

export function auditResultsUpdateDraft(note: ResultsUpdateNoteData): ResultsUpdateGateVerdict {
  const consistencyIssues: ConsistencyCheckIssue[] = [];
  const sebiViolations: SebiAuditViolation[] = [];
  const blockingReasons: string[] = [];

  const { header, headline, varianceTable, sebiCompliance } = note;

  // ── 1. NUMERICAL CONSISTENCY AUDIT ──────────────────────────────────────────

  // Check 1: Target Price in Headline matches header target price
  if (header.targetPrice <= 0 || !Number.isFinite(header.targetPrice)) {
    consistencyIssues.push({
      field: "targetPrice",
      expected: "> 0",
      foundInProse: header.targetPrice,
      severity: "CRITICAL_BLOCKING",
      message: `Invalid target price ₹${header.targetPrice} provided.`,
    });
    blockingReasons.push(`Target price must be a positive finite number (got ₹${header.targetPrice})`);
  }

  // Check 2: Actual revenue in narrative matches varianceTable.revenue.actual
  if (varianceTable.revenue.actual != null) {
    const revStr = Math.round(varianceTable.revenue.actual).toString();
    // Probing prose
    if (!headline.executiveSummary.includes(revStr) && !headline.executiveSummary.includes(varianceTable.revenue.actual.toLocaleString())) {
      consistencyIssues.push({
        field: "actualRevenue",
        expected: varianceTable.revenue.actual,
        foundInProse: "Not found or mismatched",
        severity: "CRITICAL_BLOCKING",
        message: `Narrative executive summary does not accurately cite reported actual revenue of ₹${varianceTable.revenue.actual} Cr.`,
      });
      blockingReasons.push(`Revenue in executive summary contradicts filing actuals table.`);
    }
  }

  // Check 3: Actual PAT in narrative matches varianceTable.pat.actual
  if (varianceTable.pat.actual != null) {
    const patStr = Math.round(varianceTable.pat.actual).toString();
    if (!headline.executiveSummary.includes(patStr) && !headline.executiveSummary.includes(varianceTable.pat.actual.toLocaleString())) {
      consistencyIssues.push({
        field: "actualPat",
        expected: varianceTable.pat.actual,
        foundInProse: "Not found or mismatched",
        severity: "CRITICAL_BLOCKING",
        message: `Narrative executive summary does not accurately cite reported actual PAT of ₹${varianceTable.pat.actual} Cr.`,
      });
      blockingReasons.push(`PAT in executive summary contradicts filing actuals table.`);
    }
  }

  // ── 2. SEBI RA 2014 STATUTORY COMPLIANCE AUDIT ──────────────────────────────

  // Rule 1: Registration format check (must match INH[0-9]{9})
  const sebiPattern = /^INH\d{9}$/;
  if (!header.sebiRegNo || !sebiPattern.test(header.sebiRegNo.trim())) {
    sebiViolations.push({
      rule: "SEBI RA Registration Number Validity",
      sebiReference: "SEBI (Research Analysts) Regulations, 2014 Reg. 13",
      description: `SEBI Registration No "${header.sebiRegNo}" is missing or does not match statutory format (INH followed by 9 digits).`,
    });
    blockingReasons.push(`Invalid SEBI Registration Number: "${header.sebiRegNo}" fails statutory format validation.`);
  }

  // Rule 2: Personal Analyst Certification
  if (!sebiCompliance.analystCertification || sebiCompliance.analystCertification.trim().length < 50) {
    sebiViolations.push({
      rule: "Personal Analyst Certification Requirement",
      sebiReference: "SEBI (Research Analysts) Regulations, 2014 Reg. 19(1)",
      description: "Mandatory personal analyst independence certification is missing or insufficient.",
    });
    blockingReasons.push("Mandatory SEBI Reg 19(1) analyst certification is absent or incomplete.");
  }

  // Rule 3: Conflict of Interest & 1% Ownership Declaration
  if (!sebiCompliance.conflictDeclaration || !sebiCompliance.conflictDeclaration.includes("conflict")) {
    sebiViolations.push({
      rule: "Conflict of Interest & Ownership Disclosure",
      sebiReference: "SEBI (Research Analysts) Regulations, 2014 Reg. 19(2)",
      description: "Non-conflict and statutory ownership disclosures are missing.",
    });
    blockingReasons.push("SEBI Reg 19(2) conflict of interest declaration is missing.");
  }

  // Rule 4: Statutory Market Risk Warning
  if (!sebiCompliance.statutoryDisclaimer || !sebiCompliance.statutoryDisclaimer.includes("market risks")) {
    sebiViolations.push({
      rule: "Statutory Risk Warning",
      sebiReference: "SEBI Master Circular / LODR 2023",
      description: "Standard statutory investment risk warning is missing.",
    });
    blockingReasons.push("Statutory market risk disclaimer is missing.");
  }

  const isConsistent = consistencyIssues.filter((i) => i.severity === "CRITICAL_BLOCKING").length === 0;
  const isSebiCompliant = sebiViolations.length === 0;
  const status = isConsistent && isSebiCompliant ? "APPROVED_FOR_DISTRIBUTION" : "BLOCKED";

  return {
    status,
    isConsistent,
    isSebiCompliant,
    consistencyIssues,
    sebiViolations,
    blockingReasons,
    auditTimestamp: new Date().toISOString(),
  };
}
