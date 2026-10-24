import {
  IAlertSource,
  INotificationSink,
  CoverageFilter,
  AlertNotification,
  ProcessedAlertEvent,
} from "./types.js";
import { classifyAnnouncement } from "./classifier.js";
import { scoreEventRelevance } from "./relevance.js";
import {
  generateAnnouncementHash,
  IDeduplicatorStore,
  MemoryDeduplicatorStore,
} from "./deduplicator.js";
import { formatAlertMessage } from "./sinks/sink-interface.js";
import { BseAnnouncementsSource } from "./adapters/bse-adapter.js";

export interface EngineConfig {
  sources?: IAlertSource[];
  sinks?: INotificationSink[];
  deduplicator?: IDeduplicatorStore;
  /** Analyst target coverage filter: restrict alerts to companies being modeled */
  filter?: CoverageFilter;
  /** Polling interval in ms when running in daemon mode (default: 60,000 ms) */
  pollIntervalMs?: number;
}

/**
 * Unified Critical Alerts Engine:
 * Reusable, standalone, and decoupled from EquiGen's web UI.
 * Can be embedded directly or deployed as a standalone microservice daemon.
 */
export class CriticalAlertsEngine {
  private sources: IAlertSource[];
  private sinks: INotificationSink[];
  private deduplicator: IDeduplicatorStore;
  private filter: CoverageFilter;
  private pollIntervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private isPolling = false;

  constructor(config: EngineConfig = {}) {
    this.sources = config.sources && config.sources.length > 0
      ? config.sources
      : [new BseAnnouncementsSource()];

    this.sinks = config.sinks || [];
    this.deduplicator = config.deduplicator || new MemoryDeduplicatorStore();
    this.filter = config.filter || { criticalOnly: true, minRelevanceScore: 50 };
    this.pollIntervalMs = config.pollIntervalMs || 60_000;
  }

  /**
   * Registers a delivery sink (WhatsApp, Telegram, Dashboard SSE, Webhook)
   */
  public registerSink(sink: INotificationSink): this {
    this.sinks.push(sink);
    return this;
  }

  /**
   * Updates the analyst coverage filter dynamically (e.g. when analyst opens a new model)
   */
  public setCoverageFilter(filter: CoverageFilter): void {
    this.filter = { ...this.filter, ...filter };
  }

  /**
   * Runs a single polling, classification, deduplication, and dispatch cycle.
   */
  public async pollAndDispatch(): Promise<{
    fetched: number;
    dispatched: number;
    events: ProcessedAlertEvent[];
  }> {
    if (this.isPolling) {
      return { fetched: 0, dispatched: 0, events: [] };
    }
    this.isPolling = true;

    const dispatchedAlerts: ProcessedAlertEvent[] = [];
    let totalFetched = 0;

    try {
      for (const source of this.sources) {
        try {
          const rawAnnouncements = await source.fetchAnnouncements(this.filter);
          totalFetched += rawAnnouncements.length;

          for (const raw of rawAnnouncements) {
            // 1. Deduplication check
            const hash = generateAnnouncementHash({
              exchange: raw.exchange,
              scripCode: raw.scripCode,
              headline: raw.headline,
              filingTime: raw.filingTime,
              attachmentUrl: raw.attachmentUrl,
            });

            if (await this.deduplicator.has(hash)) {
              continue; // Already processed
            }

            // 2. Deterministic Classification
            const classification = classifyAnnouncement(
              raw.headline,
              raw.category,
              raw.description
            );

            // If analyst requested critical-only, drop routine filings
            if (this.filter.criticalOnly && !classification.isCritical) {
              await this.deduplicator.add(hash);
              continue;
            }

            // If specific critical categories requested
            if (
              this.filter.allowedCategories &&
              this.filter.allowedCategories.length > 0 &&
              classification.category &&
              !this.filter.allowedCategories.includes(classification.category)
            ) {
              await this.deduplicator.add(hash);
              continue;
            }

            // 3. Check if company is in analyst's active coverage list
            const targetTickers = this.filter.tickers?.map((t) => t.toUpperCase()) || [];
            const isCovered =
              targetTickers.length === 0 ||
              targetTickers.some(
                (t) =>
                  raw.companyName.toUpperCase().includes(t) ||
                  raw.headline.toUpperCase().includes(t) ||
                  (raw.scripCode && this.filter.bseCodes?.includes(raw.scripCode))
              );

            // 4. Institutional Relevance Scoring
            const relevance = scoreEventRelevance({
              category: classification.category,
              headline: raw.headline,
              isCoveredCompany: isCovered,
              hasAttachmentPdf: Boolean(raw.attachmentUrl),
              sourceTier: raw.exchange === "MEDIA" ? "tier_3_media" : "tier_1_exchange",
            });

            const minScore = this.filter.minRelevanceScore ?? 40;
            if (relevance.score < minScore) {
              await this.deduplicator.add(hash);
              continue;
            }

            // 5. Construct Processed Event
            const ticker = targetTickers.find((t) =>
              raw.companyName.toUpperCase().includes(t)
            ) || raw.scripCode || "EQUITY";

            const processedEvent: ProcessedAlertEvent = {
              id: raw.id,
              hash,
              exchange: raw.exchange,
              ticker,
              companyName: raw.companyName,
              bseCode: raw.scripCode,
              headline: raw.headline,
              category: raw.category || "Corporate Disclosure",
              description: raw.description,
              pdfUrl: raw.attachmentUrl,
              filingTime: new Date(raw.filingTime),
              detectedTime: new Date(),
              isCritical: classification.isCritical,
              criticalCategory: classification.category,
              severity: classification.severity,
              ruleName: classification.ruleName,
              relevanceScore: relevance.score,
              lane: relevance.lane,
              sourceTier: raw.exchange === "MEDIA" ? "tier_3_media" : "tier_1_exchange",
              isCoveredCompany: isCovered,
              rawPayload: (raw.raw as Record<string, unknown>) || undefined,
            };

            // 6. Format Notification
            const notificationBase = {
              alertId: processedEvent.id,
              ticker: processedEvent.ticker,
              companyName: processedEvent.companyName,
              headline: processedEvent.headline,
              category: processedEvent.category,
              criticalCategory: processedEvent.criticalCategory,
              severity: processedEvent.severity,
              summary: classification.reason || processedEvent.headline,
              filingTime: processedEvent.filingTime.toISOString(),
              pdfUrl: processedEvent.pdfUrl,
              exchange: processedEvent.exchange,
              relevanceScore: processedEvent.relevanceScore,
            };

            const notification: AlertNotification = {
              ...notificationBase,
              formattedMessage: formatAlertMessage(notificationBase),
            };

            // 7. Dispatch to All Configured Sinks (WhatsApp, Telegram, SSE, etc.)
            for (const sink of this.sinks) {
              try {
                await sink.dispatch(notification);
              } catch (sinkErr) {
                console.error(`[CriticalAlertsEngine] Sink '${sink.name}' failed:`, sinkErr);
              }
            }

            // Mark hash as processed
            await this.deduplicator.add(hash);
            dispatchedAlerts.push(processedEvent);
          }
        } catch (sourceErr) {
          console.error(`[CriticalAlertsEngine] Source '${source.name}' error:`, sourceErr);
        }
      }
    } finally {
      this.isPolling = false;
    }

    return {
      fetched: totalFetched,
      dispatched: dispatchedAlerts.length,
      events: dispatchedAlerts,
    };
  }

  /**
   * Starts a standing background daemon polling loop.
   */
  public start(): void {
    if (this.timer) return;
    console.log(`[CriticalAlertsEngine] Starting daemon (interval: ${this.pollIntervalMs}ms)...`);
    this.pollAndDispatch();
    this.timer = setInterval(() => {
      this.pollAndDispatch();
    }, this.pollIntervalMs);
  }

  /**
   * Stops the standing background daemon.
   */
  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.log("[CriticalAlertsEngine] Daemon stopped.");
    }
  }
}
