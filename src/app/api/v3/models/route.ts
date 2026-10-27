import { NextRequest, NextResponse } from "next/server";
import { ModelSessionManager } from "@/lib/v3/model-session";
import { ResultsFilingExtractor, ReconciliationEngine } from "@equigen/results-pipeline";
import { ProposalGenerator } from "@equigen/proposal-agent";
import { ExcelModelExporter } from "@equigen/model-engine";
import { EvidencePackGenerator } from "@equigen/evidence-pack";
import ExcelJS from "exceljs";

// Helper to create a sample analyst financial model buffer if none uploaded
async function generateSampleModelBuffer(ticker: string, companyName: string): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Model");

  // Period Headers
  sheet.addRow(["Line Item", "Code", "FY23A", "FY24A", "FY25E", "FY26E"]);

  // Drivers: Revenue Growth Rate
  sheet.addRow(["Revenue Growth", "rev_growth", 0.10, 0.12, 0.15, 0.14]);

  // Actuals & Forecast Revenue
  const revRow = sheet.addRow(["Revenue", "revenue", 899041, 962820, "", ""]);
  revRow.getCell(5).value = { formula: "D3*(1+E2)", result: 1107243 };
  revRow.getCell(6).value = { formula: "E3*(1+F2)", result: 1262257 };

  // Drivers: EBITDA Margin
  sheet.addRow(["EBITDA Margin", "ebitda_margin", 0.178, 0.185, 0.190, 0.195]);

  // EBITDA
  const ebitdaRow = sheet.addRow(["EBITDA", "ebitda", 160029, 178121, "", ""]);
  ebitdaRow.getCell(5).value = { formula: "E3*E4", result: 210376 };
  ebitdaRow.getCell(6).value = { formula: "F3*F4", result: 246140 };

  // Diluted Shares (Cr)
  sheet.addRow(["Shares Diluted", "shares_cr", 1353, 1353, 1353, 1353]);

  // Target Price / Fair Value Output (EV/EBITDA 9x - Net Debt / Shares)
  const tpRow = sheet.addRow(["Target Price", "target_price", "", "", "", ""]);
  tpRow.getCell(6).value = { formula: "(F5*9)/F6", result: 1637.3 };

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("sessionId");

  if (!sessionId) {
    const list = ModelSessionManager.listSessions();
    return NextResponse.json({ sessions: list });
  }

  const session = ModelSessionManager.getSession(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const branch = session.store.getBranch(session.activeBranchId);
  const versions = session.store.getVersions();

  return NextResponse.json({
    id: session.id,
    ticker: session.ticker,
    companyName: session.companyName,
    fileName: session.fileName,
    originalHash: session.originalHash,
    activeBranch: branch,
    versions,
    confirmedDrivers: session.confirmedDrivers,
    reconciliation: session.reconciliation,
    auditRecords: session.auditTrail.getAllRecords(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";

    // 1. Multipart file upload or sample creation
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const ticker = (formData.get("ticker") as string) || "RELIANCE";
      const companyName = (formData.get("companyName") as string) || "Reliance Industries Limited";
      const tenantId = (formData.get("tenantId") as string) || "org_default";

      let buffer: Buffer;
      let fileName = `${ticker}_model.xlsx`;

      if (file && file.size > 0) {
        fileName = file.name;
        const arrayBuf = await file.arrayBuffer();
        buffer = Buffer.from(arrayBuf);
      } else {
        buffer = await generateSampleModelBuffer(ticker, companyName);
      }

      const session = await ModelSessionManager.createSessionFromBuffer({
        tenantId,
        ticker,
        companyName,
        fileName,
        buffer,
        actor: { id: "user_analyst", name: "Institutional Analyst", role: "analyst" },
      });

      return NextResponse.json({
        success: true,
        sessionId: session.id,
        ticker: session.ticker,
        companyName: session.companyName,
        fileName: session.fileName,
        originalHash: session.originalHash,
        confirmedDriversCount: session.confirmedDrivers.length,
      });
    }

    // 2. JSON actions (generate_proposals, recalculate, commit, export)
    const body = await req.json();
    const { action, sessionId } = body;

    const session = ModelSessionManager.getSession(sessionId);
    if (!session) {
      return NextResponse.json({ error: "Invalid sessionId" }, { status: 404 });
    }

    if (action === "generate_proposals") {
      // Ingest latest BSE/NSE results event
      const sampleFiling = {
        ticker: session.ticker,
        companyName: session.companyName,
        exchange: "NSE" as const,
        filingDate: "2025-10-17",
        period: "Q2 FY26",
        documentName: `NSE_${session.ticker}_Financial_Results_Sep2025.pdf`,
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
      session.event = event;

      // Deterministic reconciliation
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
          estimateValueCr: 44200,
          basis: "consolidated",
          period: "Q2 FY26",
        },
      ]);
      session.reconciliation = reconciliation;

      // Generate proposals
      const { proposals } = ProposalGenerator.generateProposals({
        confirmedDrivers: session.confirmedDrivers,
        modelCells: session.cells,
        event,
        reconciliation,
      });

      // Load proposals onto the branch in version store
      const branch = session.store.loadProposals(session.activeBranchId, proposals);

      // Audit log
      session.auditTrail.logAction({
        tenantId: session.tenantId,
        modelId: session.ticker,
        action: "proposal_generated",
        actor: { id: "agent_v3", name: "EquiGen Proposal Agent", role: "system" },
        payload: {
          period: event.period,
          proposalsCount: proposals.length,
          proposals: proposals.map((p) => ({ target: p.targetAddress, delta: p.newValue - p.oldValue })),
        },
      });

      return NextResponse.json({
        success: true,
        event,
        reconciliation,
        branch,
      });
    }

    if (action === "recalculate") {
      const { proposalId, decision, editedValue } = body;
      const branch = session.store.updateProposalDecision(
        session.activeBranchId,
        proposalId,
        decision,
        editedValue
      );

      // Audit log decision
      session.auditTrail.logAction({
        tenantId: session.tenantId,
        modelId: session.ticker,
        action: decision === "accept" ? "proposal_accepted" : decision === "reject" ? "proposal_rejected" : "proposal_edited",
        actor: { id: "user_analyst", name: "Institutional Analyst", role: "analyst" },
        payload: { proposalId, decision, editedValue },
      });

      return NextResponse.json({
        success: true,
        branch,
      });
    }

    if (action === "commit") {
      const { message, author, reviewer } = body;
      const commit = session.store.commitBranch(
        session.activeBranchId,
        message || "Quarterly results update committed",
        author || "Institutional Analyst",
        reviewer || "Senior Reviewer (Attested)"
      );

      // Log commit to audit trail
      session.auditTrail.logAction({
        tenantId: session.tenantId,
        modelId: session.ticker,
        versionId: commit.versionId,
        action: "branch_committed",
        actor: { id: "user_reviewer", name: reviewer || "Senior Reviewer", role: "reviewer" },
        payload: {
          versionNumber: commit.versionNumber,
          commitHash: commit.contentHash,
          changedDrivers: commit.diffSummary.changedDriversCount,
          totalChanged: commit.diffSummary.totalChangedCells,
        },
      });

      // Create next active branch
      const nextBranch = session.store.createBranch(`branch_v${commit.versionNumber + 1}`);
      session.activeBranchId = nextBranch.id;

      return NextResponse.json({
        success: true,
        commit,
        versions: session.store.getVersions(),
      });
    }

    if (action === "export") {
      const versions = session.store.getVersions();
      const latestCommit = versions[versions.length - 1];

      const outBuffer = await ExcelModelExporter.exportUpdatedWorkbook(
        session.originalBuffer,
        session.store.getBaseCells(),
        latestCommit
      );

      const base64 = outBuffer.toString("base64");
      return NextResponse.json({
        success: true,
        fileName: `${session.ticker}_Updated_${latestCommit.versionId}.xlsx`,
        fileBase64: base64,
      });
    }

    if (action === "evidence_pack") {
      const versions = session.store.getVersions();
      const latestCommit = versions[versions.length - 1];

      const pack = EvidencePackGenerator.generatePack({
        tenantId: session.tenantId,
        companyName: session.companyName,
        ticker: session.ticker,
        filingEvent: {
          period: session.event?.period || "Q2 FY26",
          filingDate: session.event?.filingDate || "2025-10-17",
          exchange: session.event?.exchange || "NSE",
          basis: session.event?.basis || "consolidated",
        },
        modelMetadata: {
          originalHash: session.originalHash,
          committedVersionId: latestCommit.versionId,
          committedHash: latestCommit.contentHash,
          versionNumber: latestCommit.versionNumber,
        },
        attestation: {
          author: latestCommit.author,
          reviewer: latestCommit.reviewer,
          sebiRegNo: "INH000098765",
          approvedAt: latestCommit.timestamp,
          mode: "two_person_review",
        },
        proposals: latestCommit.acceptedProposals.map((p) => ({
          targetAddress: p.targetAddress,
          metric: p.metricName,
          oldValue: p.oldValue,
          finalValue: p.userEditedValue != null ? p.userEditedValue : p.newValue,
          decision: p.status === "edited" ? "edited" : "accepted",
          rationale: p.rationale,
          citations: p.citations,
          uncertainty: p.uncertainty,
          alternativeValue: p.alternativeValue,
        })),
        valuationImpactSummary: {
          outputDeltas: latestCommit.diffSummary.cells.reduce((acc, c) => {
            if (c.role === "output" && typeof c.oldValue === "number" && typeof c.newValue === "number") {
              acc[c.label || c.address] = {
                oldValue: c.oldValue,
                newValue: c.newValue,
                delta: c.delta || 0,
                deltaPct: c.deltaPct || 0,
              };
            }
            return acc;
          }, {} as Record<string, { oldValue: number; newValue: number; delta: number; deltaPct: number }>),
        },
        auditRecords: session.auditTrail.getAllRecords(),
      });

      const markdown = EvidencePackGenerator.formatToMarkdown(pack);
      return NextResponse.json({
        success: true,
        pack,
        markdown,
      });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.error("V3 Models API Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal error" },
      { status: 500 }
    );
  }
}
