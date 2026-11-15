import { EquityResearchData } from "@/types";
import { evaluateValuationSanity } from "@/lib/financial-modeling/entity-classification";

export * from "./types";
export * from "./mapper";

/**
 * Report Orchestrator Service.
 */
export class ReportService {
  /**
   * Generates analytical recommendations, summaries and applies valuation sanity checks.
   */
  public generateReportData(
    extractedData: EquityResearchData,
  ): EquityResearchData {
    const currentPx = extractedData.recommendation?.currentPrice;
    const targetPx = extractedData.recommendation?.targetPrice;
    const sanity = evaluateValuationSanity(currentPx, targetPx);

    const calculatedUpside = this.calculateUpside(currentPx, targetPx);
    const effectiveRating = sanity.isSanityTriggered
      ? "Under Review (Sanity Check Required)"
      : (extractedData.recommendation?.rating || "Model-Implied");

    const rawRationale = extractedData.recommendation?.rationale as unknown;
    const baseRationale: string[] = Array.isArray(rawRationale)
      ? (rawRationale as unknown[]).map(String)
      : typeof rawRationale === "string" && rawRationale.trim().length > 0
        ? [rawRationale.trim()]
        : [];

    const finalRationale: string[] = sanity.sanityWarning
      ? [sanity.sanityWarning, ...baseRationale]
      : baseRationale;

    return {
      ...extractedData,
      recommendation: {
        ...extractedData.recommendation,
        upsidePotential: calculatedUpside,
        rating: effectiveRating,
        rationale: finalRationale,
      },
    };
  }

  private calculateUpside(
    current: number | null,
    target: number | null,
  ): number | null {
    if (current === null || target === null || !current) return null;
    return parseFloat((((target - current) / current) * 100).toFixed(2));
  }
}

export const reportService = new ReportService();
