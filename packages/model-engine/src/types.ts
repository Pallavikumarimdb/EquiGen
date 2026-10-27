/**
 * Core Domain Types for EquiGen V3 Model Engine
 * Specification Reference: planv3.specs.md (FR-1, FR-2, FR-5, FR-6, FR-8, FR-9)
 */

export type CellRole = "actual" | "driver" | "formula" | "output" | "label" | "empty";

export type CellValue = number | string | boolean | null;

export interface CellCoord {
  sheet: string;
  col: string; // e.g. "C"
  row: number; // e.g. 15
  address: string; // e.g. "C15"
  fullAddress: string; // e.g. "Sheet1!C15"
}

export interface ParsedCell {
  sheet: string;
  address: string;
  fullAddress: string;
  row: number;
  col: string;
  value: CellValue;
  cachedValue?: CellValue;
  formula?: string;
  role: CellRole;
  label?: string;
  period?: string; // e.g. "FY24", "Q2FY25", "FY26E"
  unit?: string; // e.g. "Cr", "%", "x", "INR"
  dependencies: string[]; // Cells that this cell's formula reads from
  dependents: string[]; // Cells that read from this cell
}

export interface IntegrityCheckResult {
  passed: boolean;
  testedCells: number;
  matchedCells: number;
  mismatchTolerancePct: number;
  mismatches: Array<{
    address: string;
    cached: CellValue;
    calculated: CellValue;
    deltaPct: number;
  }>;
}

export interface ModelIngestionResult {
  success: boolean;
  contentHash: string; // SHA-256 hash of original file (AC-1)
  fileName: string;
  sheets: string[];
  totalCells: number;
  formulaCells: number;
  driverCells: number;
  actualCells: number;
  outputCells: number;
  unsupportedFeatures: string[];
  integrityCheck: IntegrityCheckResult;
}

export interface SourceCitation {
  document: string;
  page?: number;
  table?: string;
  row?: string;
  url?: string;
}

export interface ModelProposal {
  id: string;
  targetAddress: string; // fullAddress e.g. "Assumptions!C12"
  metricName: string;
  oldValue: number | string;
  newValue: number | string;
  rationale: string;
  citations: SourceCitation[];
  uncertainty: "low" | "medium" | "high";
  alternativeValue?: number | string;
  status: "proposed" | "accepted" | "rejected" | "edited";
  userEditedValue?: number | string;
  marginalImpact?: {
    outputDeltas: Record<string, {
      oldValue: number;
      newValue: number;
      delta: number;
      deltaPct: number;
    }>;
  };
}

export interface CombinedValuationImpact {
  oldOutputs: Record<string, number>;
  newOutputs: Record<string, number>;
  combinedDeltas: Record<string, {
    oldValue: number;
    newValue: number;
    delta: number;
    deltaPct: number;
  }>;
  sumOfMarginalDeltas: Record<string, number>;
  interactionDifference: Record<string, number>; // Non-linear interaction: combined - sum of marginals
}

export interface SemanticCellDiff {
  address: string;
  sheet: string;
  label?: string;
  oldValue: CellValue;
  newValue: CellValue;
  delta?: number;
  deltaPct?: number;
  role: CellRole;
  formula?: string;
}

export interface SemanticDiffSummary {
  changedDriversCount: number;
  changedOutputsCount: number;
  totalChangedCells: number;
  cells: SemanticCellDiff[];
}

export interface ModelVersionCommit {
  versionId: string;
  parentVersionId: string | null;
  versionNumber: number;
  message: string;
  author: string;
  reviewer?: string;
  timestamp: string;
  contentHash: string; // SHA-256 of the committed model state
  acceptedProposals: ModelProposal[];
  diffSummary: SemanticDiffSummary;
}
