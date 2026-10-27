/**
 * Core Domain Types for EquiGen V3 Proposal Agent
 * Specification Reference: planv3.specs.md (FR-2, FR-5, AC-4, AC-8, AC-9)
 */

import { SourceCitation } from "@equigen/model-engine";

export type DriverCategory =
  | "revenue_growth"
  | "ebitda_margin"
  | "tax_rate"
  | "capex_ratio"
  | "working_capital_days"
  | "cost_of_debt"
  | "general_driver";

export type ProposalOrigin =
  | "reported_actual"
  | "management_guidance"
  | "agent_judgment";

export type UncertaintyLevel = "low" | "medium" | "high";

export interface ConfirmedDriverCell {
  address: string; // e.g. "E2"
  fullAddress: string; // e.g. "Model!E2"
  sheet: string;
  label: string;
  category: DriverCategory;
  currentValue: number;
  period: string; // e.g. "FY25E"
  isConfirmed: boolean;
}

export interface DriverProposal {
  id: string;
  targetAddress: string; // fullAddress e.g. "Model!E2"
  metricName: string;
  driverCategory: DriverCategory;
  period: string;
  oldValue: number;
  newValue: number;
  rationale: string;
  citations: SourceCitation[];
  uncertainty: UncertaintyLevel;
  origin: ProposalOrigin;
  alternativeValue: number; // At least one counter/alternative value required by AC-8
  status: "proposed" | "accepted" | "rejected" | "edited";
  userEditedValue?: number;
}

export interface PlausibilityBound {
  category: DriverCategory;
  min: number;
  max: number;
  unit: string;
  description: string;
}

export interface ProposalValidationResult {
  valid: boolean;
  violations: string[];
}
