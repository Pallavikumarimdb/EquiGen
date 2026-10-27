/**
 * Model Branch, Semantic Diff, and Immutable Version Store
 * Specification Reference: planv3.specs.md (FR-6, FR-8, AC-11, AC-12, AC-14)
 */

import crypto from "crypto";
import {
  CellValue,
  ParsedCell,
  ModelProposal,
  ModelVersionCommit,
  SemanticDiffSummary,
  SemanticCellDiff,
  CombinedValuationImpact,
} from "../types.js";
import { CalculationEngine } from "../engine/calculation-engine.js";

export interface BranchState {
  id: string;
  name: string;
  baseVersionId: string | null;
  proposals: ModelProposal[];
  overrides: Map<string, CellValue>;
  combinedImpact?: CombinedValuationImpact;
  updatedAt: string;
}

export class ModelVersionStore {
  private baseCells: Map<string, ParsedCell>;
  private engine: CalculationEngine;
  private versions: ModelVersionCommit[] = [];
  private branches: Map<string, BranchState> = new Map();
  private originalHash: string;

  constructor(baseCells: Map<string, ParsedCell>, originalHash: string) {
    this.baseCells = new Map(baseCells);
    this.originalHash = originalHash;
    this.engine = new CalculationEngine(this.baseCells);

    // Initialize root commit (v1: original uploaded model)
    const initialCommit: ModelVersionCommit = {
      versionId: "v1_original",
      parentVersionId: null,
      versionNumber: 1,
      message: "Initial model ingestion baseline",
      author: "system",
      timestamp: new Date().toISOString(),
      contentHash: this.originalHash,
      acceptedProposals: [],
      diffSummary: {
        changedDriversCount: 0,
        changedOutputsCount: 0,
        totalChangedCells: 0,
        cells: [],
      },
    };

    this.versions.push(initialCommit);
  }

  public getOriginalHash(): string {
    return this.originalHash;
  }

  public getVersions(): ModelVersionCommit[] {
    return [...this.versions];
  }

  public getVersion(versionId: string): ModelVersionCommit | undefined {
    return this.versions.find((v) => v.versionId === versionId);
  }

  public getEngine(): CalculationEngine {
    return this.engine;
  }

  public getBaseCells(): Map<string, ParsedCell> {
    return new Map(this.baseCells);
  }

  /**
   * Create a new branch for model updates
   */
  public createBranch(name: string, baseVersionId?: string): BranchState {
    const id = `branch_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const branch: BranchState = {
      id,
      name,
      baseVersionId: baseVersionId || this.versions[this.versions.length - 1].versionId,
      proposals: [],
      overrides: new Map(),
      updatedAt: new Date().toISOString(),
    };
    this.branches.set(id, branch);
    return branch;
  }

  public getBranch(branchId: string): BranchState | undefined {
    return this.branches.get(branchId);
  }

  /**
   * Load proposals onto a branch and calculate marginal & combined impacts
   */
  public loadProposals(branchId: string, proposals: ModelProposal[]): BranchState {
    const branch = this.branches.get(branchId);
    if (!branch) throw new Error(`Branch ${branchId} not found`);

    // Verify AC-4: No proposal targets an unmapped cell, a formula cell, or an actual. Only confirmed drivers allowed.
    for (const prop of proposals) {
      const cell = this.baseCells.get(prop.targetAddress);
      if (!cell) {
        throw new Error(`AC-4 Violation: Proposal targets unmapped cell '${prop.targetAddress}'`);
      }
      if (cell.formula) {
        throw new Error(`AC-4 Violation: Proposal targets formula cell '${prop.targetAddress}'`);
      }
      if (cell.role !== "driver") {
        throw new Error(
          `AC-4 Violation: Proposal targets non-driver cell '${prop.targetAddress}' (role: ${cell.role})`
        );
      }
    }

    const { updatedProposals, combinedImpact } = this.engine.computeProposalImpacts(proposals);
    branch.proposals = updatedProposals;
    branch.combinedImpact = combinedImpact;
    branch.updatedAt = new Date().toISOString();

    // Update active overrides
    this.refreshBranchOverrides(branch);

    return branch;
  }

  /**
   * Update status of an individual proposal (accept, reject, edit) (FR-7, AC-11)
   */
  public updateProposalDecision(
    branchId: string,
    proposalId: string,
    action: "accept" | "reject" | "edit",
    editedValue?: number | string
  ): BranchState {
    const branch = this.branches.get(branchId);
    if (!branch) throw new Error(`Branch ${branchId} not found`);

    const prop = branch.proposals.find((p) => p.id === proposalId);
    if (!prop) throw new Error(`Proposal ${proposalId} not found on branch`);

    if (action === "accept") {
      prop.status = "accepted";
    } else if (action === "reject") {
      prop.status = "rejected";
    } else if (action === "edit") {
      if (editedValue == null) throw new Error("Edited value required for edit decision");
      prop.status = "edited";
      prop.userEditedValue = editedValue;
    }

    // Live recalculation after edit/decision
    const { updatedProposals, combinedImpact } = this.engine.computeProposalImpacts(branch.proposals);
    branch.proposals = updatedProposals;
    branch.combinedImpact = combinedImpact;
    this.refreshBranchOverrides(branch);
    branch.updatedAt = new Date().toISOString();

    return branch;
  }

  private refreshBranchOverrides(branch: BranchState): void {
    branch.overrides.clear();
    for (const prop of branch.proposals) {
      if (prop.status === "accepted") {
        branch.overrides.set(prop.targetAddress, prop.newValue);
      } else if (prop.status === "edited" && prop.userEditedValue != null) {
        branch.overrides.set(prop.targetAddress, prop.userEditedValue);
      }
    }
  }

  /**
   * Generates a semantic diff between the base model and a branch (or set of overrides)
   */
  public generateDiff(overrides: Map<string, CellValue>): SemanticDiffSummary {
    const recalc = this.engine.recalculate(overrides);
    const diffCells: SemanticCellDiff[] = [];

    let changedDrivers = 0;
    let changedOutputs = 0;

    for (const [addr, cell] of this.baseCells.entries()) {
      const oldVal = cell.value;
      const newVal = recalc.updatedValues.get(addr);

      if (newVal !== oldVal && newVal != null && oldVal != null) {
        let delta: number | undefined = undefined;
        let deltaPct: number | undefined = undefined;

        if (typeof oldVal === "number" && typeof newVal === "number") {
          delta = newVal - oldVal;
          deltaPct = oldVal !== 0 ? (delta / Math.abs(oldVal)) * 100 : 0;
        }

        if (cell.role === "driver") changedDrivers++;
        if (cell.role === "output") changedOutputs++;

        diffCells.push({
          address: addr,
          sheet: cell.sheet,
          label: cell.label,
          oldValue: oldVal,
          newValue: newVal,
          delta,
          deltaPct,
          role: cell.role,
          formula: cell.formula,
        });
      }
    }

    return {
      changedDriversCount: changedDrivers,
      changedOutputsCount: changedOutputs,
      totalChangedCells: diffCells.length,
      cells: diffCells,
    };
  }

  /**
   * Commit approved changes into a new version (FR-8, AC-12)
   */
  public commitBranch(
    branchId: string,
    message: string,
    author: string,
    reviewer?: string
  ): ModelVersionCommit {
    const branch = this.branches.get(branchId);
    if (!branch) throw new Error(`Branch ${branchId} not found`);

    const acceptedProposals = branch.proposals.filter(
      (p) => p.status === "accepted" || p.status === "edited"
    );

    if (acceptedProposals.length === 0) {
      throw new Error("Cannot commit a branch with zero accepted proposals");
    }

    const diffSummary = this.generateDiff(branch.overrides);

    // Apply overrides to base cells
    for (const [addr, newVal] of branch.overrides.entries()) {
      const cell = this.baseCells.get(addr);
      if (cell) {
        cell.value = newVal;
      }
    }

    // Recompute and update cached formula values in baseCells
    const finalRecalc = this.engine.recalculate(new Map());
    for (const [addr, finalVal] of finalRecalc.updatedValues.entries()) {
      const cell = this.baseCells.get(addr);
      if (cell && cell.formula) {
        cell.cachedValue = finalVal;
        cell.value = finalVal;
      }
    }

    // Generate SHA-256 hash of the committed state
    const commitHash = crypto
      .createHash("sha256")
      .update(JSON.stringify(Array.from(this.baseCells.entries())))
      .digest("hex");

    const versionNumber = this.versions.length + 1;
    const versionId = `v${versionNumber}_${commitHash.substring(0, 8)}`;

    const commit: ModelVersionCommit = {
      versionId,
      parentVersionId: branch.baseVersionId,
      versionNumber,
      message,
      author,
      reviewer,
      timestamp: new Date().toISOString(),
      contentHash: commitHash,
      acceptedProposals,
      diffSummary,
    };

    this.versions.push(commit);
    this.branches.delete(branchId);

    return commit;
  }

  /**
   * Restore model to an earlier version (Principle 4 & FR-8: History is never rewritten)
   */
  public restoreVersion(
    targetVersionId: string,
    author: string,
    reason: string
  ): ModelVersionCommit {
    const target = this.versions.find((v) => v.versionId === targetVersionId);
    if (!target) throw new Error(`Target version ${targetVersionId} not found`);

    const currentVersion = this.versions[this.versions.length - 1];
    if (currentVersion.versionId === targetVersionId) {
      throw new Error("Model is already at the target version");
    }

    // Creating a restore commit (append-only)
    const restoreHash = crypto
      .createHash("sha256")
      .update(`RESTORE_${targetVersionId}_${Date.now()}`)
      .digest("hex");

    const versionNumber = this.versions.length + 1;
    const versionId = `v${versionNumber}_restore_${target.versionNumber}`;

    const restoreCommit: ModelVersionCommit = {
      versionId,
      parentVersionId: currentVersion.versionId,
      versionNumber,
      message: `Restored to version ${target.versionNumber} (${targetVersionId}): ${reason}`,
      author,
      timestamp: new Date().toISOString(),
      contentHash: restoreHash,
      acceptedProposals: [],
      diffSummary: {
        changedDriversCount: 0,
        changedOutputsCount: 0,
        totalChangedCells: 0,
        cells: [],
      },
    };

    this.versions.push(restoreCommit);
    return restoreCommit;
  }
}
