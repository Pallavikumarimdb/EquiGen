import { INotificationSink, AlertNotification } from "./sink-interface.js";

export type EventBusEmitFn = (event: Record<string, unknown>) => void;

/**
 * EventBusSink:
 * Bridges alerts into EquiGen's internal in-memory event bus or WebSocket/SSE stream
 * so alerts appear in real-time on the analyst's dashboard without refreshing.
 */
export class EventBusSink implements INotificationSink {
  name = "EventBusSink";
  private emitFn: EventBusEmitFn;

  constructor(emitFn: EventBusEmitFn) {
    this.emitFn = emitFn;
  }

  isConfigured(): boolean {
    return typeof this.emitFn === "function";
  }

  async dispatch(alert: AlertNotification): Promise<void> {
    if (!this.isConfigured()) return;

    this.emitFn({
      id: alert.alertId,
      ticker: alert.ticker,
      companyName: alert.companyName,
      headline: alert.headline,
      category: alert.category,
      criticalCategory: alert.criticalCategory,
      severity: alert.severity,
      summary: alert.summary,
      filingTime: alert.filingTime,
      pdfUrl: alert.pdfUrl,
      exchange: alert.exchange,
      isCritical: true,
      relevanceScore: alert.relevanceScore,
    });
  }
}
