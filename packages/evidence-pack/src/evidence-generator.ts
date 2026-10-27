/**
 * Institutional Evidence Pack Generator
 * Specification Reference: planv3.specs.md (FR-9, AC-16)
 */

import crypto from "crypto";
import {
  InstitutionalEvidencePack,
  ProposalEvidenceItem,
  ValuationImpactSummary,
  AuditRecord,
} from "./types.js";

export class EvidencePackGenerator {
  /**
   * Assembles a structured InstitutionalEvidencePack with cryptographic signature
   */
  public static generatePack(params: {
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
      mode: "two_person_review" | "solo_attestation";
    };
    proposals: ProposalEvidenceItem[];
    valuationImpactSummary: ValuationImpactSummary;
    auditRecords: AuditRecord[];
  }): InstitutionalEvidencePack {
    const packId = `pack_${params.ticker}_${params.modelMetadata.committedVersionId}_${Date.now()}`;
    const exportedAt = new Date().toISOString();

    // Cryptographic signature of attestation and commit
    const signaturePayload = `${params.tenantId}:${params.ticker}:${params.modelMetadata.committedHash}:${params.attestation.author}:${params.attestation.reviewer || "SOLO"}:${params.attestation.approvedAt}`;
    const signatureHash = crypto.createHash("sha256").update(signaturePayload).digest("hex");

    return {
      packId,
      tenantId: params.tenantId,
      companyName: params.companyName,
      ticker: params.ticker,
      filingEvent: params.filingEvent,
      modelMetadata: params.modelMetadata,
      attestation: {
        ...params.attestation,
        signatureHash,
      },
      proposals: params.proposals,
      valuationImpactSummary: params.valuationImpactSummary,
      auditTrailExcerpt: params.auditRecords,
      exportedAt,
    };
  }

  /**
   * Formats evidence pack into clean institutional Markdown report
   */
  public static formatToMarkdown(pack: InstitutionalEvidencePack): string {
    const lines: string[] = [];

    lines.push(`# EquiGen Institutional Evidence Pack: ${pack.companyName} (${pack.ticker})`);
    lines.push(`**Version:** ${pack.modelMetadata.versionNumber} (${pack.modelMetadata.committedVersionId}) · **Exported At:** ${pack.exportedAt}`);
    lines.push(`**Reporting Basis:** ${pack.filingEvent.basis.toUpperCase()} · **Event Period:** ${pack.filingEvent.period} (${pack.filingEvent.exchange})`);
    lines.push("");

    lines.push("## 1. Compliance Attestation & Cryptographic Integrity");
    lines.push(`- **Original Model Hash (SHA-256):** \`${pack.modelMetadata.originalHash}\``);
    lines.push(`- **Committed Model Hash (SHA-256):** \`${pack.modelMetadata.committedHash}\``);
    lines.push(`- **Attestation Mode:** ${pack.attestation.mode === "two_person_review" ? "Two-Person Review" : "Solo Analyst Attestation"}`);
    lines.push(`- **Author:** ${pack.attestation.author}`);
    lines.push(`- **Reviewer:** ${pack.attestation.reviewer || "N/A"}${pack.attestation.sebiRegNo ? ` (SEBI Reg: ${pack.attestation.sebiRegNo})` : ""}`);
    lines.push(`- **Attestation Signature Hash:** \`${pack.attestation.signatureHash}\``);
    lines.push("");

    lines.push("## 2. Valuation & Output Impact Summary");
    if (pack.valuationImpactSummary.oldTargetPrice != null && pack.valuationImpactSummary.newTargetPrice != null) {
      const deltaSign = (pack.valuationImpactSummary.targetPriceDelta ?? 0) >= 0 ? "+" : "";
      lines.push(
        `- **Target Price Revision:** ₹${pack.valuationImpactSummary.oldTargetPrice.toFixed(2)} → ₹${pack.valuationImpactSummary.newTargetPrice.toFixed(2)} (${deltaSign}${pack.valuationImpactSummary.targetPriceDeltaPct?.toFixed(2)}%)`
      );
    }
    lines.push("");
    lines.push("| Line Item / Output | Baseline | Revised | Delta | Delta % |");
    lines.push("| :--- | :--- | :--- | :--- | :--- |");
    for (const [key, deltaObj] of Object.entries(pack.valuationImpactSummary.outputDeltas)) {
      const sign = deltaObj.delta >= 0 ? "+" : "";
      lines.push(
        `| ${key} | ${deltaObj.oldValue.toFixed(2)} | ${deltaObj.newValue.toFixed(2)} | ${sign}${deltaObj.delta.toFixed(2)} | ${sign}${deltaObj.deltaPct.toFixed(2)}% |`
      );
    }
    lines.push("");

    lines.push("## 3. Reviewable Driver Proposals & Evidence Provenance");
    lines.push("");
    for (let i = 0; i < pack.proposals.length; i++) {
      const p = pack.proposals[i];
      lines.push(`### 3.${i + 1} Target: \`${p.targetAddress}\` (${p.metric})`);
      lines.push(`- **Decision:** **${p.decision.toUpperCase()}**`);
      lines.push(`- **Value Change:** \`${p.oldValue}\` → \`${p.finalValue}\`${p.alternativeValue ? ` (Alternative Considered: \`${p.alternativeValue}\`)` : ""}`);
      lines.push(`- **Uncertainty Level:** \`${p.uncertainty.toUpperCase()}\``);
      lines.push(`- **Rationale:** ${p.rationale}`);
      lines.push("- **Citations:**");
      for (const c of p.citations) {
        lines.push(`  - Document: *${c.document}* | Page: ${c.page || "-"} | Table: ${c.table || "-"} | Row: ${c.row || "-"}`);
      }
      lines.push("");
    }

    lines.push("## 4. Immutable Audit Trail");
    lines.push("");
    lines.push("| Timestamp | Action | Actor | Record Hash |");
    lines.push("| :--- | :--- | :--- | :--- |");
    for (const a of pack.auditTrailExcerpt) {
      lines.push(`| ${a.timestamp} | \`${a.action}\` | ${a.actor.name} (${a.actor.role}) | \`${a.recordHash.substring(0, 12)}...\` |`);
    }
    lines.push("");

    return lines.join("\n");
  }

  /**
   * Formats evidence pack to JSON string
   */
  public static formatToJson(pack: InstitutionalEvidencePack): string {
    return JSON.stringify(pack, null, 2);
  }
}
