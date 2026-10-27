/**
 * Core Domain Types for EquiGen V3 Evidence Pack & Compliance Audit
 * Specification Reference: planv3.specs.md (FR-9, FR-10, AC-15, AC-16)
 */

import { SourceCitation } from "@equigen/model-engine";

export type AuditAction =
  | "model_ingested"
  | "driver_map_confirmed"
  | "filing_extracted"
  | "proposal_generated"
  | "proposal_accepted"
  | "proposal_rejected"
  | "proposal_edited"
  | "branch_committed"
  | "version_restored"
  | "evidence_pack_exported";

export type UserRole = "analyst" | "reviewer" | "admin" | "system";

export interface AuditActor {
  id: string;
  name: string;
  role: UserRole;
  sebiRegNo?: string;
  ip?: string;
}

export interface AuditRecord {
  id: string;
  tenantId: string;
  modelId: string;
  versionId?: string;
  action: AuditAction;
  actor: AuditActor;
  timestamp: string;
  payload: Record<string, unknown>;
  previousHash: string;
  recordHash: string; // SHA-256(actor + action + timestamp + payload + previousHash)
}

export interface ProposalEvidenceItem {
  targetAddress: string;
  metric: string;
  oldValue: number | string;
  finalValue: number | string;
  decision: "accepted" | "rejected" | "edited";
  rationale: string;
  citations: SourceCitation[];
  uncertainty: string;
  alternativeValue?: number | string;
  marginalDeltas?: Record<string, number>;
}

export interface ValuationImpactSummary {
  oldTargetPrice?: number;
  newTargetPrice?: number;
  targetPriceDelta?: number;
  targetPriceDeltaPct?: number;
  outputDeltas: Record<string, {
    oldValue: number;
    newValue: number;
    delta: number;
    deltaPct: number;
  }>;
}

export interface InstitutionalEvidencePack {
  packId: string;
  tenantId: string;
  companyName: string;
  ticker: string;
  filingEvent: {
    period: string;
    filingDate: string;
    exchange: string;
    basis: string;
  };
  modelMetadata: {
    originalHash: string;
    committedVersionId: string;
    committedHash: string;
    versionNumber: number;
  };
  attestation: {
    author: string;
    reviewer?: string;
    sebiRegNo?: string;
    approvedAt: string;
    signatureHash: string;
    mode: "two_person_review" | "solo_attestation";
  };
  proposals: ProposalEvidenceItem[];
  valuationImpactSummary: ValuationImpactSummary;
  auditTrailExcerpt: AuditRecord[];
  exportedAt: string;
}
