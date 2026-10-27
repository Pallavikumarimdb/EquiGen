import { describe, it, expect } from "vitest";
import {
  ProposalGenerator,
  ProposalValidator,
  PlausibilityAuditor,
  ConfirmedDriverCell,
  DriverProposal,
} from "../src/index.js";
import { ParsedCell } from "@equigen/model-engine";
import { ResultsFilingExtractor, ReconciliationEngine } from "@equigen/results-pipeline";

describe("EquiGen V3: @equigen/proposal-agent Core Test Suite", () => {
  // Mock model cells
  const mockModelCells = new Map<string, ParsedCell>([
    [
      "Model!E2",
      {
        sheet: "Model",
        address: "E2",
        fullAddress: "Model!E2",
        row: 2,
        col: "E",
        value: 0.15,
        role: "driver",
        label: "Revenue Growth",
        period: "FY25E",
        dependencies: [],
        dependents: [],
      },
    ],
    [
      "Model!E4",
      {
        sheet: "Model",
        address: "E4",
        fullAddress: "Model!E4",
        row: 4,
        col: "E",
        value: 0.20,
        role: "driver",
        label: "EBITDA Margin",
        period: "FY25E",
        dependencies: [],
        dependents: [],
      },
    ],
    [
      "Model!E3",
      {
        sheet: "Model",
        address: "E3",
        fullAddress: "Model!E3",
        row: 3,
        col: "E",
        value: 1288,
        formula: "D3*(1+E2)",
        role: "formula",
        label: "Revenue",
        period: "FY25E",
        dependencies: ["Model!D3", "Model!E2"],
        dependents: [],
      },
    ],
  ]);

  const confirmedDrivers: ConfirmedDriverCell[] = [
    {
      address: "E2",
      fullAddress: "Model!E2",
      sheet: "Model",
      label: "Revenue Growth",
      category: "revenue_growth",
      currentValue: 0.15,
      period: "FY25E",
      isConfirmed: true,
    },
    {
      address: "E4",
      fullAddress: "Model!E4",
      sheet: "Model",
      label: "EBITDA Margin",
      category: "ebitda_margin",
      currentValue: 0.20,
      period: "FY25E",
      isConfirmed: true,
    },
  ];

  const sampleFiling = {
    ticker: "RELIANCE",
    companyName: "Reliance Industries Limited",
    exchange: "NSE" as const,
    filingDate: "2025-10-17",
    period: "Q2 FY26",
    documentName: "NSE_RELIANCE_Financial_Results.pdf",
    basis: "consolidated" as const,
    unit: "Crore" as const,
    pageNo: 3,
    tableName: "Statement of Consolidated Unaudited Financial Results",
    rows: [
      { lineItem: "Revenue from Operations", value: 254623 },
      { lineItem: "Operating Profit / EBITDA", value: 45885 },
      { lineItem: "Net Profit for the period (PAT)", value: 19101 },
      { lineItem: "Diluted Earnings per Share (in ₹)", value: 14.12 },
    ],
  };

  const event = ResultsFilingExtractor.extractFromFiling(sampleFiling);
  const reconciliation = ReconciliationEngine.reconcile(event, [
    {
      field: "revenue",
      label: "Revenue",
      estimateValueCr: 248000,
      basis: "consolidated",
      period: "Q2 FY26",
    },
    {
      field: "operatingProfit",
      label: "EBITDA",
      estimateValueCr: 46500,
      basis: "consolidated",
      period: "Q2 FY26",
    },
  ]);

  it("AC-8: Generates <= 8 proposals with complete schema (rationale, citations, uncertainty, alternative)", () => {
    const { proposals, validation } = ProposalGenerator.generateProposals({
      confirmedDrivers,
      modelCells: mockModelCells,
      event,
      reconciliation,
    });

    expect(proposals.length).toBeGreaterThan(0);
    expect(proposals.length).toBeLessThanOrEqual(8);
    expect(validation.violations).toEqual([]);
    expect(validation.valid).toBe(true);

    for (const prop of proposals) {
      expect(prop.oldValue).toBeDefined();
      expect(prop.newValue).toBeDefined();
      expect(prop.newValue).not.toBe(prop.oldValue);
      expect(prop.rationale.length).toBeGreaterThan(10);
      expect(prop.citations.length).toBeGreaterThanOrEqual(1);
      expect(prop.citations[0].document).toBe("NSE_RELIANCE_Financial_Results.pdf");
      expect(["low", "medium", "high"]).toContain(prop.uncertainty);
      expect(prop.alternativeValue).toBeDefined();
      expect(prop.alternativeValue).not.toBe(prop.newValue);
    }
  });

  it("AC-4: Fails validation if a proposal targets a formula cell or non-driver", () => {
    const invalidProposal: DriverProposal = {
      id: "prop_invalid",
      targetAddress: "Model!E3", // Formula cell!
      metricName: "Revenue",
      driverCategory: "revenue_growth",
      period: "FY25E",
      oldValue: 1288,
      newValue: 1350,
      rationale: "Overwriting formula",
      citations: [{ document: "test.pdf" }],
      uncertainty: "high",
      origin: "agent_judgment",
      alternativeValue: 1300,
      status: "proposed",
    };

    const validation = ProposalValidator.validateBatch([invalidProposal], mockModelCells);
    expect(validation.valid).toBe(false);
    expect(validation.violations.some((v) => v.includes("AC-4 Violation"))).toBe(true);
    expect(validation.violations.some((v) => v.includes("targets formula cell"))).toBe(true);
  });

  it("AC-9: Fails validation if rationale contains an unsupported/hallucinated number", () => {
    const proposalWithHallucination: DriverProposal = {
      id: "prop_hallucinated",
      targetAddress: "Model!E2",
      metricName: "Revenue Growth",
      driverCategory: "revenue_growth",
      period: "FY25E",
      oldValue: 0.15,
      newValue: 0.17,
      rationale: "Revenue grew strongly on an unverified market rumor of 99999 Cr unrecorded sales.",
      citations: [{ document: "test.pdf" }],
      uncertainty: "low",
      origin: "agent_judgment",
      alternativeValue: 0.16,
      status: "proposed",
    };

    const structuredFacts = [254623, 248000, 45885, 46500]; // Known actuals
    const validation = ProposalValidator.validateBatch(
      [proposalWithHallucination],
      mockModelCells,
      structuredFacts
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations.some((v) => v.includes("AC-9 Violation"))).toBe(true);
    expect(validation.violations.some((v) => v.includes("99999"))).toBe(true);
  });

  it("Plausibility Bounds: Flags out-of-bounds proposals", () => {
    // 150% tax rate is physically impossible
    const impossibleTaxProposal: DriverProposal = {
      id: "prop_tax",
      targetAddress: "Model!E2",
      metricName: "Tax Rate",
      driverCategory: "tax_rate",
      period: "FY25E",
      oldValue: 0.25,
      newValue: 1.50, // 150% tax rate!
      rationale: "Tax rate set to 150%",
      citations: [{ document: "test.pdf" }],
      uncertainty: "high",
      origin: "agent_judgment",
      alternativeValue: 0.30,
      status: "proposed",
    };

    const validation = ProposalValidator.validateBatch([impossibleTaxProposal], mockModelCells);
    expect(validation.valid).toBe(false);
    expect(validation.violations.some((v) => v.includes("Plausibility Violation"))).toBe(true);
  });
});
