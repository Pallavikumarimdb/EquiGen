/**
 * Deterministic Reconciliation Engine for Indian Equity Models
 * Specification Reference: planv3.specs.md (FR-4, AC-5, AC-7)
 */

import {
  QuarterlyResultsEvent,
  ModelEstimateInput,
  ReconciliationReport,
  FieldVariance,
  VarianceVerdict,
} from "./types.js";
import { BasisGuard } from "./basis-guard.js";

export class ReconciliationEngine {
  /**
   * Reconciles reported quarterly actuals against the analyst model's estimates.
   * Computes exact mathematical variances and attaches full citation provenance.
   */
  public static reconcile(
    event: QuarterlyResultsEvent,
    estimates: ModelEstimateInput[],
    tolerancePct = 1.5
  ): ReconciliationReport {
    if (event.status !== "verified") {
      throw new Error(
        `Cannot reconcile unverified filing event (${event.ticker} ${event.period}): ${event.statusReason || event.status}`
      );
    }

    const variances: Record<string, FieldVariance> = {};
    const sanityFlags: string[] = [];

    let beatCount = 0;
    let missCount = 0;
    let totalAssessed = 0;

    for (const est of estimates) {
      // 1. Strict Basis Guard Check (AC-5)
      BasisGuard.assertCompatible(
        est.basis,
        event.basis,
        `Reconciling ${est.field} for ${event.ticker}`
      );

      const actualField = event.fields[est.field];
      if (!actualField) {
        sanityFlags.push(`Estimate provided for '${est.field}', but no matching actual found in filing.`);
        continue;
      }

      const actualVal = actualField.normalizedValueCr;
      const estVal = est.estimateValueCr;

      // 2. Pure Code Arithmetic (AC-7)
      const delta = actualVal - estVal;
      const variancePct = estVal !== 0 ? (delta / Math.abs(estVal)) * 100 : 0;

      // 3. Classify verdict
      let verdict: VarianceVerdict;
      if (variancePct >= 5.0) {
        verdict = "strong_beat";
        beatCount += 2;
      } else if (variancePct >= tolerancePct) {
        verdict = "beat";
        beatCount += 1;
      } else if (variancePct <= -5.0) {
        verdict = "severe_miss";
        missCount += 2;
      } else if (variancePct <= -tolerancePct) {
        verdict = "miss";
        missCount += 1;
      } else {
        verdict = "in_line";
      }

      totalAssessed++;

      // 4. Arithmetic proof string
      const sign = delta >= 0 ? "+" : "";
      const proof = `(${actualVal.toFixed(2)} - ${estVal.toFixed(2)}) / ${Math.abs(estVal).toFixed(2)} = ${sign}${variancePct.toFixed(2)}%`;

      variances[est.field] = {
        field: est.field,
        label: est.label,
        basis: event.basis,
        actual: actualVal,
        estimate: estVal,
        delta,
        variancePct,
        verdict,
        arithmeticProof: proof,
        citation: actualField.citation,
      };
    }

    // Determine overall verdict
    let overallVerdict: VarianceVerdict = "in_line";
    if (missCount >= 3) overallVerdict = "severe_miss";
    else if (missCount > beatCount) overallVerdict = "miss";
    else if (beatCount >= 3) overallVerdict = "strong_beat";
    else if (beatCount > missCount) overallVerdict = "beat";

    return {
      ticker: event.ticker,
      period: event.period,
      basis: event.basis,
      variances,
      overallVerdict,
      generatedAt: new Date().toISOString(),
      sanityFlags,
    };
  }
}
