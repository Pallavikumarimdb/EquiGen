/**
 * High-Performance Market Data In-Memory Cache with Request Coalescing & SWR.
 *
 * Designed to eliminate exchange rate-limiting and Akamai/Cloudflare IP blocks:
 * 1. Market Hours Aware:
 *    - Trading Hours (09:15 - 15:30 IST, Mon-Fri): 30s fresh TTL, 60s SWR grace window.
 *    - Off-Market Hours (Nights, Weekends, Holidays): 2 hours fresh TTL (prices are static).
 * 2. In-Flight Request Deduplication (Coalescing):
 *    - 20 concurrent requests for "RELIANCE" yield exactly 1 outbound network call.
 * 3. Stale-While-Revalidate (SWR):
 *    - Returns cached quote in 0ms while revalidating in background if within grace window.
 */

export interface CachedQuote {
  ticker: string;
  exchange: "NSE" | "BSE" | string;
  currentPrice: number | null;
  change1D: number | null;
  marketCapCr: number | null;
  trailingPE: number | null;
  priceToBook: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  fetchedAt: string;
  isLiveData: boolean;
  dataSource: string;
}

interface CacheEntry {
  data: CachedQuote;
  cachedAt: number;
  freshUntil: number;
  staleUntil: number;
}

/**
 * Checks if the Indian equity market (NSE/BSE) is actively trading.
 * Trading hours: Monday to Friday, 09:15 to 15:30 IST.
 */
export function isIndianMarketOpen(now: Date = new Date()): boolean {
  try {
    const istFormatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    });
    const parts = istFormatter.formatToParts(now);
    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;

    const weekday = map.weekday;
    if (weekday === "Sat" || weekday === "Sun") return false;

    const hour = parseInt(map.hour, 10);
    const minute = parseInt(map.minute, 10);
    const totalMinutes = hour * 60 + minute;

    const marketOpen = 9 * 60 + 15;  // 09:15 IST
    const marketClose = 15 * 60 + 30; // 15:30 IST

    return totalMinutes >= marketOpen && totalMinutes <= marketClose;
  } catch {
    // Fallback heuristic if Intl fails: default to conservative 60s TTL
    return true;
  }
}

/**
 * Computes dynamic TTLs based on market session state.
 */
export function getMarketTtls(): { freshTtlMs: number; staleTtlMs: number; cacheControlHeader: string } {
  const isOpen = isIndianMarketOpen();
  if (isOpen) {
    // Active trading: 30s fresh, 60s stale grace
    return {
      freshTtlMs: 30_000,
      staleTtlMs: 60_000,
      cacheControlHeader: "public, s-maxage=30, stale-while-revalidate=60",
    };
  } else {
    // Market closed (night/weekend/holiday): quotes are static for hours
    return {
      freshTtlMs: 2 * 60 * 60_000, // 2 hours
      staleTtlMs: 4 * 60 * 60_000, // 4 hours
      cacheControlHeader: "public, s-maxage=7200, stale-while-revalidate=14400",
    };
  }
}

// In-Memory Global Store (preserved across warm serverless Lambdas/Node instances)
const quoteMemoryStore = new Map<string, CacheEntry>();

// In-Flight Promise Registry for Request Coalescing
const inflightPromises = new Map<string, Promise<CachedQuote>>();

const MAX_CACHE_ENTRIES = 1000;
let lastSweepAt = Date.now();
const SWEEP_INTERVAL_MS = 5 * 60_000;

function sweepExpiredEntries(now: number) {
  if (now - lastSweepAt < SWEEP_INTERVAL_MS && quoteMemoryStore.size < MAX_CACHE_ENTRIES) return;
  lastSweepAt = now;

  for (const [key, entry] of quoteMemoryStore.entries()) {
    if (entry.staleUntil <= now) {
      quoteMemoryStore.delete(key);
    }
  }

  // Prevent memory leaks if store exceeds capacity
  if (quoteMemoryStore.size > MAX_CACHE_ENTRIES) {
    const keysToDelete = Array.from(quoteMemoryStore.keys()).slice(0, 200);
    for (const k of keysToDelete) quoteMemoryStore.delete(k);
  }
}

/**
 * Returns a live quote via in-memory cache, in-flight coalescing, or background SWR.
 */
export async function getCachedOrFetchQuote(
  ticker: string,
  preferredExchange: "NSE" | "BSE" | undefined,
  fetcher: () => Promise<CachedQuote>,
  cacheNamespace?: string
): Promise<CachedQuote> {
  const now = Date.now();
  sweepExpiredEntries(now);

  const scope = cacheNamespace || "public";
  const key = `${scope}:${ticker.trim().toUpperCase()}:${preferredExchange || "NSE"}`;
  const cached = quoteMemoryStore.get(key);

  // 1. Fresh Cache Hit
  if (cached && now < cached.freshUntil) {
    return cached.data;
  }

  // 2. Stale Cache Hit with Background SWR Revalidation
  if (cached && now < cached.staleUntil) {
    // If not already revalidating, fire background revalidation
    if (!inflightPromises.has(key)) {
      const revalidationPromise = (async () => {
        try {
          const fresh = await fetcher();
          const { freshTtlMs, staleTtlMs } = getMarketTtls();
          quoteMemoryStore.set(key, {
            data: fresh,
            cachedAt: Date.now(),
            freshUntil: Date.now() + freshTtlMs,
            staleUntil: Date.now() + staleTtlMs,
          });
          return fresh;
        } catch (err) {
          console.warn(`[QuoteCache] Background SWR failed for ${key}:`, err instanceof Error ? err.message : String(err));
          return cached.data;
        } finally {
          inflightPromises.delete(key);
        }
      })();
      inflightPromises.set(key, revalidationPromise);
    }
    // Return stale immediately for 0ms latency to caller
    return cached.data;
  }

  // 3. Cache Miss or Completely Expired: Request Coalescing
  const existingInflight = inflightPromises.get(key);
  if (existingInflight) {
    return existingInflight;
  }

  const fetchPromise = (async () => {
    try {
      const fresh = await fetcher();
      const { freshTtlMs, staleTtlMs } = getMarketTtls();
      quoteMemoryStore.set(key, {
        data: fresh,
        cachedAt: Date.now(),
        freshUntil: Date.now() + freshTtlMs,
        staleUntil: Date.now() + staleTtlMs,
      });
      return fresh;
    } finally {
      inflightPromises.delete(key);
    }
  })();

  inflightPromises.set(key, fetchPromise);
  return fetchPromise;
}

/**
 * Manually invalidates a cached quote (e.g. on explicit user refresh).
 */
export function invalidateQuoteCache(
  ticker: string,
  preferredExchange?: "NSE" | "BSE",
  cacheNamespace?: string
): void {
  const scope = cacheNamespace || "public";
  const key = `${scope}:${ticker.trim().toUpperCase()}:${preferredExchange || "NSE"}`;
  quoteMemoryStore.delete(key);
  inflightPromises.delete(key);
}
