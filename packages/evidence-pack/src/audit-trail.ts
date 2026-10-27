/**
 * Immutable Cryptographic Audit Trail (AC-16)
 * Implements tamper-evident hash chaining for every model and proposal event.
 */

import crypto from "crypto";
import { AuditRecord, AuditAction, AuditActor } from "./types.js";

export class AuditTrailService {
  private records: AuditRecord[] = [];
  private lastHash = "GENESIS_BLOCK_HASH_000000000000000000000000000000000000000000000000";

  constructor(initialRecords: AuditRecord[] = []) {
    if (initialRecords.length > 0) {
      this.records = [...initialRecords];
      this.lastHash = this.records[this.records.length - 1].recordHash;
    }
  }

  /**
   * Appends an immutable audit record with cryptographic hash chaining
   */
  public logAction(params: {
    tenantId: string;
    modelId: string;
    versionId?: string;
    action: AuditAction;
    actor: AuditActor;
    payload: Record<string, unknown>;
    timestamp?: string;
  }): AuditRecord {
    const timestamp = params.timestamp || new Date().toISOString();
    const id = `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const previousHash = this.lastHash;

    const dataToHash = JSON.stringify({
      id,
      tenantId: params.tenantId,
      modelId: params.modelId,
      versionId: params.versionId,
      action: params.action,
      actor: params.actor,
      timestamp,
      payload: params.payload,
      previousHash,
    });

    const recordHash = crypto.createHash("sha256").update(dataToHash).digest("hex");

    const record: AuditRecord = {
      id,
      tenantId: params.tenantId,
      modelId: params.modelId,
      versionId: params.versionId,
      action: params.action,
      actor: params.actor,
      timestamp,
      payload: params.payload,
      previousHash,
      recordHash,
    };

    this.records.push(record);
    this.lastHash = recordHash;

    return record;
  }

  /**
   * Verifies cryptographic chain integrity (AC-16)
   * Returns true if all hashes match and no blocks have been modified or deleted.
   */
  public verifyIntegrity(): { valid: boolean; compromisedIndex?: number; error?: string } {
    let expectedPrevious = "GENESIS_BLOCK_HASH_000000000000000000000000000000000000000000000000";

    for (let i = 0; i < this.records.length; i++) {
      const record = this.records[i];

      // Verify chain link
      if (record.previousHash !== expectedPrevious) {
        return {
          valid: false,
          compromisedIndex: i,
          error: `Broken chain link at index ${i}: expected previousHash ${expectedPrevious}, found ${record.previousHash}`,
        };
      }

      // Recompute hash
      const dataToHash = JSON.stringify({
        id: record.id,
        tenantId: record.tenantId,
        modelId: record.modelId,
        versionId: record.versionId,
        action: record.action,
        actor: record.actor,
        timestamp: record.timestamp,
        payload: record.payload,
        previousHash: record.previousHash,
      });

      const recalculatedHash = crypto.createHash("sha256").update(dataToHash).digest("hex");
      if (recalculatedHash !== record.recordHash) {
        return {
          valid: false,
          compromisedIndex: i,
          error: `Tampered record content at index ${i}: stored hash ${record.recordHash} mismatches recalculated ${recalculatedHash}`,
        };
      }

      expectedPrevious = record.recordHash;
    }

    return { valid: true };
  }

  /**
   * Scopes audit records strictly by tenant ID (AC-15)
   */
  public getRecordsByTenant(tenantId: string, modelId?: string): AuditRecord[] {
    return this.records.filter(
      (r) => r.tenantId === tenantId && (!modelId || r.modelId === modelId)
    );
  }

  public getAllRecords(): AuditRecord[] {
    return [...this.records];
  }
}
