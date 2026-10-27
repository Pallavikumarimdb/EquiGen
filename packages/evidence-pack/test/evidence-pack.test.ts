import { describe, it, expect } from "vitest";
import {
  AuditTrailService,
  TenantGuard,
  TenantAccessViolationError,
  RolePermissionViolationError,
  EvidencePackGenerator,
} from "../src/index.js";

describe("EquiGen V3: @equigen/evidence-pack Core Test Suite", () => {
  it("AC-16: Maintains immutable cryptographic hash chain and detects any record tampering", () => {
    const auditService = new AuditTrailService();

    // Log sequential actions
    auditService.logAction({
      tenantId: "org_alpha",
      modelId: "model_reliance",
      action: "model_ingested",
      actor: { id: "user_1", name: "Rohan Analyst", role: "analyst" },
      payload: { originalHash: "hash_abc_123" },
    });

    auditService.logAction({
      tenantId: "org_alpha",
      modelId: "model_reliance",
      action: "proposal_accepted",
      actor: { id: "user_1", name: "Rohan Analyst", role: "analyst" },
      payload: { targetCell: "Model!E2", newValue: 0.18 },
    });

    auditService.logAction({
      tenantId: "org_alpha",
      modelId: "model_reliance",
      versionId: "v2_committed",
      action: "branch_committed",
      actor: { id: "user_2", name: "Vikram Reviewer", role: "reviewer" },
      payload: { versionNumber: 2, commitHash: "hash_v2_456" },
    });

    // 1. Verify clean chain integrity
    const initialCheck = auditService.verifyIntegrity();
    expect(initialCheck.valid).toBe(true);

    // 2. Tamper with a record directly (simulating database manipulation)
    const records = auditService.getAllRecords();
    records[1].payload = { targetCell: "Model!E2", newValue: 0.99 }; // Tampered!

    // Reconstruct service with tampered records
    const tamperedService = new AuditTrailService(records);
    const tamperedCheck = tamperedService.verifyIntegrity();

    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.compromisedIndex).toBe(1);
    expect(tamperedCheck.error).toContain("Tampered record content");
  });

  it("AC-15: Enforces strict tenant isolation and prevents cross-tenant data leakage", () => {
    const auditService = new AuditTrailService();

    // Tenant Alpha logs an action
    auditService.logAction({
      tenantId: "tenant_alpha",
      modelId: "model_alpha_1",
      action: "model_ingested",
      actor: { id: "u_alpha", name: "Analyst Alpha", role: "analyst" },
      payload: { confidential: "Alpha Research Strategy" },
    });

    // Tenant Beta logs an action
    auditService.logAction({
      tenantId: "tenant_beta",
      modelId: "model_beta_1",
      action: "model_ingested",
      actor: { id: "u_beta", name: "Analyst Beta", role: "analyst" },
      payload: { confidential: "Beta Research Strategy" },
    });

    // Tenant Alpha queries records
    const alphaRecords = auditService.getRecordsByTenant("tenant_alpha");
    expect(alphaRecords).toHaveLength(1);
    expect(alphaRecords[0].payload.confidential).toBe("Alpha Research Strategy");

    // Ensure Beta records are completely inaccessible to Alpha
    expect(alphaRecords.some((r) => r.tenantId === "tenant_beta")).toBe(false);

    // Guard test: Tenant Beta attempting to access Tenant Alpha resource
    expect(() =>
      TenantGuard.assertTenantAccess("tenant_beta", "tenant_alpha", "Model")
    ).toThrowError(TenantAccessViolationError);
  });

  it("AC-15: Enforces role permissions (reviewer sign-off blocked for analyst)", () => {
    const analystActor = {
      id: "u_analyst",
      name: "Junior Analyst",
      role: "analyst" as const,
    };

    expect(() =>
      TenantGuard.assertRole(analystActor, "reviewer", "Final Review Sign-off")
    ).toThrowError(RolePermissionViolationError);

    const reviewerActor = {
      id: "u_reviewer",
      name: "Senior SEBI RA",
      role: "reviewer" as const,
      sebiRegNo: "INH000012345",
    };

    expect(() =>
      TenantGuard.assertRole(reviewerActor, "reviewer", "Final Review Sign-off")
    ).not.toThrow();
  });

  it("AC-16 & FR-9: Assembles and exports institutional evidence pack with citations and valuation delta", () => {
    const auditService = new AuditTrailService();
    const record = auditService.logAction({
      tenantId: "org_quant",
      modelId: "model_reliance",
      action: "branch_committed",
      actor: { id: "u1", name: "Lead Analyst", role: "analyst" },
      payload: { commit: "v2" },
    });

    const pack = EvidencePackGenerator.generatePack({
      tenantId: "org_quant",
      companyName: "Reliance Industries Limited",
      ticker: "RELIANCE",
      filingEvent: {
        period: "Q2 FY26",
        filingDate: "2025-10-17",
        exchange: "NSE",
        basis: "consolidated",
      },
      modelMetadata: {
        originalHash: "orig_hash_12345678",
        committedVersionId: "v2_98765432",
        committedHash: "commit_hash_87654321",
        versionNumber: 2,
      },
      attestation: {
        author: "Priya Sharma",
        reviewer: "Arjun Verma",
        sebiRegNo: "INH000098765",
        approvedAt: "2025-10-18T10:30:00Z",
        mode: "two_person_review",
      },
      proposals: [
        {
          targetAddress: "Model!E2",
          metric: "Revenue Growth FY25E",
          oldValue: 0.15,
          finalValue: 0.18,
          decision: "accepted",
          rationale: "Volume guidance updated in Q2 concall",
          citations: [
            {
              document: "NSE_Financial_Results_Sep2025.pdf",
              page: 4,
              table: "Consolidated Results",
              row: "Revenue from Operations",
            },
          ],
          uncertainty: "low",
          alternativeValue: 0.165,
        },
      ],
      valuationImpactSummary: {
        oldTargetPrice: 323.03,
        newTargetPrice: 345.50,
        targetPriceDelta: 22.47,
        targetPriceDeltaPct: 6.96,
        outputDeltas: {
          "Revenue FY25E": { oldValue: 1288, newValue: 1321.6, delta: 33.6, deltaPct: 2.61 },
          "Target Price": { oldValue: 323.03, newValue: 345.50, delta: 22.47, deltaPct: 6.96 },
        },
      },
      auditRecords: [record],
    });

    expect(pack.attestation.signatureHash).toBeDefined();
    expect(pack.attestation.signatureHash.length).toBe(64); // SHA-256 hex length

    // Verify Markdown export
    const md = EvidencePackGenerator.formatToMarkdown(pack);
    expect(md).toContain("# EquiGen Institutional Evidence Pack: Reliance Industries Limited (RELIANCE)");
    expect(md).toContain("orig_hash_12345678");
    expect(md).toContain("commit_hash_87654321");
    expect(md).toContain("NSE_Financial_Results_Sep2025.pdf");
    expect(md).toContain("+6.96%");

    // Verify JSON export
    const jsonStr = EvidencePackGenerator.formatToJson(pack);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.ticker).toBe("RELIANCE");
    expect(parsed.proposals[0].targetAddress).toBe("Model!E2");
  });
});
