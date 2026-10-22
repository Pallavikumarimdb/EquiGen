/**
 * Institutional Pipeline Decision Logger & Observability Engine — planv1.md (Week 11: Task W11-3)
 *
 * Provides auditable, structured logs for every deterministic pipeline decision:
 * - Why an event was routed to Priority vs Digest lane
 * - Why an extraction chunk was accepted, degraded, or rejected
 * - Why a compliance gate passed or blocked distribution
 * - North-star metric latency tracking (time from exchange filing to analyst note)
 */

export type PipelineStage =
  | "event_ingestion"
  | "relevance_scoring"
  | "results_extraction"
  | "variance_calc"
  | "what_if_rerun"
  | "compliance_gate"
  | "thesis_evaluation"
  | "excel_roundtrip";

export type DecisionVerdict =
  | "accepted"
  | "routed_priority"
  | "routed_digest"
  | "degraded"
  | "blocked"
  | "approved";

export interface DecisionLogEntry {
  id: string;
  timestamp: string;
  orgId?: string;
  ticker?: string;
  stage: PipelineStage;
  verdict: DecisionVerdict;
  reason: string;
  factors?: string[];
  latencyMs?: number;
  provenance?: string;
  metadata?: Record<string, unknown>;
}

class PipelineDecisionLogger {
  private readonly maxEntries = 500;
  private ringBuffer: DecisionLogEntry[] = [];

  /**
   * Records a structured pipeline decision.
   */
  public logDecision(entry: Omit<DecisionLogEntry, "id" | "timestamp">): DecisionLogEntry {
    const fullEntry: DecisionLogEntry = {
      id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };

    this.ringBuffer.unshift(fullEntry);
    if (this.ringBuffer.length > this.maxEntries) {
      this.ringBuffer.pop();
    }

    // Structured stdout for log aggregation (Datadog / CloudWatch / Pino)
    if (process.env.NODE_ENV !== "test") {
      console.log(
        `[DecisionLogger][${fullEntry.stage.toUpperCase()}] ${fullEntry.verdict.toUpperCase()}: ${fullEntry.reason}`,
        fullEntry.ticker ? `(Ticker: ${fullEntry.ticker})` : ""
      );
    }

    return fullEntry;
  }

  /**
   * Retrieves recent decisions filtered by stage or ticker.
   */
  public getDecisions(filter?: {
    stage?: PipelineStage;
    ticker?: string;
    orgId?: string;
    limit?: number;
  }): DecisionLogEntry[] {
    let result = [...this.ringBuffer];
    if (filter?.stage) {
      result = result.filter((e) => e.stage === filter.stage);
    }
    if (filter?.ticker) {
      result = result.filter((e) => e.ticker?.toUpperCase() === filter.ticker?.toUpperCase());
    }
    if (filter?.orgId) {
      result = result.filter((e) => e.orgId === filter.orgId);
    }
    return result.slice(0, filter?.limit || 50);
  }

  /**
   * Clears the log buffer (useful for unit testing).
   */
  public clear(): void {
    this.ringBuffer = [];
  }
}

export const pipelineDecisionLogger = new PipelineDecisionLogger();
