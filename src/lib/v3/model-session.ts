/**
 * EquiGen V3: Server-side Model Session Manager
 * Orchestrates @equigen/model-engine, @equigen/results-pipeline, @equigen/proposal-agent, and @equigen/evidence-pack
 */

import {
  ExcelModelParser,
  CalculationEngine,
  ModelVersionStore,
  ExcelModelExporter,
  ParsedCell,
  ModelProposal,
} from "@equigen/model-engine";
import {
  ResultsFilingExtractor,
  ReconciliationEngine,
  QuarterlyResultsEvent,
  ReconciliationReport,
  ModelEstimateInput,
} from "@equigen/results-pipeline";
import {
  ProposalGenerator,
  ConfirmedDriverCell,
  DriverProposal,
} from "@equigen/proposal-agent";
import {
  AuditTrailService,
  EvidencePackGenerator,
  InstitutionalEvidencePack,
} from "@equigen/evidence-pack";

export interface ModelSessionState {
  id: string;
  tenantId: string;
  ticker: string;
  companyName: string;
  fileName: string;
  originalBuffer: Buffer;
  originalHash: string;
  store: ModelVersionStore;
  cells: Map<string, ParsedCell>;
  activeBranchId: string;
  confirmedDrivers: ConfirmedDriverCell[];
  event?: QuarterlyResultsEvent;
  reconciliation?: ReconciliationReport;
  auditTrail: AuditTrailService;
}

// In-memory global registry of active model sessions (backed by local memory / process)
const sessions = new Map<string, ModelSessionState>();

export class ModelSessionManager {
  public static getSession(id: string): ModelSessionState | undefined {
    return sessions.get(id);
  }

  public static listSessions(): Array<{
    id: string;
    ticker: string;
    companyName: string;
    fileName: string;
    originalHash: string;
    activeBranchId: string;
  }> {
    return Array.from(sessions.values()).map((s) => ({
      id: s.id,
      ticker: s.ticker,
      companyName: s.companyName,
      fileName: s.fileName,
      originalHash: s.originalHash,
      activeBranchId: s.activeBranchId,
    }));
  }

  /**
   * Initializes a session from an uploaded .xlsx buffer
   */
  public static async createSessionFromBuffer(params: {
    tenantId: string;
    ticker: string;
    companyName: string;
    fileName: string;
    buffer: Buffer;
    actor: { id: string; name: string; role: "analyst" | "reviewer" | "admin" };
  }): Promise<ModelSessionState> {
    const parser = new ExcelModelParser();
    const { result, cells } = await parser.parseWorkbook(params.buffer, params.fileName);

    const store = new ModelVersionStore(cells, result.contentHash);
    const branch = store.createBranch("q2_quarterly_update");
    const auditTrail = new AuditTrailService();

    // Log model ingestion
    auditTrail.logAction({
      tenantId: params.tenantId,
      modelId: params.ticker,
      action: "model_ingested",
      actor: params.actor,
      payload: {
        fileName: params.fileName,
        contentHash: result.contentHash,
        totalCells: result.totalCells,
        formulaCells: result.formulaCells,
        driverCells: result.driverCells,
      },
    });

    // Extract default confirmed drivers
    const confirmedDrivers: ConfirmedDriverCell[] = [];
    for (const [addr, cell] of cells.entries()) {
      if (cell.role === "driver") {
        let cat: ConfirmedDriverCell["category"] = "general_driver";
        const lowerLabel = (cell.label || "").toLowerCase();
        if (lowerLabel.includes("growth") || lowerLabel.includes("revenue")) cat = "revenue_growth";
        else if (lowerLabel.includes("margin") || lowerLabel.includes("ebitda")) cat = "ebitda_margin";
        else if (lowerLabel.includes("tax")) cat = "tax_rate";
        else if (lowerLabel.includes("capex")) cat = "capex_ratio";
        else if (lowerLabel.includes("days") || lowerLabel.includes("cycle")) cat = "working_capital_days";
        else if (lowerLabel.includes("interest") || lowerLabel.includes("cost of debt")) cat = "cost_of_debt";

        confirmedDrivers.push({
          address: cell.address,
          fullAddress: addr,
          sheet: cell.sheet,
          label: cell.label || cell.address,
          category: cat,
          currentValue: typeof cell.value === "number" ? cell.value : 0,
          period: cell.period || "FY25E",
          isConfirmed: true,
        });
      }
    }

    const sessionId = `session_${params.ticker.toLowerCase()}_${Date.now()}`;
    const session: ModelSessionState = {
      id: sessionId,
      tenantId: params.tenantId,
      ticker: params.ticker,
      companyName: params.companyName,
      fileName: params.fileName,
      originalBuffer: params.buffer,
      originalHash: result.contentHash,
      store,
      cells,
      activeBranchId: branch.id,
      confirmedDrivers,
      auditTrail,
    };

    sessions.set(sessionId, session);
    return session;
  }
}
