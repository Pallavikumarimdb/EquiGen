import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { ModelSessionManager } from "@/lib/v3/model-session";
import {
  ResultsFilingExtractor,
  ReconciliationEngine,
  BasisGuardViolationError,
  RawFilingInput,
} from "@equigen/results-pipeline";
import { ProposalGenerator } from "@equigen/proposal-agent";
import { ExcelModelExporter } from "@equigen/model-engine";
import { EvidencePackGenerator } from "@equigen/evidence-pack";

describe("EquiGen V3: Full End-to-End Workflow Integration Test", () => {
  async function generateTestModelBuffer(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Model");

    // Row 1: Period Headers
    sheet.addRow(["Line Item", "Code", "FY23A", "FY24A", "FY25E", "FY26E"]);

    // Row 2: Revenue Growth Drivers
    sheet.addRow(["Revenue Growth", "rev_growth", 0.10, 0.12, 0.15, 0.14]);

    // Row 3: Revenue (Historical numbers and forecast formula)
    const revRow = sheet.addRow(["Revenue", "revenue", 225458, 240893, "", ""]);
    revRow.getCell(5).value = { formula: "D3*(1+E2)", result: 277026 };
    revRow.getCell(6).value = { formula: "E3*(1+F2)", result: 315810 };

    // Row 4: EBITDA Margin Drivers
    sheet.addRow(["EBITDA Margin", "ebitda_margin", 0.25, 0.26, 0.26, 0.27]);

    // Row 5: EBITDA
    const ebitdaRow = sheet.addRow(["EBITDA", "ebitda", 56364, 62632, "", ""]);
    ebitdaRow.getCell(5).value = { formula: "E3*E4", result: 72027 };
    ebitdaRow.getCell(6).value = { formula: "F3*F4", result: 85269 };

    // Row 6: Shares (Cr)
    sheet.addRow(["Shares Diluted", "shares_cr", 365, 365, 365, 365]);

    // Row 7: Target Price Output
    const tpRow = sheet.addRow(["Target Price", "target_price", "", "", "", ""]);
    tpRow.getCell(6).value = { formula: "(F5*20)/F6", result: 4672.3 };

    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  it("executes the complete V3 lifecycle: upload -> inspect -> propose -> recalculate -> commit -> export -> audit", async () => {
    const modelBuffer = await generateTestModelBuffer();

    // 1. Upload & Ingest Model
    const session = await ModelSessionManager.createSessionFromBuffer({
      tenantId: "org_tata_sec",
      ticker: "TCS",
      companyName: "Tata Consultancy Services Ltd",
      fileName: "tcs_v1.xlsx",
      buffer: modelBuffer,
      actor: { id: "analyst_rajesh", name: "Rajesh Sharma", role: "analyst" },
    });

    expect(session.id).toBeDefined();
    expect(session.originalHash).toBeDefined();
    expect(session.cells.size).toBeGreaterThan(0);
    expect(session.confirmedDrivers.length).toBeGreaterThan(0);

    // Initial valuation output from store
    const branch = session.store.getBranch(session.activeBranchId);
    expect(branch).toBeDefined();

    // 2. Extract Quarterly Results Event from filing
    const sampleFiling: RawFilingInput = {
      ticker: "TCS",
      companyName: "Tata Consultancy Services Ltd",
      exchange: "BSE",
      filingDate: "2024-10-15",
      period: "Q2 FY25",
      documentName: "BSE_TCS_Q2_FY25_Financial_Results.pdf",
      basis: "consolidated",
      unit: "Crore",
      pageNo: 2,
      tableName: "Statement of Consolidated Unaudited Financial Results",
      rows: [
        { lineItem: "Revenue from Operations", value: 64259 },
        { lineItem: "Operating Profit (EBITDA)", value: 17350 },
        { lineItem: "Net Profit for the period (PAT)", value: 11909 },
        { lineItem: "Earnings per share (Basic)", value: 32.8 },
      ],
    };

    const event = ResultsFilingExtractor.extractFromFiling(sampleFiling);
    expect(event.basis).toBe("consolidated");
    expect(event.fields.revenue.normalizedValueCr).toBe(64259);
    expect(event.fields.revenue.citation.document).toBe("BSE_TCS_Q2_FY25_Financial_Results.pdf");

    // 3. Exact Code Reconciliation
    const reconciliation = ReconciliationEngine.reconcile(event, [
      {
        field: "revenue",
        label: "Revenue",
        estimateValueCr: 63000,
        basis: "consolidated",
        period: "Q2 FY25",
      },
      {
        field: "operatingProfit",
        label: "EBITDA",
        estimateValueCr: 16500,
        basis: "consolidated",
        period: "Q2 FY25",
      },
    ]);

    expect(reconciliation.variances["revenue"]?.verdict).toBe("beat");
    expect(reconciliation.basis).toBe("consolidated");

    // 4. Generate Proposals
    const { proposals } = ProposalGenerator.generateProposals({
      confirmedDrivers: session.confirmedDrivers,
      modelCells: session.cells,
      event,
      reconciliation,
    });

    expect(proposals.length).toBeGreaterThan(0);
    expect(proposals.length).toBeLessThanOrEqual(8);

    for (const prop of proposals) {
      expect(prop.citations.length).toBeGreaterThan(0);
      expect(["low", "medium", "high"]).toContain(prop.uncertainty);
      expect(prop.alternativeValue).toBeDefined();
    }

    // 5. Load proposals & live recalculate marginal and combined valuation impact
    const branchWithProposals = session.store.loadProposals(session.activeBranchId, proposals);
    expect(branchWithProposals.combinedImpact).toBeDefined();
    expect(branchWithProposals.proposals[0].marginalImpact).toBeDefined();

    const firstProp = proposals[0];
    const updatedBranch = session.store.updateProposalDecision(
      session.activeBranchId,
      firstProp.id,
      "accept"
    );
    expect(updatedBranch.overrides.size).toBe(1);

    // 6. Commit proposal changes into a version
    const commit = session.store.commitBranch(
      session.activeBranchId,
      `Upward revision following Q2 beat in ${firstProp.targetAddress}`,
      "analyst_rajesh",
      "Rajesh Sharma, CFA"
    );

    expect(commit.versionId).toBeDefined();
    expect(commit.diffSummary.totalChangedCells).toBeGreaterThan(0);

    // 7. Append-only Cryptographic Audit Chain
    session.auditTrail.logAction({
      tenantId: session.tenantId,
      modelId: session.ticker,
      action: "branch_committed",
      actor: { id: "analyst_rajesh", name: "Rajesh Sharma", role: "analyst" },
      payload: {
        versionId: commit.versionId,
        diffSummary: commit.diffSummary,
      },
    });

    const auditIntegrity = session.auditTrail.verifyIntegrity();
    expect(auditIntegrity.valid).toBe(true);
    expect(auditIntegrity.compromisedIndex).toBeUndefined();

    // 8. Generate Verifiable Institutional Evidence Pack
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
        committedVersionId: commit.versionId,
        committedHash: commit.diffSummary.cells.length.toString(),
        versionNumber: 2,
      },
      attestation: {
        author: "analyst_rajesh",
        reviewer: "Rajesh Sharma, CFA",
        sebiRegNo: "INH000001234",
        approvedAt: new Date().toISOString(),
        mode: "two_person_review",
      },
      proposals: proposals.map((p) => ({
        targetAddress: p.targetAddress,
        metric: p.metricName,
        oldValue: p.oldValue,
        finalValue: p.newValue,
        decision: (p.id === firstProp.id ? "accepted" : "rejected") as "accepted" | "rejected",
        rationale: p.rationale,
        citations: p.citations,
        uncertainty: p.uncertainty,
        alternativeValue: p.alternativeValue,
      })),
      valuationImpactSummary: {
        oldTargetPrice: 4672.3,
        newTargetPrice: 4850.0,
        targetPriceDelta: 177.7,
        targetPriceDeltaPct: 3.8,
        outputDeltas: {
          "Model!F7": {
            oldValue: 4672.3,
            newValue: 4850.0,
            delta: 177.7,
            deltaPct: 3.8,
          },
        },
      },
      auditRecords: session.auditTrail.getAllRecords(),
    });

    expect(evidencePack.ticker).toBe("TCS");
    expect(evidencePack.modelMetadata.originalHash).toBe(session.originalHash);
    const md = EvidencePackGenerator.formatToMarkdown(evidencePack);
    expect(md).toContain("Institutional Evidence Pack");
    expect(evidencePack.attestation.reviewer).toBe("Rajesh Sharma, CFA");

    // 9. Export Updated Excel Model with Change Log
    const exportedBuffer = await ExcelModelExporter.exportUpdatedWorkbook(
      session.originalBuffer,
      session.cells,
      commit
    );

    expect(exportedBuffer).toBeInstanceOf(Buffer);
    expect(exportedBuffer.length).toBeGreaterThan(0);

    const exportedWb = new ExcelJS.Workbook();
    await exportedWb.xlsx.load(exportedBuffer as unknown as Parameters<typeof exportedWb.xlsx.load>[0]);
    expect(exportedWb.getWorksheet("Change Log & Audit")).toBeDefined();
    expect(exportedWb.getWorksheet("Model")).toBeDefined();

    // Confirm formula is preserved in target output
    const f5Cell = exportedWb.getWorksheet("Model")?.getCell("F5");
    expect(f5Cell?.formula).toBe("F3*F4");
  });

  it("enforces fail-closed basis guard on mixed reporting bases", () => {
    const filing1: RawFilingInput = {
      ticker: "TCS",
      companyName: "TCS Ltd",
      exchange: "NSE",
      filingDate: "2024-10-15",
      period: "Q2 FY25",
      documentName: "Consolidated.pdf",
      basis: "consolidated",
      unit: "Crore",
      pageNo: 1,
      tableName: "Table 1",
      rows: [{ lineItem: "Revenue", value: 60000 }],
    };

    const event = ResultsFilingExtractor.extractFromFiling(filing1);

    // Analyst model is standalone, while filing is consolidated
    expect(() =>
      ReconciliationEngine.reconcile(event, [
        {
          field: "revenue",
          label: "Revenue",
          estimateValueCr: 55000,
          basis: "standalone", // Incompatible with consolidated!
          period: "Q2 FY25",
        },
      ])
    ).toThrow(BasisGuardViolationError);
  });
});
