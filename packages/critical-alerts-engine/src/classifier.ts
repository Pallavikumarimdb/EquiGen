import { CriticalCategory, AlertSeverity } from "./types.js";

export interface ClassificationResult {
  isCritical: boolean;
  category?: CriticalCategory;
  severity: AlertSeverity;
  ruleName?: string;
  reason?: string;
}

/**
 * Deterministic Classification Engine for Indian Equities.
 * Uses exact regex matching over headline, category, and announcement descriptions.
 * Guarantees zero hallucination and microsecond evaluation speed.
 */
export function classifyAnnouncement(
  headline: string,
  category: string = "",
  description: string = ""
): ClassificationResult {
  const text = `${headline} ${category} ${description}`.toLowerCase();

  // 1. Auditor Resignation (Top Institutional Red Flag)
  if (
    /auditor(\s+resignation|['’]?s\s+resignation|\s+resigns|\s+has\s+resigned)/i.test(text) ||
    /resignation\s+of\s+(statutory\s+)?auditor/i.test(text) ||
    /cessation\s+of\s+(statutory\s+)?auditor/i.test(text) ||
    /adverse\s+opinion.*auditor|disclaimer\s+of\s+opinion/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "auditor_resignation",
      severity: "CRITICAL",
      ruleName: "AUDITOR_RESIGNATION",
      reason: "Statutory auditor resignation or adverse audit opinion detected.",
    };
  }

  // 2. Key Leadership Changes: CEO, CFO, MD, KMP
  if (
    /(resignation|cessation|demise)\s+of\s+(chief\s+executive\s+officer|ceo|managing\s+director|md|chief\s+financial\s+officer|cfo|whole[\s-]time\s+director)/i.test(text) ||
    /(ceo|cfo|managing\s+director|md)\s+(resigns|steps\s+down|resignation)/i.test(text) ||
    /change\s+in\s+(directorate|kmp|key\s+managerial\s+personnel)/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "leadership_change",
      severity: "CRITICAL",
      ruleName: "LEADERSHIP_EXIT",
      reason: "Key executive exit (CEO / CFO / MD / KMP) reported.",
    };
  }

  if (
    /(appointment)\s+of\s+(chief\s+executive\s+officer|ceo|managing\s+director|md|chief\s+financial\s+officer|cfo)/i.test(text) ||
    /(ceo|cfo|managing\s+director|md)\s+(appointed)/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "leadership_change",
      severity: "HIGH",
      ruleName: "LEADERSHIP_APPOINTMENT",
      reason: "New senior executive leadership appointment announced.",
    };
  }

  // 3. Fraud, Loan Defaults, Insolvency, Forensic Audits
  if (
    /(forensic\s+audit|loan\s+default|default\s+in\s+payment|nclt|insolvency|cirp|ibc\s+proceedings|admitted\s+under\s+insolvency)/i.test(text) ||
    /fraud|investigation\s+by\s+(sfo|cbi|ed)/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "fraud_default",
      severity: "CRITICAL",
      ruleName: "FRAUD_OR_DEFAULT",
      reason: "Forensic audit, loan default, or NCLT insolvency proceedings detected.",
    };
  }

  // 4. Regulatory Actions (SEBI / RBI / IRDAI / Stock Exchange)
  if (
    /(sebi|rbi|irdai|national\s+green\s+tribunal)\s+(order|penalty|adjudication|show[\s-]cause|prohibits|embargo|direction)/i.test(text) ||
    /action\s+initiated\s+by\s+(regulatory|statutory)\s+authority/i.test(text) ||
    /interim\s+order\s+by\s+sebi/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "regulatory_action",
      severity: "CRITICAL",
      ruleName: "REGULATORY_ENFORCEMENT",
      reason: "SEBI / RBI regulatory enforcement order, penalty, or show-cause notice.",
    };
  }

  // 5. Credit Rating Downgrades
  if (
    /rating\s+(downgrade|downgraded|revised\s+downward|negative\s+watch|watch\s+with\s+negative)/i.test(text) ||
    /downgrade\s+in\s+credit\s+rating/i.test(text) ||
    /credit\s+rating.*(downgrade|revised\s+to\s+negative)/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "rating_downgrade",
      severity: "HIGH",
      ruleName: "RATING_DOWNGRADE",
      reason: "Credit rating downgrade or negative rating watch from rating agency.",
    };
  }

  // 6. Mergers, Acquisitions, Delisting, Open Offers
  if (
    /(merger|demerger|scheme\s+of\s+arrangement|acquisition|open\s+offer|delisting\s+of\s+equity|amalgamation|takeover)/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "ma_delisting",
      severity: "HIGH",
      ruleName: "MA_DELISTING",
      reason: "M&A, demerger, open offer, or delisting scheme announced.",
    };
  }

  // 7. Promoter Pledges & Block Stakes
  if (
    /(promoter\s+pledge|invocation\s+of\s+pledge|release\s+of\s+pledged|revocation\s+of\s+pledge)/i.test(text) ||
    /(promoter\s+group\s+(sold|disposed|acquisition)\s+of\s+shares)/i.test(text) ||
    /disclosure\s+under\s+regulation\s+31.*sast/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "promoter_stake",
      severity: "HIGH",
      ruleName: "PROMOTER_STAKE_CHANGE",
      reason: "Promoter pledge invocation, revocation, or major stake disposition.",
    };
  }

  // 8. Capital Raises
  if (
    /(qualified\s+institutions\s+placement|qip|rights\s+issue|preferential\s+(allotment|issue)|issuance\s+of\s+warrants)/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "fund_raise",
      severity: "MEDIUM",
      ruleName: "CAPITAL_RAISE",
      reason: "Capital raise via QIP, rights issue, or preferential allotment.",
    };
  }

  // 9. Financial Results & Earnings Guidance
  if (
    /(financial\s+results|unaudited\s+financial|audited\s+financial|quarterly\s+results|guidance\s+revision|earnings\s+call\s+transcript)/i.test(text) ||
    /outcome\s+of\s+board\s+meeting.*(results|dividend)/i.test(text)
  ) {
    return {
      isCritical: true,
      category: "results_guidance",
      severity: "MEDIUM",
      ruleName: "FINANCIAL_RESULTS",
      reason: "Quarterly earnings results or forward guidance shift.",
    };
  }

  // Routine Announcement (Trading window closure, compliance certificates, etc.)
  return {
    isCritical: false,
    severity: "ROUTINE",
  };
}
