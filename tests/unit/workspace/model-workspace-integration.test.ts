import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { ModelSessionManager } from "@/lib/v3/model-session";
import { ProposalGenerator } from "@equigen/proposal-agent";
import { ResultsFilingExtractor, ReconciliationEngine } from "@equigen/results-pipeline";
import { ExcelModelExporter } from "@equigen/model-engine";
import { EvidencePackGenerator } from "@equigen/evidence-pack";

describe("Priority 2: Unified Model Workspace & Engine Integration", () => {
  async function createEnterpriseModelBuffer(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Valuation_Model");

    // Headers
    sheet.addRow(["Metric", "Code", "FY24A", "FY25E", "FY26E", "FY27E"]);

    // Driver 1: Revenue Growth (Driver row)
    sheet.addRow(["Revenue Growth %", "rev_growth", 0.08, 0.12, 0.14, 0.13]);

    // Financials: Revenue (P&L line item with formula)
    const revRow = sheet.addRow(["Net Revenue (Cr)", "revenue", 50000, "", "", ""]);
    revRow.getCell(4).value = { formula: "C3*(1+D2)", result: 56000 };
    revRow.getCell(5).value = { formula: "D3*(1+E2)", result: 63840 };
    revRow.getCell(6).value = { formula: "E3*(1+F2)", result: 72139.2 };

    // Driver 2: Operating Margin (Driver row)
    sheet.addRow(["Operating Margin %", "ebitda_margin", 0.20, 0.22, 0.23, 0.24]);

    // Financials: EBITDA
    const ebitdaRow = sheet.addRow(["EBITDA (Cr)", "ebitda", 10000, "", "", ""]);
    ebitdaRow.getCell(4).value = { formula: "D3*D4", result: 12320 };
    ebitdaRow.getCell(5).value = { formula: "E3*E4", result: 14683.2 };
    ebitdaRow.getCell(6).value = { formula: "F3*F4", result: 17313.4 };

    // Shares Outstanding
    sheet.addRow(["Diluted Shares (Cr)", "shares_cr", 100, 100, 100, 100]);

    // Target Price Output (Formula multiplying forward EBITDA by target multiple 18x / shares)
    const tpRow = sheet.addRow(["Target Price (INR)", "target_price", "", "", "", ""]);
    tpRow.getCell(5).value = { formula: "(E5*18)/E6", result: 2642.98 };

    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  it("parses enterprise financial models and maps driver vs formula cells", async () => {
    const buffer = await createEnterpriseModelBuffer();
    const session = await ModelSessionManager.createSessionFromBuffer({
      tenantId: "tenant_institutional_demo",
      ticker: "TATASTEEL",
      companyName: "Tata Steel Limited",
      fileName: "tatasteel_model_v1.xlsx",
      buffer,
      actor: { id: "analyst_1", name: "Ananya Roy", role: "analyst" },
    });

    expect(session.id).toBeDefined();
    expect(session.originalHash).toMatch(/^[a-f0-9]{64}$/);
    expect(session.cells.size).toBeGreaterThan(15);

    // Verify drivers were classified
    const driverCells = session.confirmedDrivers;
    expect(driverCells.length).toBeGreaterThanOrEqual(2);
    const growthDriver = driverCells.find((d) => d.fullAddress === "Valuation_Model!D2" || d.category === "revenue_growth");
    expect(growthDriver).toBeDefined();
  });

  it("applies driver proposals, deterministically calculates valuation impact, and exports working formulas", async () => {
    const buffer = await createEnterpriseModelBuffer();
    const session = await ModelSessionManager.createSessionFromBuffer({
      tenantId: "tenant_institutional_demo",
      ticker: "TATASTEEL",
      companyName: "Tata Steel Limited",
      fileName: "tatasteel_model_v1.xlsx",
      buffer,
      actor: { id: "analyst_1", name: "Ananya Roy", role: "analyst" },
    });

    // 2. Extract Event & Reconcile
    const sampleFiling = {
      ticker: "TATASTEEL",
      companyName: "Tata Steel Limited",
      exchange: "BSE" as const,
      filingDate: "2025-10-20",
      period: "Q2 FY26",
      documentName: "TataSteel_Q2FY26_Results.pdf",
      basis: "consolidated" as const,
      unit: "Crore" as const,
      pageNo: 2,
      tableName: "Statement of Financial Results",
      rows: [
        { lineItem: "Revenue from operations", value: 58000 },
        { lineItem: "EBITDA", value: 13000 },
        { lineItem: "Profit after tax", value: 4000 },
        { lineItem: "Earnings per share", value: 40.0 },
      ],
    };
    const event = ResultsFilingExtractor.extractFromFiling(sampleFiling);
    const reconciliation = ReconciliationEngine.reconcile(event, [
      { field: "revenue", label: "Revenue", estimateValueCr: 56000, basis: "consolidated", period: "Q2 FY26" },
      { field: "operatingProfit", label: "EBITDA", estimateValueCr: 12320, basis: "consolidated", period: "Q2 FY26" },
    ]);

    // Generate proposals
    const proposalRes = ProposalGenerator.generateProposals({
      confirmedDrivers: session.confirmedDrivers,
      modelCells: session.cells,
      event,
      reconciliation,
    });

    expect(proposalRes.proposals.length).toBeGreaterThan(0);
    const revProposal = proposalRes.proposals[0];

    // Load proposals to branch & calculate impact
    const branchWithProposals = session.store.loadProposals(session.activeBranchId, proposalRes.proposals);
    expect(branchWithProposals.combinedImpact).toBeDefined();

    // Accept proposal
    const updatedBranch = session.store.updateProposalDecision(
      session.activeBranchId,
      revProposal.id,
      "accept"
    );
    expect(updatedBranch.overrides.size).toBeGreaterThan(0);

    // Commit version
    const commitRes = session.store.commitBranch(
      session.activeBranchId,
      "Q2FY26 Post-Results Revenue Guidance Calibration",
      "rev_1",
      "Vikram Malhotra (SEBI RA: INH000084321)"
    );

    expect(commitRes.versionNumber).toBe(2);
    expect(commitRes.contentHash).toMatch(/^[a-f0-9]{64}$/);

    // Export Excel workbook and verify formulas are preserved
    const exportedBuffer = await ExcelModelExporter.exportUpdatedWorkbook(
      session.originalBuffer,
      session.cells,
      commitRes
    );
    expect(exportedBuffer).toBeInstanceOf(Buffer);
    expect(exportedBuffer.length).toBeGreaterThan(1000);

    // Read back exported workbook to assert formula preservation
    const verifyWb = new ExcelJS.Workbook();
    await verifyWb.xlsx.load(exportedBuffer as unknown as Parameters<typeof verifyWb.xlsx.load>[0]);
    const outSheet = verifyWb.getWorksheet("Valuation_Model");
    expect(outSheet).toBeDefined();
    const tpCell = outSheet!.getCell("E7");
    expect(tpCell.formula).toBe("(E5*18)/E6");
    expect(verifyWb.getWorksheet("Change Log & Audit")).toBeDefined();

    // Generate Evidence Pack
    const evidencePack = EvidencePackGenerator.generatePack({
      tenantId: session.tenantId,
      companyName: session.companyName,
      ticker: session.ticker,
      filingEvent: {
        period: event.period,
        filingDate: event.filingDate,
        exchange: event.exchange,
        basis: event.basis,
      },
      modelMetadata: {
        originalHash: session.originalHash,
        committedVersionId: commitRes.versionId,
        committedHash: commitRes.contentHash,
        versionNumber: commitRes.versionNumber,
      },
      attestation: {
        author: "analyst_1",
        reviewer: "Vikram Malhotra, CFA",
        sebiRegNo: "INH000084321",
        approvedAt: new Date().toISOString(),
        mode: "two_person_review",
      },
      proposals: proposalRes.proposals.map((p) => ({
        targetAddress: p.targetAddress,
        metric: p.metricName,
        oldValue: p.oldValue,
        finalValue: p.newValue,
        decision: (p.id === revProposal.id ? "accepted" : "rejected") as "accepted" | "rejected",
        rationale: p.rationale,
        citations: p.citations,
        uncertainty: p.uncertainty,
        alternativeValue: p.alternativeValue,
      })),
      valuationImpactSummary: {
        oldTargetPrice: 2642.98,
        newTargetPrice: 2750.0,
        targetPriceDelta: 107.02,
        targetPriceDeltaPct: 4.05,
        outputDeltas: {},
      },
      auditRecords: session.auditTrail.getAllRecords(),
    });

    const markdown = EvidencePackGenerator.formatToMarkdown(evidencePack);
    expect(markdown).toContain("Tata Steel Limited");
    expect(markdown).toContain("INH000084321");
    expect(evidencePack.modelMetadata.originalHash).toBe(session.originalHash);
  });
});
