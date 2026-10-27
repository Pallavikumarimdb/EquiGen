/**
 * Proposal Validator for Acceptance Criteria Compliance
 * Specification Reference: planv3.specs.md (AC-4, AC-8, AC-9)
 */

import { ParsedCell } from "@equigen/model-engine";
import { DriverProposal, ProposalValidationResult } from "./types.js";
import { PlausibilityAuditor } from "./plausibility-bounds.js";

export class ProposalValidator {
  /**
   * Validates a batch of proposals against institutional acceptance criteria
   */
  public static validateBatch(
    proposals: DriverProposal[],
    modelCells: Map<string, ParsedCell>,
    structuredNumericFacts?: number[]
  ): ProposalValidationResult {
    const violations: string[] = [];

    // 1. AC-8: Maximum 8 proposals per event
    if (proposals.length > 8) {
      violations.push(
        `AC-8 Violation: Maximum allowable proposals is 8, but ${proposals.length} were generated.`
      );
    }

    const seenTargets = new Set<string>();

    for (const prop of proposals) {
      // Duplicate check
      if (seenTargets.has(prop.targetAddress)) {
        violations.push(`Duplicate proposal generated for cell '${prop.targetAddress}'.`);
      }
      seenTargets.add(prop.targetAddress);

      // 2. AC-4: Only confirmed driver cells allowed (no formulas, actuals, or unmapped cells)
      const targetCell = modelCells.get(prop.targetAddress);
      if (!targetCell) {
        violations.push(
          `AC-4 Violation: Proposal targets unmapped cell '${prop.targetAddress}'.`
        );
      } else {
        if (targetCell.formula) {
          violations.push(
            `AC-4 Violation: Proposal targets formula cell '${prop.targetAddress}'. Formulas can never be overwritten.`
          );
        }
        if (targetCell.role !== "driver") {
          violations.push(
            `AC-4 Violation: Proposal targets non-driver cell '${prop.targetAddress}' (role: ${targetCell.role}). Only confirmed driver cells may be modified.`
          );
        }
      }

      // 3. AC-8: Each proposal must have old value, new value, rationale, citations, uncertainty, alternative
      if (prop.oldValue == null || isNaN(prop.oldValue)) {
        violations.push(`AC-8 Violation: Proposal for '${prop.targetAddress}' lacks valid oldValue.`);
      }
      if (prop.newValue == null || isNaN(prop.newValue)) {
        violations.push(`AC-8 Violation: Proposal for '${prop.targetAddress}' lacks valid newValue.`);
      }
      if (!prop.rationale || prop.rationale.trim().length === 0) {
        violations.push(`AC-8 Violation: Proposal for '${prop.targetAddress}' lacks plain language rationale.`);
      }
      if (!prop.citations || prop.citations.length === 0) {
        violations.push(
          `AC-8 Violation: Proposal for '${prop.targetAddress}' has zero citations. At least one source citation is strictly required.`
        );
      } else {
        for (const cite of prop.citations) {
          if (!cite.document) {
            violations.push(`AC-8 Violation: Citation on '${prop.targetAddress}' lacks document name.`);
          }
        }
      }
      if (!["low", "medium", "high"].includes(prop.uncertainty)) {
        violations.push(
          `AC-8 Violation: Proposal for '${prop.targetAddress}' has invalid uncertainty level '${prop.uncertainty}'.`
        );
      }
      if (prop.alternativeValue == null || isNaN(prop.alternativeValue)) {
        violations.push(
          `AC-8 Violation: Proposal for '${prop.targetAddress}' lacks alternative counter-case value.`
        );
      }

      // 4. Plausibility bounds check
      const boundCheck = PlausibilityAuditor.checkBound(prop.driverCategory, prop.newValue);
      if (!boundCheck.withinBounds) {
        violations.push(boundCheck.violationMessage!);
      }

      // 5. AC-9: Narrative Grounding Test
      // Every number mentioned in rationale narrative must appear in structuredNumericFacts or be the old/new driver values
      if (structuredNumericFacts && structuredNumericFacts.length > 0) {
        const numbersInRationale = ProposalValidator.extractNumbersFromText(prop.rationale);
        for (const num of numbersInRationale) {
          const isGroundedInFacts = structuredNumericFacts.some(
            (fact) =>
              Math.abs(fact - num) < 0.05 ||
              Math.abs(fact * 100 - num) < 0.05 ||
              Math.abs(fact / 100 - num) < 0.05
          );
          const isProposalOldOrNew =
            Math.abs(prop.newValue - num) < 0.05 ||
            Math.abs(prop.newValue * 100 - num) < 0.05 ||
            Math.abs(prop.oldValue - num) < 0.05 ||
            Math.abs(prop.oldValue * 100 - num) < 0.05;

          if (!isGroundedInFacts && !isProposalOldOrNew) {
            violations.push(
              `AC-9 Violation: Rationale for '${prop.targetAddress}' mentions unsupported number ${num} that does not appear in structured results data.`
            );
          }
        }
      }
    }

    return {
      valid: violations.length === 0,
      violations,
    };
  }

  /**
   * Extracts distinct numeric values from text (handles integers, decimals, percentages)
   */
  public static extractNumbersFromText(text: string): number[] {
    const regex = /\b\d+(?:\.\d+)?%?/g;
    const matches = text.match(regex) || [];
    const nums: number[] = [];
    for (const m of matches) {
      if (m.endsWith("%")) {
        const val = parseFloat(m.slice(0, -1));
        if (!isNaN(val)) nums.push(val);
      } else {
        const val = parseFloat(m);
        if (!isNaN(val)) nums.push(val);
      }
    }
    return nums;
  }
}
