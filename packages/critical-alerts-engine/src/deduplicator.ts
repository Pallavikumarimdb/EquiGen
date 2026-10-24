import { createHash } from "node:crypto";

export interface EventHashInput {
  exchange: string;
  scripCode?: string;
  headline: string;
  filingTime: Date | string;
  attachmentUrl?: string;
}

/**
 * Computes a deterministic SHA-256 hash for deduplicating exchange announcements.
 */
export function generateAnnouncementHash(input: EventHashInput): string {
  const normTime =
    input.filingTime instanceof Date
      ? input.filingTime.toISOString()
      : String(input.filingTime);

  const cleanHeadline = (input.headline || "").trim().toLowerCase();
  const cleanCode = (input.scripCode || "").trim().toUpperCase();
  const cleanExchange = (input.exchange || "").trim().toUpperCase();
  const cleanUrl = (input.attachmentUrl || "").trim();

  const preimage = `${cleanExchange}:${cleanCode}:${cleanHeadline}:${normTime}:${cleanUrl}`;
  return createHash("sha256").update(preimage).digest("hex");
}

export interface IDeduplicatorStore {
  has(hash: string): Promise<boolean>;
  add(hash: string): Promise<void>;
}

/**
 * In-memory LRU Deduplicator Store (default for standalone or testing)
 */
export class MemoryDeduplicatorStore implements IDeduplicatorStore {
  private seenHashes = new Set<string>();
  private readonly maxEntries: number;

  constructor(maxEntries = 10_000) {
    this.maxEntries = maxEntries;
  }

  async has(hash: string): Promise<boolean> {
    return this.seenHashes.has(hash);
  }

  async add(hash: string): Promise<void> {
    if (this.seenHashes.size >= this.maxEntries) {
      // Evict oldest entries
      const first = this.seenHashes.values().next().value;
      if (first) this.seenHashes.delete(first);
    }
    this.seenHashes.add(hash);
  }
}
