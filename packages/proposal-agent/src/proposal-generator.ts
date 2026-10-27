/**
 * Deterministic Driver Proposal Generator for Indian Equities
 * Specification Reference: planv3.specs.md (FR-2, FR-5, AC-4, AC-8, AC-9)
 */

import { ParsedCell } from "@equigen/model-engine";
import {
  QuarterlyResultsEvent,
  ReconciliationReport,
  ExtractedFinancialField,
  FieldVariance,
} from "@equigen/results-pipeline";
import { ConfirmedDriverCell, DriverProposal } from "./types.js";
import { ProposalValidator } from "./validator.js";

export class ProposalGenerator {
  /**
   * Generates evidence-cited proposals for confirmed driver cells based on quarterly results.
   */
  public static generateProposals(params: {
    confirmedDrivers: ConfirmedDriverCell[];
    modelCells: Map<string, ParsedCell>;
    event: QuarterlyResultsEvent;
    reconciliation: ReconciliationReport;
  }): {
    proposals: DriverProposal[];
    validation: ReturnType<typeof ProposalValidator.validateBatch>;
  } {
    const { confirmedDrivers, modelCells, event, reconciliation } = params;
    const proposals: DriverProposal[] = [];

    // Filter strictly to confirmed drivers
    const activeDrivers = confirmedDrivers.filter((d) => d.isConfirmed);

    // Collect structured numeric facts for AC-9 narrative grounding
    const structuredFacts: number[] = [];
    const fieldsList = Object.values(event.fields) as ExtractedFinancialField[];
    for (const field of fieldsList) {
      structuredFacts.push(field.normalizedValueCr);
      structuredFacts.push(field.rawValue);
    }
    const variancesList = Object.values(reconciliation.variances) as FieldVariance[];
    for (const v of variancesList) {
      structuredFacts.push(v.actual);
      structuredFacts.push(v.estimate);
      structuredFacts.push(v.delta);
      structuredFacts.push(Number(v.variancePct.toFixed(2)));
    }

    // 1. Revenue Growth Driver Proposals
    const revVariance = reconciliation.variances.revenue;
    const revDriver = activeDrivers.find((d) => d.category === "revenue_growth");

    if (revDriver && revVariance) {
      const oldGrowth = revDriver.currentValue;
      let newGrowth = oldGrowth;
      let rationale = "";
      let uncertainty: DriverProposal["uncertainty"] = "medium";
      let origin: DriverProposal["origin"] = "reported_actual";

      const citation = revVariance.citation;

      if (revVariance.verdict === "strong_beat" || revVariance.verdict === "beat") {
        // Calibrated upward adjustment (e.g. +2% to growth rate)
        newGrowth = Number((oldGrowth + 0.02).toFixed(4));
        rationale = `Revenue of ${revVariance.actual} Cr beat model estimate (${revVariance.estimate} Cr) by ${revVariance.variancePct.toFixed(2)}%. Propose raising FY growth from ${(oldGrowth * 100).toFixed(0)}% to ${(newGrowth * 100).toFixed(0)}%.`;
        uncertainty = "low";
        origin = "reported_actual";
      } else if (revVariance.verdict === "severe_miss" || revVariance.verdict === "miss") {
        newGrowth = Number((oldGrowth - 0.02).toFixed(4));
        rationale = `Revenue of ${revVariance.actual} Cr missed estimate (${revVariance.estimate} Cr) by ${Math.abs(revVariance.variancePct).toFixed(2)}%. Propose lowering FY growth from ${(oldGrowth * 100).toFixed(0)}% to ${(newGrowth * 100).toFixed(0)}%.`;
        uncertainty = "medium";
        origin = "reported_actual";
      }

      if (newGrowth !== oldGrowth) {
        // Counter-case alternative: conservative status quo or half-adjustment
        const alternativeValue = Number((oldGrowth + (newGrowth - oldGrowth) / 2).toFixed(4));

        proposals.push({
          id: `prop_rev_${revDriver.period}_${Date.now()}`,
          targetAddress: revDriver.fullAddress,
          metricName: revDriver.label,
          driverCategory: "revenue_growth",
          period: revDriver.period,
          oldValue: oldGrowth,
          newValue: newGrowth,
          rationale,
          citations: [citation],
          uncertainty,
          origin,
          alternativeValue,
          status: "proposed",
        });
      }
    }

    // 2. EBITDA Margin Driver Proposals
    const ebitdaVariance = reconciliation.variances.operatingProfit;
    const marginDriver = activeDrivers.find((d) => d.category === "ebitda_margin");

    if (marginDriver && ebitdaVariance) {
      const oldMargin = marginDriver.currentValue;
      let newMargin = oldMargin;
      let rationale = "";
      const citation = ebitdaVariance.citation;

      if (ebitdaVariance.verdict === "strong_beat" || ebitdaVariance.verdict === "beat") {
        newMargin = Number((oldMargin + 0.015).toFixed(4));
        rationale = `Operating profit of ${ebitdaVariance.actual} Cr beat estimate (${ebitdaVariance.estimate} Cr) by ${ebitdaVariance.variancePct.toFixed(2)}%. Raising forward margin from ${(oldMargin * 100).toFixed(1)}% to ${(newMargin * 100).toFixed(1)}%.`;
      } else if (ebitdaVariance.verdict === "severe_miss" || ebitdaVariance.verdict === "miss") {
        newMargin = Number((oldMargin - 0.015).toFixed(4));
        rationale = `Operating profit of ${ebitdaVariance.actual} Cr missed estimate (${ebitdaVariance.estimate} Cr) by ${Math.abs(ebitdaVariance.variancePct).toFixed(2)}%. Lowering forward margin from ${(oldMargin * 100).toFixed(1)}% to ${(newMargin * 100).toFixed(1)}%.`;
      }

      if (newMargin !== oldMargin) {
        const alternativeValue = Number((oldMargin + (newMargin - oldMargin) / 2).toFixed(4));

        proposals.push({
          id: `prop_margin_${marginDriver.period}_${Date.now()}`,
          targetAddress: marginDriver.fullAddress,
          metricName: marginDriver.label,
          driverCategory: "ebitda_margin",
          period: marginDriver.period,
          oldValue: oldMargin,
          newValue: newMargin,
          rationale,
          citations: [citation],
          uncertainty: "medium",
          origin: "reported_actual",
          alternativeValue,
          status: "proposed",
        });
      }
    }

    // Cap proposals at 8 (AC-8)
    const finalProposals = proposals.slice(0, 8);

    // Validate
    const validation = ProposalValidator.validateBatch(
      finalProposals,
      modelCells,
      structuredFacts
    );

    return {
      proposals: finalProposals,
      validation,
    };
  }
}
