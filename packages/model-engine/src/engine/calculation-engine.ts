/**
 * Spreadsheet Calculation Engine & Formula Dependency Graph (DAG)
 * Specification Reference: planv3.specs.md (FR-1, FR-6, AC-2, AC-10, AC-14)
 */

import {
  CellValue,
  ParsedCell,
  IntegrityCheckResult,
  CombinedValuationImpact,
  ModelProposal,
} from "../types.js";
import { FormulaParser, evaluateAST, ASTNode } from "./formula-parser.js";

export interface RecalculationResult {
  updatedValues: Map<string, CellValue>;
  recalculatedCount: number;
  durationMs: number;
  outputValues: Record<string, number>;
}

export class CalculationEngine {
  private cells: Map<string, ParsedCell> = new Map();
  private formulaASTs: Map<string, ASTNode> = new Map();
  private parser: FormulaParser = new FormulaParser();
  private topologicalOrder: string[] = [];
  private circularReferences: string[][] = [];

  constructor(cells?: Map<string, ParsedCell>) {
    if (cells) {
      this.loadCells(cells);
    }
  }

  /**
   * Load cells into the engine and build dependency graph
   */
  public loadCells(cells: Map<string, ParsedCell>): void {
    this.cells = new Map(cells);
    this.formulaASTs.clear();
    this.circularReferences = [];

    // Parse all formulas and build dependencies
    for (const [address, cell] of this.cells.entries()) {
      cell.dependencies = [];
      cell.dependents = [];

      if (cell.formula) {
        try {
          const ast = this.parser.parse(cell.formula, cell.sheet);
          this.formulaASTs.set(address, ast);
          const deps = this.parser.extractDependencies(cell.formula, cell.sheet);
          cell.dependencies = deps;
        } catch {
          // If formula parse fails, mark no dependencies
          cell.dependencies = [];
        }
      }
    }

    // Build inverse dependencies (dependents)
    for (const [address, cell] of this.cells.entries()) {
      for (const dep of cell.dependencies) {
        const depCell = this.cells.get(dep);
        if (depCell) {
          if (!depCell.dependents.includes(address)) {
            depCell.dependents.push(address);
          }
        }
      }
    }

    // Build topological evaluation order
    this.buildTopologicalOrder();
  }

  /**
   * Topological Sort with Cycle Detection (Tarjan's or Kahn's algorithm)
   */
  private buildTopologicalOrder(): void {
    const visited = new Set<string>();
    const recStack = new Set<string>();
    const order: string[] = [];
    const cycles: string[][] = [];

    const dfs = (node: string, currentPath: string[]): void => {
      visited.add(node);
      recStack.add(node);
      currentPath.push(node);

      const cell = this.cells.get(node);
      if (cell) {
        for (const dep of cell.dependencies) {
          if (!visited.has(dep)) {
            dfs(dep, [...currentPath]);
          } else if (recStack.has(dep)) {
            const cycleStart = currentPath.indexOf(dep);
            cycles.push([...currentPath.slice(cycleStart), dep]);
          }
        }
      }

      recStack.delete(node);
      order.push(node);
    };

    // Run DFS on all formula cells
    for (const [address, cell] of this.cells.entries()) {
      if (cell.formula && !visited.has(address)) {
        dfs(address, []);
      }
    }

    this.topologicalOrder = order;
    this.circularReferences = cycles;
  }

  public getCircularReferences(): string[][] {
    return this.circularReferences;
  }

  public getTopologicalOrder(): string[] {
    return this.topologicalOrder;
  }

  /**
   * Gets current cell value or fallback
   */
  public getCellValue(address: string, overrides?: Map<string, CellValue>): CellValue {
    if (overrides && overrides.has(address)) {
      return overrides.get(address)!;
    }
    const cell = this.cells.get(address);
    return cell ? cell.value : null;
  }

  /**
   * Deterministically evaluates the entire model or a branch overlay
   */
  public recalculate(overrides: Map<string, CellValue> = new Map()): RecalculationResult {
    const startTime = performance.now();
    const runtimeValues = new Map<string, CellValue>();

    // Seed with all current values and branch overrides
    for (const [addr, cell] of this.cells.entries()) {
      if (overrides.has(addr)) {
        runtimeValues.set(addr, overrides.get(addr)!);
      } else {
        runtimeValues.set(addr, cell.value);
      }
    }

    const resolver = (fullAddress: string): CellValue => {
      return runtimeValues.has(fullAddress) ? runtimeValues.get(fullAddress)! : 0;
    };

    let count = 0;
    // Evaluate in topological order
    for (const address of this.topologicalOrder) {
      const ast = this.formulaASTs.get(address);
      if (ast) {
        try {
          const calculated = evaluateAST(ast, resolver);
          runtimeValues.set(address, calculated);
          count++;
        } catch {
          // Keep prior value on error
        }
      }
    }

    const durationMs = performance.now() - startTime;

    // Collect key outputs (Revenue, EBITDA, PAT, EPS, Target Price/Fair Value)
    const outputValues: Record<string, number> = {};
    for (const [addr, cell] of this.cells.entries()) {
      if (cell.role === "output") {
        const key = cell.label ? `${cell.label} (${cell.period || addr})` : addr;
        const val = runtimeValues.get(addr);
        if (typeof val === "number") {
          outputValues[key] = val;
        }
      }
    }

    return {
      updatedValues: runtimeValues,
      recalculatedCount: count,
      durationMs,
      outputValues,
    };
  }

  /**
   * Runs the integrity check against Excel's cached values (AC-2)
   */
  public runIntegrityCheck(tolerancePct = 0.01): IntegrityCheckResult {
    const baseline = this.recalculate(new Map());
    let tested = 0;
    let matched = 0;
    const mismatches: IntegrityCheckResult["mismatches"] = [];

    for (const [addr, cell] of this.cells.entries()) {
      if (cell.formula && cell.cachedValue != null && typeof cell.cachedValue === "number") {
        tested++;
        const calcVal = baseline.updatedValues.get(addr);
        if (typeof calcVal === "number") {
          const cached = cell.cachedValue;
          const diff = Math.abs(calcVal - cached);
          const pct = cached !== 0 ? (diff / Math.abs(cached)) * 100 : diff > 0.0001 ? 100 : 0;

          if (pct <= tolerancePct) {
            matched++;
          } else {
            mismatches.push({
              address: addr,
              cached,
              calculated: calcVal,
              deltaPct: pct,
            });
          }
        } else {
          mismatches.push({
            address: addr,
            cached: cell.cachedValue,
            calculated: calcVal ?? null,
            deltaPct: 100,
          });
        }
      }
    }

    const passed = tested === 0 || (tested - mismatches.length) / tested >= 0.999;

    return {
      passed,
      testedCells: tested,
      matchedCells: matched,
      mismatchTolerancePct: tolerancePct,
      mismatches,
    };
  }

  /**
   * Computes marginal impacts for each proposal and the combined impact (FR-6, AC-10)
   */
  public computeProposalImpacts(
    proposals: ModelProposal[]
  ): {
    updatedProposals: ModelProposal[];
    combinedImpact: CombinedValuationImpact;
  } {
    // 1. Calculate unperturbed baseline
    const baseline = this.recalculate(new Map());
    const oldOutputs = { ...baseline.outputValues };

    // 2. Calculate isolated marginal impact for each proposal
    const updatedProposals: ModelProposal[] = [];
    const sumOfMarginals: Record<string, number> = {};

    for (const prop of proposals) {
      const singleOverride = new Map<string, CellValue>();
      const valueToApply = prop.status === "edited" && prop.userEditedValue != null
        ? prop.userEditedValue
        : prop.newValue;

      singleOverride.set(prop.targetAddress, valueToApply);
      const marginalRun = this.recalculate(singleOverride);

      const outputDeltas: Record<string, { oldValue: number; newValue: number; delta: number; deltaPct: number }> = {};

      for (const [outKey, oldVal] of Object.entries(oldOutputs)) {
        const newVal = marginalRun.outputValues[outKey] ?? oldVal;
        const delta = newVal - oldVal;
        const deltaPct = oldVal !== 0 ? (delta / Math.abs(oldVal)) * 100 : 0;
        outputDeltas[outKey] = {
          oldValue: oldVal,
          newValue: newVal,
          delta,
          deltaPct,
        };

        sumOfMarginals[outKey] = (sumOfMarginals[outKey] || 0) + delta;
      }

      updatedProposals.push({
        ...prop,
        marginalImpact: { outputDeltas },
      });
    }

    // 3. Calculate combined impact with all accepted/edited proposals
    const combinedOverrides = new Map<string, CellValue>();
    for (const prop of proposals) {
      if (prop.status === "accepted" || prop.status === "edited" || prop.status === "proposed") {
        const val = prop.status === "edited" && prop.userEditedValue != null ? prop.userEditedValue : prop.newValue;
        combinedOverrides.set(prop.targetAddress, val);
      }
    }

    const combinedRun = this.recalculate(combinedOverrides);
    const newOutputs = { ...combinedRun.outputValues };

    const combinedDeltas: Record<string, { oldValue: number; newValue: number; delta: number; deltaPct: number }> = {};
    const interactionDifference: Record<string, number> = {};

    for (const [outKey, oldVal] of Object.entries(oldOutputs)) {
      const newVal = newOutputs[outKey] ?? oldVal;
      const delta = newVal - oldVal;
      const deltaPct = oldVal !== 0 ? (delta / Math.abs(oldVal)) * 100 : 0;
      combinedDeltas[outKey] = {
        oldValue: oldVal,
        newValue: newVal,
        delta,
        deltaPct,
      };

      const sumMarginal = sumOfMarginals[outKey] || 0;
      interactionDifference[outKey] = delta - sumMarginal;
    }

    return {
      updatedProposals,
      combinedImpact: {
        oldOutputs,
        newOutputs,
        combinedDeltas,
        sumOfMarginalDeltas: sumOfMarginals,
        interactionDifference,
      },
    };
  }
}
