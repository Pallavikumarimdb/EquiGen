/**
 * Real-Time Market Event Emitter — planv1.md (W3-7)
 *
 * In-memory pub/sub event bus dispatching new corporate filings and critical alerts
 * to connected SSE streams. Keeps an in-memory buffer of recent events for instant replay.
 */

import { EventEmitter } from "node:events";
import type { ProcessedMarketEvent } from "./types";

export interface StreamMarketEventPayload {
  event: ProcessedMarketEvent;
  isCritical: boolean;
  emittedAt: string;
}

class MarketEventBus extends EventEmitter {
  private recentHistory: StreamMarketEventPayload[] = [];
  private readonly maxHistory = 100;

  constructor() {
    super();
    this.setMaxListeners(200);
  }

  /**
   * Broadcasts a new market event to all active SSE subscribers.
   */
  emitEvent(event: ProcessedMarketEvent): void {
    const payload: StreamMarketEventPayload = {
      event,
      isCritical: event.isCritical,
      emittedAt: new Date().toISOString(),
    };

    this.recentHistory.unshift(payload);
    if (this.recentHistory.length > this.maxHistory) {
      this.recentHistory.pop();
    }

    this.emit("event", payload);
  }

  /**
   * Returns recent events buffered in memory since a given ISO timestamp or event ID.
   */
  getRecentEvents(options?: {
    sinceTime?: Date;
    sinceId?: string;
    criticalOnly?: boolean;
    ticker?: string;
  }): StreamMarketEventPayload[] {
    let filtered = this.recentHistory;

    if (options?.criticalOnly) {
      filtered = filtered.filter((p) => p.isCritical);
    }

    if (options?.ticker) {
      const target = options.ticker.toUpperCase();
      filtered = filtered.filter((p) => p.event.ticker.toUpperCase() === target);
    }

    if (options?.sinceTime) {
      const t = options.sinceTime.getTime();
      filtered = filtered.filter((p) => new Date(p.emittedAt).getTime() > t);
    }

    if (options?.sinceId) {
      const idx = filtered.findIndex((p) => p.event.id === options.sinceId);
      if (idx !== -1) {
        filtered = filtered.slice(0, idx);
      }
    }

    return filtered;
  }
}

// Global singleton instance
export const marketEventBus = new MarketEventBus();
