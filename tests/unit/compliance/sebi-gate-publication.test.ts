import { describe, it, expect } from "vitest";
import {
  verifySebiCompliance,
  assertSebiPublicationReady,
} from "@/lib/compliance/sebi-gate";

describe("Priority 6: SEBI Compliance Gate & Mandatory Sign-Off Gating", () => {
  const compliantReportText = `
# EQUIGEN INSTITUTIONAL RESEARCH NOTE: TATA MOTORS LIMITED
**Ticker:** TATAMOTORS | **Date:** 2026-11-16
**Target Price:** ₹1,140 | **Current Market Price:** ₹948 | **Upside:** +20.2%

## Valuation Methodology & Rationale
We arrive at our target price of ₹1,140 using a DCF model based on 11.2% WACC and a 4.0% terminal growth rate.

---
### Statutory Disclosures under SEBI (Research Analysts) Regulations, 2014

1. **Analyst Personal Certification (Reg 19(1)):**
I hereby certify that the views expressed in this research report accurately reflect my personal views about the subject securities and issuer.

2. **Conflict of Interest & Ownership Disclosure (Reg 19(2)):**
Neither the analyst nor any associates hold a financial interest or beneficial ownership of 1% or more in the subject company. No material conflict of interest exists at the time of publication.

3. **SEBI Registration Identifier (Reg 20):**
SEBI Registration No: INH000084321

4. **Institutional AI-Use Disclosure & Non-Deflection Attestation (Reg 24(7)):**
In compliance with SEBI Master Circular mandates and Regulation 24(7), this note utilized EquiGen AI copilot solely for filing table extraction and driver proposal assistance. All financial modeling formulas, valuations, and scenario tables are computed using deterministic code engines. The licensed supervising Research Analyst has independently reviewed, validated, and assumes full legal accountability for the integrity and accuracy of this research.
`;

  it("passes compliance audit when all mandatory SEBI disclosures (Reg 19, 20, 24(7)) are present", () => {
    const result = verifySebiCompliance({
      reportMarkdown: compliantReportText,
      sebiRegNo: "INH000084321",
      authorName: "Vikram Malhotra",
      targetPrice: 1140,
      currentPrice: 948,
    });

    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
    expect(result.missingDisclosures).toHaveLength(0);

    const reg24Check = result.checks.find((c) => c.id === "reg_24_7_ai_disclosure");
    expect(reg24Check?.passed).toBe(true);
  });

  it("flags missing disclosures when Reg 19(1) or Reg 24(7) are omitted", () => {
    const nonCompliantText = `
# INCOMPLETE REPORT
Target Price: ₹500
We like this company because revenues grew.
`;
    const result = verifySebiCompliance({
      reportMarkdown: nonCompliantText,
      sebiRegNo: "INVALID_REG",
    });

    expect(result.passed).toBe(false);
    expect(result.missingDisclosures).toContain("Personal Views Certification (Reg 19(1))");
    expect(result.missingDisclosures).toContain("Financial Interest Disclosure (Reg 19(2))");
    expect(result.missingDisclosures).toContain("Valid SEBI RA Registration Number");
    expect(result.missingDisclosures).toContain("Mandatory AI Disclosure Annexure (Reg 24(7))");
  });

  it("blocks publication if reviewer SEBI reg format is invalid or audit chain is unverified", () => {
    // Case 1: Bad SEBI Reg number format
    const badReg = assertSebiPublicationReady({
      status: "approved",
      reviewerName: "Vikram Malhotra",
      sebiRegNo: "SEBI-12345", // Missing standard INH + 9 digits format
      isAuditChainVerified: true,
    });
    expect(badReg.canPublish).toBe(false);
    expect(badReg.blockerReasons[0]).toContain("INH followed by 9 digits");

    // Case 2: Tampered cryptographic audit chain
    const tamperedChain = assertSebiPublicationReady({
      status: "approved",
      reviewerName: "Vikram Malhotra",
      sebiRegNo: "INH000084321",
      isAuditChainVerified: false, // Audit chain tampered!
    });
    expect(tamperedChain.canPublish).toBe(false);
    expect(tamperedChain.blockerReasons[0]).toContain("hash chain verification failed");

    // Case 3: Fully verified and attested
    const ready = assertSebiPublicationReady({
      status: "approved",
      reviewerName: "Vikram Malhotra, CFA",
      sebiRegNo: "INH000084321",
      reportMarkdown: compliantReportText,
      isAuditChainVerified: true,
    });
    expect(ready.canPublish).toBe(true);
    expect(ready.blockerReasons).toHaveLength(0);
  });
});
