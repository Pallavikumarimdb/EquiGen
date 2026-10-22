/**
 * Event Poller & Ingestion Service — planv1.md (W2-1, W2-2, W2-5)
 *
 * Coordinates continuous event polling from exchange adapters (BSE/NSE),
 * performs entity resolution by ISIN/scrip code, enforces SHA-256 deduplication,
 * runs deterministic critical event classification, and seeds multi-tenant
 * `EventState` records for covering organizations.
 */

import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { BseAnnouncementsAdapter } from "./bse-announcements-adapter";
import { marketEventBus } from "./event-emitter";
import {
  PILOT_COMPANIES,
  classifyCriticalEvent,
  generateEventHash,
  resolveCompany,
} from "./registry";
import type {
  EventSource,
  IngestionResult,
  ProcessedMarketEvent,
  RawExchangeAnnouncement,
} from "./types";

export class EventPollerService {
  private sources: EventSource[];

  constructor(sources?: EventSource[]) {
    this.sources = sources && sources.length > 0
      ? sources
      : [new BseAnnouncementsAdapter()];
  }

  /**
   * Runs a complete polling and ingestion cycle across all configured sources.
   * By default, targets the 10 pilot companies.
   */
  async runIngestionCycle(options?: {
    scripCodes?: string[];
    since?: Date;
    limit?: number;
  }): Promise<IngestionResult> {
    const scripCodes = options?.scripCodes || PILOT_COMPANIES.map((c) => c.bseCode);
    const result: IngestionResult = {
      totalFetched: 0,
      newEvents: 0,
      duplicateEvents: 0,
      criticalEvents: 0,
      errors: [],
    };

    for (const source of this.sources) {
      try {
        const announcements = await source.fetchRecentAnnouncements({
          scripCodes,
          since: options?.since,
          limit: options?.limit || 50,
        });

        result.totalFetched += announcements.length;

        for (const raw of announcements) {
          try {
            const processed = this.processAnnouncement(raw);
            const isNew = await this.persistMarketEvent(processed);

            if (isNew) {
              result.newEvents++;
              if (processed.isCritical) {
                result.criticalEvents++;
              }
            } else {
              result.duplicateEvents++;
            }
          } catch (itemErr: unknown) {
            const errStr = itemErr instanceof Error ? itemErr.message : String(itemErr);
            result.errors.push(`Failed to ingest announcement ${raw.id}: ${errStr}`);
          }
        }
      } catch (srcErr: unknown) {
        const srcStr = srcErr instanceof Error ? srcErr.message : String(srcErr);
        result.errors.push(`Source ${source.name} failed: ${srcStr}`);
      }
    }

    return result;
  }

  /**
   * Normalizes a raw exchange announcement into a clean `ProcessedMarketEvent`.
   */
  public processAnnouncement(raw: RawExchangeAnnouncement): ProcessedMarketEvent {
    // 1. Entity resolution
    const resolved = resolveCompany({
      bseCode: raw.scripCode,
      companyName: raw.companyName,
    });

    const ticker = resolved?.ticker || raw.scripCode;
    const isin = resolved?.isin || `UNKNOWN_${raw.scripCode}`;
    const nseCode = resolved?.nseCode;
    const companyName = resolved?.companyName || raw.companyName;

    // 2. Deterministic hash
    const hash = generateEventHash({
      exchange: raw.exchange,
      scripCode: raw.scripCode,
      headline: raw.headline,
      filingTime: raw.filingTime,
      attachmentUrl: raw.attachmentUrl,
    });

    // 3. Deterministic critical event classification (W3-5 rule)
    const classification = classifyCriticalEvent(
      raw.headline,
      raw.category,
      raw.description,
    );

    const filingTime = new Date(raw.filingTime);
    const validFilingTime = isNaN(filingTime.getTime()) ? new Date() : filingTime;

    return {
      id: raw.id,
      exchange: raw.exchange,
      eventSourceId: raw.id,
      ticker,
      bseCode: raw.scripCode,
      nseCode,
      isin,
      companyName,
      headline: raw.headline,
      category: raw.category,
      description: raw.description,
      pdfUrl: raw.attachmentUrl,
      filingTime: validFilingTime,
      detectedTime: new Date(),
      isCritical: classification.isCritical,
      criticalCategory: classification.category,
      verified: true,
      source: "exchange_filing",
      hash,
      rawPayload: (raw.raw as Record<string, unknown>) || undefined,
    };
  }

  /**
   * Persists a processed event into PostgreSQL.
   * Returns true if newly created, false if duplicate (already exists by hash).
   */
  private async persistMarketEvent(event: ProcessedMarketEvent): Promise<boolean> {
    // Check if event already exists by unique hash
    const existing = await prisma.marketEvent.findUnique({
      where: { hash: event.hash },
    });

    if (existing) {
      return false;
    }

    // Insert new MarketEvent
    const created = await prisma.marketEvent.create({
      data: {
        exchange: event.exchange,
        eventSourceId: event.eventSourceId,
        ticker: event.ticker,
        bseCode: event.bseCode,
        nseCode: event.nseCode,
        isin: event.isin,
        companyName: event.companyName,
        headline: event.headline,
        category: event.category,
        description: event.description,
        pdfUrl: event.pdfUrl,
        filingTime: event.filingTime,
        detectedTime: event.detectedTime,
        isCritical: event.isCritical,
        criticalCategory: event.criticalCategory,
        verified: event.verified,
        source: event.source,
        hash: event.hash,
        rawPayload: event.rawPayload as Prisma.InputJsonValue,
      },
    });

    // Seed EventState for active organizations tracking this company
    await this.seedTenantEventStates(created);

    // Emit live to connected SSE streams
    marketEventBus.emitEvent(event);

    return true;
  }

  /**
   * Seeds `EventState` rows for all tenant organizations covering this company.
   * If no specific coverage is set yet, seeds for the default or active organizations.
   */
  private async seedTenantEventStates(marketEvent: {
    id: string;
    ticker: string | null;
    isin: string | null;
  }): Promise<void> {
    try {
      if (!marketEvent.ticker && !marketEvent.isin) return;

      // Find all CoverageCompany entries for this ticker or isin
      const coveredRows = await prisma.coverageCompany.findMany({
        where: {
          OR: [
            marketEvent.ticker ? { ticker: marketEvent.ticker } : {},
            marketEvent.isin ? { isin: marketEvent.isin } : {},
          ],
          isActive: true,
        },
      });

      if (coveredRows.length > 0) {
        for (const cov of coveredRows) {
          await prisma.eventState.upsert({
            where: {
              orgId_eventId: {
                orgId: cov.orgId,
                eventId: marketEvent.id,
              },
            },
            create: {
              orgId: cov.orgId,
              eventId: marketEvent.id,
              coverageCompanyId: cov.id,
              isDismissed: false,
            },
            update: {},
          });
        }
      } else {
        // Fallback: If no explicit CoverageCompany rows exist yet in the database,
        // attach to all organizations so analysts don't miss incoming pilot alerts
        const orgs = await prisma.organization.findMany({
          select: { id: true },
          take: 50,
        });

        for (const org of orgs) {
          await prisma.eventState.upsert({
            where: {
              orgId_eventId: {
                orgId: org.id,
                eventId: marketEvent.id,
              },
            },
            create: {
              orgId: org.id,
              eventId: marketEvent.id,
              isDismissed: false,
            },
            update: {},
          });
        }
      }
    } catch (err: unknown) {
      console.warn("[EventPoller] seedTenantEventStates non-fatal warning:", err);
    }
  }
}
