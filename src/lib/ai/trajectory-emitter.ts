/**
 * Trajectory Emitter — Bounded Pub/Sub Event Bus for SSE Streaming.
 *
 * Prevents unbounded memory growth under high production load by capping both
 * per-plan event buffers (MAX_EVENTS_PER_PLAN) and total cached plans
 * (MAX_CACHED_PLANS) with TTL expiration. Also exposes an external transport
 * hook for multi-instance pub/sub (e.g. Redis / Postgres LISTEN-NOTIFY).
 */

import { EventEmitter } from "events";
import { TrajectoryEvent, TrajectoryEventType } from "@/types/plan4";
import { prisma } from "@/lib/db";

class TrajectoryEventEmitter extends EventEmitter {}

export const MAX_EVENTS_PER_PLAN = 300;
export const MAX_CACHED_PLANS = 500;
export const PLAN_HISTORY_TTL_MS = 30 * 60_000; // 30 minutes

interface CachedPlanHistory {
  events: TrajectoryEvent[];
  updatedAt: number;
}

export interface ExternalTrajectoryTransport {
  publish: (planId: string, event: TrajectoryEvent) => Promise<void> | void;
}

const globalEmitter = new TrajectoryEventEmitter();
globalEmitter.setMaxListeners(200);
const eventHistoryCache = new Map<string, CachedPlanHistory>();
let externalTransport: ExternalTrajectoryTransport | null = null;
let lastSweepAt = Date.now();

function sweepHistoryCache(now: number): void {
  if (now - lastSweepAt >= 60_000) {
    lastSweepAt = now;
    for (const [key, entry] of eventHistoryCache) {
      if (now - entry.updatedAt > PLAN_HISTORY_TTL_MS) {
        eventHistoryCache.delete(key);
      }
    }
  }

  while (eventHistoryCache.size > MAX_CACHED_PLANS) {
    const oldestKey = eventHistoryCache.keys().next().value;
    if (!oldestKey) break;
    eventHistoryCache.delete(oldestKey);
  }
}

export class TrajectoryBus {
  setExternalTransport(transport: ExternalTrajectoryTransport | null): void {
    externalTransport = transport;
  }

  /**
   * Emits a trajectory event to all connected SSE clients for a planId.
   */
  emitEvent(
    planId: string,
    eventType: TrajectoryEventType,
    data: Record<string, unknown>,
    milestoneRef?: string,
  ): TrajectoryEvent {
    const now = Date.now();
    const event: TrajectoryEvent = {
      eventType,
      timestamp: new Date(now).toISOString(),
      planId,
      milestoneRef,
      data,
    };

    const existing = eventHistoryCache.get(planId);
    const events = existing ? existing.events : [];
    if (events.length >= MAX_EVENTS_PER_PLAN) events.shift();
    events.push(event);

    // Refresh insertion order for LRU eviction
    if (existing) eventHistoryCache.delete(planId);
    eventHistoryCache.set(planId, { events, updatedAt: now });
    sweepHistoryCache(now);

    globalEmitter.emit(`trajectory:${planId}`, event);
    if (externalTransport) {
      Promise.resolve(externalTransport.publish(planId, event)).catch((err) => {
        console.warn("[TrajectoryBus] External transport publish failed:", err);
      });
    }
    return event;
  }

  getHistory(planId: string): TrajectoryEvent[] {
    const entry = eventHistoryCache.get(planId);
    if (!entry) return [];
    if (Date.now() - entry.updatedAt > PLAN_HISTORY_TTL_MS) {
      eventHistoryCache.delete(planId);
      return [];
    }
    return entry.events;
  }

  getCacheSize(): number {
    return eventHistoryCache.size;
  }

  clearCache(): void {
    eventHistoryCache.clear();
  }

  clearPlanHistory(planId: string): void {
    eventHistoryCache.delete(planId);
  }

  /**
   * Subscribes a listener callback to trajectory events for a given planId.
   * Returns an unsubscribe cleanup function.
   */
  subscribe(planId: string, listener: (event: TrajectoryEvent) => void): () => void {
    const channel = `trajectory:${planId}`;
    globalEmitter.on(channel, listener);
    return () => {
      globalEmitter.off(channel, listener);
    };
  }

  /**
   * Records a steering event in DB and emits a `steering_applied` event to the trajectory stream.
   */
  async recordSteeringEvent(
    planId: string,
    eventType: string,
    actorId: string,
    payload?: Record<string, unknown>,
  ): Promise<void> {
    this.emitEvent(planId, "steering_applied", {
      eventType,
      actorId,
      payload,
    });

    try {
      const planExists = await prisma.researchPlan.findUnique({
        where: { id: planId },
        select: { id: true },
      });
      if (!planExists) return;

      await prisma.steeringEvent.create({
        data: {
          planId,
          eventType,
          actorId,
          payload: (payload as object) ?? undefined,
        },
      });
    } catch (err) {
      console.warn("[TrajectoryBus] Could not persist steering event to DB:", err);
    }
  }
}

export const trajectoryBus = new TrajectoryBus();
