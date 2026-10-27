/**
 * Plausibility Bounds & Sanity Rules for Forecast Drivers (FR-5)
 * Prevents unreasonable LLM inputs from reaching the calculation engine.
 */

import { DriverCategory, PlausibilityBound } from "./types.js";

export const DEFAULT_PLAUSIBILITY_BOUNDS: Record<DriverCategory, PlausibilityBound> = {
  revenue_growth: {
    category: "revenue_growth",
    min: -0.90, // -90%
    max: 3.00,  // +300%
    unit: "%",
    description: "Annual Revenue Growth Rate",
  },
  ebitda_margin: {
    category: "ebitda_margin",
    min: -1.00, // -100%
    max: 0.80,  // +80%
    unit: "%",
    description: "Operating / EBITDA Margin",
  },
  tax_rate: {
    category: "tax_rate",
    min: 0.00,  // 0%
    max: 0.50,  // 50%
    unit: "%",
    description: "Effective Corporate Tax Rate",
  },
  capex_ratio: {
    category: "capex_ratio",
    min: 0.00,  // 0%
    max: 0.60,  // 60% of Revenue
    unit: "%",
    description: "Capex as % of Revenue",
  },
  working_capital_days: {
    category: "working_capital_days",
    min: -180,  // Negative working capital like FMCG
    max: 365,   // 365 days
    unit: "Days",
    description: "Working Capital Cash Cycle Days",
  },
  cost_of_debt: {
    category: "cost_of_debt",
    min: 0.00,  // 0%
    max: 0.35,  // 35%
    unit: "%",
    description: "Average Borrowing Cost / Interest Rate",
  },
  general_driver: {
    category: "general_driver",
    min: -1000000,
    max: 1000000,
    unit: "Unit",
    description: "General Operational Assumption",
  },
};

export class PlausibilityAuditor {
  public static checkBound(category: DriverCategory, value: number): {
    withinBounds: boolean;
    violationMessage?: string;
  } {
    const bound = DEFAULT_PLAUSIBILITY_BOUNDS[category] || DEFAULT_PLAUSIBILITY_BOUNDS.general_driver;
    if (value < bound.min || value > bound.max) {
      const minStr = bound.unit === "%" ? `${(bound.min * 100).toFixed(0)}%` : bound.min.toString();
      const maxStr = bound.unit === "%" ? `${(bound.max * 100).toFixed(0)}%` : bound.max.toString();
      const valStr = bound.unit === "%" ? `${(value * 100).toFixed(1)}%` : value.toString();

      return {
        withinBounds: false,
        violationMessage: `Plausibility Violation: Proposed ${bound.description} (${valStr}) exceeds allowable range [${minStr} to ${maxStr}]`,
      };
    }
    return { withinBounds: true };
  }
}
