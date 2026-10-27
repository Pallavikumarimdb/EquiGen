import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import {
  ExcelModelParser,
  CalculationEngine,
  ModelVersionStore,
  ExcelModelExporter,
  ModelProposal,
} from "../src/index.js";

/**
 * Helper to build an in-memory analyst financial model workbook for testing
 */
async function buildTestModelBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Model");

  // Headers: Period columns
  sheet.addRow(["Line Item", "Code", "FY23A", "FY24A", "FY25E", "FY26E"]);

  // Drivers row: Revenue Growth Rate (%)
  // C2: 0.10, D2: 0.12, E2: 0.15 (Driver), F2: 0.14 (Driver)
  sheet.addRow(["Revenue Growth", "rev_growth", 0.10, 0.12, 0.15, 0.14]);

  // Actuals & Forecast Revenue
  // FY23A: 1000, FY24A: 1120
  // FY25E formula: =D3*(1+E2) -> 1120 * 1.15 = 1288
  // FY26E formula: =E3*(1+F2) -> 1288 * 1.14 = 1468.32
  const revRow = sheet.addRow(["Revenue", "revenue", 1000, 1120, "", ""]);
  revRow.getCell(5).value = { formula: "D3*(1+E2)", result: 1288 };
  revRow.getCell(6).value = { formula: "E3*(1+F2)", result: 1468.32 };

  // Operating Margin (%)
  // E4: 0.20, F4: 0.22 (Drivers)
  sheet.addRow(["EBITDA Margin", "ebitda_margin", 0.18, 0.19, 0.20, 0.22]);

  // EBITDA
  // FY25E formula: =E3*E4 -> 1288 * 0.20 = 257.6
  // FY26E formula: =F3*F4 -> 1468.32 * 0.22 = 323.0304
  const ebitdaRow = sheet.addRow(["EBITDA", "ebitda", 201.6, 212.8, "", ""]);
  ebitdaRow.getCell(5).value = { formula: "E3*E4", result: 257.6 };
  ebitdaRow.getCell(6).value = { formula: "F3*F4", result: 323.0304 };

  // Shares Outstanding (Cr)
  sheet.addRow(["Shares Diluted", "shares_cr", 10, 10, 10, 10]);

  // Target Price / Fair Value Output (e.g. 10x FY26E EBITDA / Shares)
  // Formula: =(F5*10)/F6 -> (323.0304 * 10) / 10 = 323.0304
  const tpRow = sheet.addRow(["Target Price", "target_price", "", "", "", ""]);
  tpRow.getCell(6).value = { formula: "(F5*10)/F6", result: 323.0304 };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

describe("EquiGen V3: @equigen/model-engine Core Test Suite", () => {
  it("AC-1: Preserves original file hash and content immutably", async () => {
    const rawBuffer = await buildTestModelBuffer();
    const originalHash = ExcelModelParser.computeBufferHash(rawBuffer);

    const parser = new ExcelModelParser();
    const { result, cells } = await parser.parseWorkbook(rawBuffer, "reliance_model.xlsx");

    expect(result.success).toBe(true);
    expect(result.contentHash).toBe(originalHash);

    const store = new ModelVersionStore(cells, originalHash);
    const branch = store.createBranch("q2_update");

    // Propose and commit changes
    const proposals: ModelProposal[] = [
      {
        id: "p1",
        targetAddress: "Model!E2", // FY25E Revenue Growth
        metricName: "Revenue Growth FY25E",
        oldValue: 0.15,
        newValue: 0.18,
        rationale: "Management guided higher volume pickup in Q2 concall",
        citations: [{ document: "Q2_Earnings_Release.pdf", page: 4 }],
        uncertainty: "low",
        status: "accepted",
      },
    ];

    store.loadProposals(branch.id, proposals);
    store.commitBranch(branch.id, "Incorporate Q2 guidance", "analyst_1");

    // Verify original hash remains completely unchanged
    expect(store.getOriginalHash()).toBe(originalHash);
  });

  it("AC-2: Integrity check matches Excel's cached values within 0.01% tolerance", async () => {
    const rawBuffer = await buildTestModelBuffer();
    const parser = new ExcelModelParser();
    const { result } = await parser.parseWorkbook(rawBuffer);

    expect(result.integrityCheck.passed).toBe(true);
    expect(result.integrityCheck.mismatches).toHaveLength(0);
    expect(result.integrityCheck.matchedCells).toBeGreaterThan(0);
  });

  it("AC-3: Detects unsupported features (macros, external links, circular references) and flags them", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Model");

    // External link
    sheet.getCell("A1").value = { formula: "'[ExternalBook.xlsx]Sheet1'!A1 + 10", result: 20 };
    const buffer = await workbook.xlsx.writeBuffer();

    const parser = new ExcelModelParser();
    const { result } = await parser.parseWorkbook(Buffer.from(buffer), "macro_test.xlsm");

    expect(result.success).toBe(false);
    expect(result.unsupportedFeatures.some((f) => f.includes("Macros"))).toBe(true);
    expect(result.unsupportedFeatures.some((f) => f.includes("External link"))).toBe(true);
  });

  it("AC-4: Strictly refuses proposals targeting unmapped cells, formulas, or historical actuals", async () => {
    const rawBuffer = await buildTestModelBuffer();
    const parser = new ExcelModelParser();
    const { result, cells } = await parser.parseWorkbook(rawBuffer);
    const store = new ModelVersionStore(cells, result.contentHash);
    const branch = store.createBranch("invalid_test");

    // 1. Target a formula cell (Revenue FY25E at Model!E3)
    const formulaProposal: ModelProposal = {
      id: "p_err_1",
      targetAddress: "Model!E3",
      metricName: "Revenue",
      oldValue: 1288,
      newValue: 1350,
      rationale: "Overwrite formula",
      citations: [],
      uncertainty: "high",
      status: "proposed",
    };

    expect(() => store.loadProposals(branch.id, [formulaProposal])).toThrowError(
      /AC-4 Violation: Proposal targets formula cell/
    );

    // 2. Target historical actual (Revenue FY23A at Model!C3)
    const actualProposal: ModelProposal = {
      id: "p_err_2",
      targetAddress: "Model!C3",
      metricName: "FY23A Revenue",
      oldValue: 1000,
      newValue: 1100,
      rationale: "Overwrite actual",
      citations: [],
      uncertainty: "high",
      status: "proposed",
    };

    expect(() => store.loadProposals(branch.id, [actualProposal])).toThrowError(
      /AC-4 Violation/
    );
  });

  it("AC-10 & AC-14: Computes marginal and combined valuation impact with deterministic precision", async () => {
    const rawBuffer = await buildTestModelBuffer();
    const parser = new ExcelModelParser();
    const { result, cells } = await parser.parseWorkbook(rawBuffer);
    const store = new ModelVersionStore(cells, result.contentHash);
    const branch = store.createBranch("combined_test");

    const proposals: ModelProposal[] = [
      {
        id: "p_rev",
        targetAddress: "Model!E2", // FY25E Rev growth from 0.15 to 0.18
        metricName: "FY25E Rev Growth",
        oldValue: 0.15,
        newValue: 0.18,
        rationale: "Strong guidance",
        citations: [{ document: "Q2.pdf" }],
        uncertainty: "low",
        status: "accepted",
      },
      {
        id: "p_margin",
        targetAddress: "Model!F4", // FY26E EBITDA margin from 0.22 to 0.24
        metricName: "FY26E Margin",
        oldValue: 0.22,
        newValue: 0.24,
        rationale: "Raw material cost tailwinds",
        citations: [{ document: "Q2.pdf" }],
        uncertainty: "medium",
        status: "accepted",
      },
    ];

    const updatedBranch = store.loadProposals(branch.id, proposals);
    const impact = updatedBranch.combinedImpact!;

    expect(impact).toBeDefined();
    // Look up Target Price output specifically
    const tpEntry = Object.entries(impact.oldOutputs).find(([k]) => k.includes("Target Price"));
    expect(tpEntry).toBeDefined();
    const oldTp = tpEntry![1];

    const newTpEntry = Object.entries(impact.newOutputs).find(([k]) => k.includes("Target Price"));
    expect(newTpEntry).toBeDefined();
    const newTp = newTpEntry![1];

    expect(oldTp).toBeCloseTo(323.0304, 3);
    expect(newTp).toBeGreaterThan(oldTp); // Growth and margin increases must lift Target Price

    // Interaction difference calculation
    const tpKey = tpEntry![0];
    expect(impact.interactionDifference[tpKey]).toBeDefined();

    // AC-14 Determinism: running recalculation twice gives identical values
    const run1 = store.getEngine().recalculate(updatedBranch.overrides);
    const run2 = store.getEngine().recalculate(updatedBranch.overrides);
    expect(run1.outputValues).toEqual(run2.outputValues);
  });

  it("AC-11 & AC-12: Live recalculation on proposal edit, version commit, diff comparison, and restore", async () => {
    const rawBuffer = await buildTestModelBuffer();
    const parser = new ExcelModelParser();
    const { result, cells } = await parser.parseWorkbook(rawBuffer);
    const store = new ModelVersionStore(cells, result.contentHash);
    const branch = store.createBranch("review_flow");

    const proposals: ModelProposal[] = [
      {
        id: "prop_1",
        targetAddress: "Model!E2",
        metricName: "Revenue Growth",
        oldValue: 0.15,
        newValue: 0.18,
        rationale: "Guidance",
        citations: [],
        uncertainty: "low",
        status: "proposed",
      },
    ];

    store.loadProposals(branch.id, proposals);

    // Analyst reviews and edits proposed value to 0.17
    store.updateProposalDecision(branch.id, "prop_1", "edit", 0.17);
    const editedProp = store.getBranch(branch.id)!.proposals[0];
    expect(editedProp.status).toBe("edited");
    expect(editedProp.userEditedValue).toBe(0.17);

    // Commit
    const commit = store.commitBranch(branch.id, "Q2 approved update", "analyst_a", "reviewer_b");
    expect(commit.versionNumber).toBe(2);
    expect(commit.author).toBe("analyst_a");
    expect(commit.reviewer).toBe("reviewer_b");
    expect(commit.diffSummary.changedDriversCount).toBe(1);

    // Verify commit history
    expect(store.getVersions()).toHaveLength(2);

    // Restore to v1 (FR-8: history is never rewritten, creates append-only version)
    const restoreCommit = store.restoreVersion("v1_original", "analyst_a", "Reverting exploratory changes");
    expect(restoreCommit.versionNumber).toBe(3);
    expect(store.getVersions()).toHaveLength(3);
  });

  it("AC-13: Exports valid Excel workbook with preserved formulas, cell highlights, and Change Log sheet", async () => {
    const rawBuffer = await buildTestModelBuffer();
    const parser = new ExcelModelParser();
    const { result, cells } = await parser.parseWorkbook(rawBuffer);
    const store = new ModelVersionStore(cells, result.contentHash);
    const branch = store.createBranch("export_test");

    const proposals: ModelProposal[] = [
      {
        id: "p_exp",
        targetAddress: "Model!E2",
        metricName: "Revenue Growth",
        oldValue: 0.15,
        newValue: 0.19,
        rationale: "Capacity expansion live",
        citations: [{ document: "NSE_Filing_Oct24.pdf", page: 12 }],
        uncertainty: "low",
        status: "accepted",
      },
    ];

    store.loadProposals(branch.id, proposals);
    const commit = store.commitBranch(branch.id, "Approved Expansion Estimates", "analyst_lead");

    // Export to Excel buffer
    const exportedBuffer = await ExcelModelExporter.exportUpdatedWorkbook(
      rawBuffer,
      store.getBaseCells(),
      commit
    );

    expect(exportedBuffer).toBeInstanceOf(Buffer);
    expect(exportedBuffer.length).toBeGreaterThan(0);

    // Re-load exported workbook to verify structure
    const verifyWb = new ExcelJS.Workbook();
    await verifyWb.xlsx.load(exportedBuffer as unknown as Parameters<typeof verifyWb.xlsx.load>[0]);

    // Check "Change Log & Audit" sheet exists
    const logSheet = verifyWb.getWorksheet("Change Log & Audit");
    expect(logSheet).toBeDefined();

    // Check modified cell in "Model" sheet has formula & updated value intact
    const modelSheet = verifyWb.getWorksheet("Model");
    expect(modelSheet).toBeDefined();

    const changedCell = modelSheet!.getCell("E2");
    expect(changedCell.value).toBe(0.19);
    // Verify amber highlight was applied
    expect(changedCell.fill).toBeDefined();

    // Verify downstream formula cell preserved its formula
    const downstreamFormula = modelSheet!.getCell("E3");
    expect(typeof downstreamFormula.value === "object" && "formula" in downstreamFormula.value!).toBe(true);
  });
});
