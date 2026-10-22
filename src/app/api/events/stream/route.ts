import { NextRequest } from "next/server";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import {
  marketEventBus,
  type StreamMarketEventPayload,
} from "@/lib/events/event-emitter";

/**
 * GET /api/events/stream
 *
 * Real-time Server-Sent Events (SSE) stream for corporate filings and critical alerts (W3-7).
 * Connects research desktops directly to incoming exchange announcements within ~3 minutes.
 * Supports:
 * - `Last-Event-ID` header or `?sinceTime=` for replay on client reconnection.
 * - Heartbeat keepalive every 15s.
 * - Tenant authentication and abort cleanup.
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const url = req.nextUrl;
  const criticalOnly = url.searchParams.get("criticalOnly") === "true";
  const ticker = url.searchParams.get("ticker") || undefined;
  const lastEventId = req.headers.get("last-event-id") || url.searchParams.get("sinceId") || undefined;

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();

      // 1. Initial connection payload
      const initial = `event: connected\ndata: ${JSON.stringify({
        orgId: session.orgId,
        connectedAt: new Date().toISOString(),
        criticalOnly,
        ticker,
      })}\n\n`;
      controller.enqueue(encoder.encode(initial));

      // 2. Replay buffered events from memory bus if reconnecting
      const buffered = marketEventBus.getRecentEvents({
        sinceId: lastEventId,
        criticalOnly,
        ticker,
      });

      for (const item of buffered) {
        const payload = `id: ${item.event.id}\nevent: market_event\ndata: ${JSON.stringify(item.event)}\n\n`;
        controller.enqueue(encoder.encode(payload));
      }

      // 3. Subscribe to real-time events
      const listener = (payload: StreamMarketEventPayload) => {
        if (criticalOnly && !payload.isCritical) return;
        if (ticker && payload.event.ticker.toUpperCase() !== ticker.toUpperCase()) return;

        try {
          const sseMsg = `id: ${payload.event.id}\nevent: market_event\ndata: ${JSON.stringify(payload.event)}\n\n`;
          controller.enqueue(encoder.encode(sseMsg));
        } catch (err: unknown) {
          console.warn("[SSE Stream] Enqueue error:", err);
        }
      };

      marketEventBus.on("event", listener);

      // 4. Heartbeat keepalive ping
      const heartbeatInterval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: heartbeat ${new Date().toISOString()}\n\n`));
        } catch {
          clearInterval(heartbeatInterval);
        }
      }, 15000);

      // 5. Cleanup on abort
      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeatInterval);
        marketEventBus.off("event", listener);
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
