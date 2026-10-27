import { NextRequest, NextResponse } from "next/server";
import { ModelSessionManager } from "@/lib/v3/model-session";
import { ResultsFilingExtractor, ReconciliationEngine } from "@equigen/results-pipeline";
import { ProposalGenerator } from "@equigen/proposal-agent";
import { ExcelModelExporter } from "@equigen/model-engine";
import { EvidencePackGenerator } from "@equigen/evidence-pack";
import ExcelJS from "exceljs";

// Helper to create a sample analyst financial model buffer if none uploaded
// Profiles for sample analyst financial model buffers
const COMPANY_PROFILES: Record<
  string,
  {
    rev23: number;
    rev24: number;
    growth: number[];
    ebitdaMargin: number[];
    shares: number;
    multiple: number;
    qFiling: { rev: number; ebitda: number; pat: number; eps: number };
    qEstimates: { rev: number; ebitda: number };
  }
> = {
  BHARTIARTL: {
    rev23: 139145,
    rev24: 149982,
    growth: [0.10, 0.12, 0.14, 0.13],
    ebitdaMargin: [0.505, 0.518, 0.525, 0.530],
    shares: 597,
    multiple: 14,
    qFiling: { rev: 45184, ebitda: 23800, pat: 4159, eps: 7.12 },
    qEstimates: { rev: 43800, ebitda: 22600 },
  },
  TCS: {
    rev23: 225458,
    rev24: 240893,
    growth: [0.10, 0.12, 0.14, 0.13],
    ebitdaMargin: [0.250, 0.260, 0.260, 0.270],
    shares: 365,
    multiple: 20,
    qFiling: { rev: 64259, ebitda: 17350, pat: 11909, eps: 32.8 },
    qEstimates: { rev: 63000, ebitda: 16500 },
  },
  INFY: {
    rev23: 146767,
    rev24: 153670,
    growth: [0.08, 0.09, 0.11, 0.10],
    ebitdaMargin: [0.240, 0.245, 0.250, 0.255],
    shares: 415,
    multiple: 22,
    qFiling: { rev: 40986, ebitda: 10250, pat: 6506, eps: 15.7 },
    qEstimates: { rev: 39800, ebitda: 9800 },
  },
  RELIANCE: {
    rev23: 899041,
    rev24: 962820,
    growth: [0.10, 0.12, 0.15, 0.14],
    ebitdaMargin: [0.178, 0.185, 0.190, 0.195],
    shares: 1353,
    multiple: 9,
    qFiling: { rev: 254623, ebitda: 45885, pat: 19101, eps: 14.12 },
    qEstimates: { rev: 248000, ebitda: 44200 },
  },
};

// Helper to create a sample analyst financial model buffer tailored to company
async function generateSampleModelBuffer(ticker: string, _companyName: string): Promise<Buffer> {
  const cleanTicker = ticker.trim().toUpperCase();
  const profile = COMPANY_PROFILES[cleanTicker] || COMPANY_PROFILES.RELIANCE;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Model");

  // Period Headers
  sheet.addRow(["Line Item", "Code", "FY23A", "FY24A", "FY25E", "FY26E"]);

  // Drivers: Revenue Growth Rate
  sheet.addRow(["Revenue Growth", "rev_growth", ...profile.growth]);

  // Actuals & Forecast Revenue
  const revRow = sheet.addRow(["Revenue", "revenue", profile.rev23, profile.rev24, "", ""]);
  revRow.getCell(5).value = {
    formula: "D3*(1+E2)",
    result: Math.round(profile.rev24 * (1 + profile.growth[2])),
  };
  revRow.getCell(6).value = {
    formula: "E3*(1+F2)",
    result: Math.round(profile.rev24 * (1 + profile.growth[2]) * (1 + profile.growth[3])),
  };

  // Drivers: EBITDA Margin
  sheet.addRow(["EBITDA Margin", "ebitda_margin", ...profile.ebitdaMargin]);

  // EBITDA
  const ebitda23 = Math.round(profile.rev23 * profile.ebitdaMargin[0]);
  const ebitda24 = Math.round(profile.rev24 * profile.ebitdaMargin[1]);
  const ebitda25 = Math.round(profile.rev24 * (1 + profile.growth[2]) * profile.ebitdaMargin[2]);
  const ebitda26 = Math.round(
    profile.rev24 * (1 + profile.growth[2]) * (1 + profile.growth[3]) * profile.ebitdaMargin[3]
  );

  const ebitdaRow = sheet.addRow(["EBITDA", "ebitda", ebitda23, ebitda24, "", ""]);
  ebitdaRow.getCell(5).value = { formula: "E3*E4", result: ebitda25 };
  ebitdaRow.getCell(6).value = { formula: "F3*F4", result: ebitda26 };

  // Diluted Shares (Cr)
  sheet.addRow([
    "Shares Diluted",
    "shares_cr",
    profile.shares,
    profile.shares,
    profile.shares,
    profile.shares,
  ]);

  // Target Price / Fair Value Output (EV/EBITDA multiple - Net Debt / Shares)
  const tp26 = Math.round(((ebitda26 * profile.multiple) / profile.shares) * 10) / 10;
  const tpRow = sheet.addRow(["Target Price", "target_price", "", "", "", ""]);
  tpRow.getCell(6).value = {
    formula: `(F5*${profile.multiple})/F6`,
    result: tp26,
  };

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
      const cleanTicker = session.ticker.trim().toUpperCase();
      const profile = COMPANY_PROFILES[cleanTicker] || COMPANY_PROFILES.RELIANCE;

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
          { lineItem: "Revenue from Operations", value: profile.qFiling.rev },
          { lineItem: "Operating Profit / EBITDA", value: profile.qFiling.ebitda },
          { lineItem: "Net Profit for the period (PAT)", value: profile.qFiling.pat },
          { lineItem: "Diluted Earnings per Share (in ₹)", value: profile.qFiling.eps },
        ],
      };

      const event = ResultsFilingExtractor.extractFromFiling(sampleFiling);
      session.event = event;

      // Deterministic reconciliation
      const reconciliation = ReconciliationEngine.reconcile(event, [
        {
          field: "revenue",
          label: "Revenue",
          estimateValueCr: profile.qEstimates.rev,
          basis: "consolidated",
          period: "Q2 FY26",
        },
        {
          field: "operatingProfit",
          label: "EBITDA",
          estimateValueCr: profile.qEstimates.ebitda,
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
