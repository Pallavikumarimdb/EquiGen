/**
 * Pure Cryptographic SHA-256 Chain & Institutional Audit Ledger Utilities
 *
 * Isomorphic (zero `node:crypto` imports so it bundles cleanly in Next.js Client & Server)
 * FIPS 180-4 compliant SHA-256 hashing, chain-link verification, side-by-side revision diffing,
 * and regulatory CSV / JSON cryptographic proof export.
 */

export const GENESIS_CHAIN_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

export type ChangelogEventType =
  | "version_commit"
  | "copilot_patch"
  | "copilot_undo"
  | "manual_edit"
  | "what_if_approval"
  | "version_accept"
  | "version_reject"
  | "rollback"
  | "signoff";

export type ChangelogTriggerType =
  | "filing"
  | "ai_copilot"
  | "manual"
  | "what_if"
  | "consensus"
  | "governance";

export interface ChangelogNote {
  id: string;
  author: string;
  role: string;
  sebiRegNo?: string;
  note: string;
  createdAt: string;
}

export interface ChangelogCellDiff {
  cellId: string;
  metric: string;
  sheet: string;
  oldValue: string;
  newValue: string;
  oldFormula?: string;
  newFormula?: string;
  delta: string;
  isNegative?: boolean;
  reason: string;
  citation?: string;
}

export interface ChangelogChainItem {
  id: string;
  sequenceNumber?: number;
  eventType?: ChangelogEventType;
  versionTag: string;
  date: string;
  isoTimestamp?: string;
  title: string;
  trigger: {
    type: ChangelogTriggerType;
    source: string;
    filingRef?: string;
    exchange?: string;
  };
  actor: {
    name: string;
    role: string;
    sebiRegNo?: string;
  };
  recordHash: string;
  previousHash: string;
  isVerifiedChain: boolean;
  hashVersion?: number;
  changes: ChangelogCellDiff[];
  valuationImpact?: {
    priorTP: string;
    newTP: string;
    deltaPct: string;
    priorWacc?: string;
    newWacc?: string;
  };
  workbookSnapshot?: Record<string, Record<string, { value: string | number; formula?: string }>>;
  notes?: ChangelogNote[];
  evidencePackMarkdown?: string;
}

export interface ChainBreakDetail {
  eventId: string;
  versionTag: string;
  expectedPreviousHash: string;
  actualPreviousHash: string;
  reason: string;
}

export interface ChainVerificationReport {
  isValid: boolean;
  verifiedCount: number;
  totalCount: number;
  hashAlgorithm: "SHA-256";
  headHash: string;
  genesisHash: string;
  brokenLinks: ChainBreakDetail[];
  nodeStatus: Record<string, "verified" | "legacy_seed" | "broken">;
}

export interface RevisionDiffRow {
  cellId: string;
  sheet: string;
  metric: string;
  olderValue: string;
  newerValue: string;
  olderFormula?: string;
  newerFormula?: string;
  delta: string;
  isNegative?: boolean;
  changedInEventIds: string[];
  latestReason: string;
}

// ─── Pure FIPS 180-4 SHA-256 (UTF-8) ───────────────────────────────────────────

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/**
 * Computes a genuine 64-hex-character FIPS 180-4 SHA-256 digest of any UTF-8 string.
 */
export function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h)
    .map((word) => word.toString(16).padStart(8, "0"))
    .join("");
}

/**
 * Canonical JSON stringification with sorted object keys for deterministic hashing.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

/**
 * Computes the deterministic SHA-256 recordHash for a changelog event (`hashVersion: 2`).
 */
export function computeChangelogRecordHash(input: {
  previousHash: string;
  ticker: string;
  versionTag: string;
  eventType: string;
  title: string;
  actorName: string;
  triggerSource: string;
  isoTimestamp: string;
  changes: ChangelogCellDiff[];
  valuationImpact?: ChangelogChainItem["valuationImpact"];
}): string {
  const payload = canonicalJson({
    previousHash: input.previousHash || GENESIS_CHAIN_HASH,
    ticker: input.ticker.toUpperCase(),
    versionTag: input.versionTag,
    eventType: input.eventType,
    title: input.title,
    actorName: input.actorName,
    triggerSource: input.triggerSource,
    isoTimestamp: input.isoTimestamp,
    changes: input.changes,
    valuationImpact: input.valuationImpact || null,
  });
  return sha256HexSync(payload);
}

/**
 * Verifies cryptographic SHA-256 chain continuity across an array of changelog events
 * ordered newest-first (standard UI timeline order).
 */
export function verifyChangelogChain(
  eventsDescending: ChangelogChainItem[],
  ticker?: string
): ChainVerificationReport {
  if (!eventsDescending || eventsDescending.length === 0) {
    return {
      isValid: true,
      verifiedCount: 0,
      totalCount: 0,
      hashAlgorithm: "SHA-256",
      headHash: GENESIS_CHAIN_HASH,
      genesisHash: GENESIS_CHAIN_HASH,
      brokenLinks: [],
      nodeStatus: {},
    };
  }

  // Chronological oldest -> newest
  const chronological = [...eventsDescending].reverse();
  const brokenLinks: ChainBreakDetail[] = [];
  const nodeStatus: Record<string, "verified" | "legacy_seed" | "broken"> = {};
  let verifiedCount = 0;

  for (let i = 0; i < chronological.length; i++) {
    const curr = chronological[i];
    const hashValidFormat = /^[0-9a-f]{64}$/i.test(curr.recordHash || "");
    if (!hashValidFormat) {
      nodeStatus[curr.id] = "broken";
      brokenLinks.push({
        eventId: curr.id,
        versionTag: curr.versionTag,
        expectedPreviousHash: i > 0 ? chronological[i - 1].recordHash : GENESIS_CHAIN_HASH,
        actualPreviousHash: curr.previousHash || "",
        reason: "Malformed or missing 64-character SHA-256 recordHash",
      });
      continue;
    }

    if (ticker && curr.hashVersion === 2 && curr.isoTimestamp && !verifyEventDigest(ticker, curr)) {
      nodeStatus[curr.id] = "broken";
      brokenLinks.push({
        eventId: curr.id,
        versionTag: curr.versionTag,
        expectedPreviousHash: i > 0 ? chronological[i - 1].recordHash : GENESIS_CHAIN_HASH,
        actualPreviousHash: curr.previousHash || "",
        reason: `Payload digest mismatch (tampered content or metadata) on ${curr.versionTag}`,
      });
      continue;
    }

    if (i === 0) {
      nodeStatus[curr.id] = curr.hashVersion === 2 ? "verified" : "legacy_seed";
      verifiedCount++;
      continue;
    }

    const prev = chronological[i - 1];
    if (curr.previousHash !== prev.recordHash) {
      nodeStatus[curr.id] = "broken";
      brokenLinks.push({
        eventId: curr.id,
        versionTag: curr.versionTag,
        expectedPreviousHash: prev.recordHash,
        actualPreviousHash: curr.previousHash || "",
        reason: `Broken parent hash link before ${curr.versionTag} (${curr.title})`,
      });
    } else {
      nodeStatus[curr.id] = curr.hashVersion === 2 ? "verified" : "legacy_seed";
      verifiedCount++;
    }
  }

  return {
    isValid: brokenLinks.length === 0,
    verifiedCount,
    totalCount: chronological.length,
    hashAlgorithm: "SHA-256",
    headHash: chronological[chronological.length - 1].recordHash,
    genesisHash: chronological[0].previousHash || GENESIS_CHAIN_HASH,
    brokenLinks,
    nodeStatus,
  };
}

/**
 * Verifies exact canonical SHA-256 payload digest for a specific hashVersion=2 event.
 */
export function verifyEventDigest(ticker: string, item: ChangelogChainItem): boolean {
  if (!item.isoTimestamp || item.hashVersion !== 2) return true;
  const expected = computeChangelogRecordHash({
    previousHash: item.previousHash,
    ticker,
    versionTag: item.versionTag,
    eventType: item.eventType || "version_commit",
    title: item.title,
    actorName: item.actor.name,
    triggerSource: item.trigger.source,
    isoTimestamp: item.isoTimestamp,
    changes: item.changes,
    valuationImpact: item.valuationImpact,
  });
  return expected === item.recordHash;
}

/**
 * Computes human-readable numeric / percentage delta between two cell values.
 */
export function calculateChangeDelta(
  oldValue: string | number | undefined,
  newValue: string | number | undefined
): { delta: string; isNegative: boolean } {
  const oldStr = oldValue != null ? String(oldValue).trim() : "";
  const newStr = newValue != null ? String(newValue).trim() : "";

  if (!oldStr && newStr) return { delta: "Added", isNegative: false };
  if (oldStr && !newStr) return { delta: "Cleared", isNegative: true };
  if (oldStr === newStr) return { delta: "0", isNegative: false };

  const parseNum = (s: string): number | null => {
    const cleaned = s.replace(/[₹$€£,\s%x]/gi, "").trim();
    if (!cleaned || cleaned === "-" || cleaned === "—") return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  };

  const n1 = parseNum(oldStr);
  const n2 = parseNum(newStr);

  if (n1 !== null && n2 !== null) {
    const diff = n2 - n1;
    const isNeg = diff < 0;
    const sign = diff >= 0 ? "+" : "";
    if (oldStr.includes("%") || newStr.includes("%")) {
      const bps = Math.round(diff * 100);
      if (Math.abs(diff) <= 5) {
        return { delta: `${sign}${diff.toFixed(2)}%`, isNegative: isNeg };
      }
      return { delta: `${sign}${bps} bps`, isNegative: isNeg };
    }
    if (n1 !== 0) {
      const pct = ((diff / Math.abs(n1)) * 100).toFixed(2);
      const formattedDiff = Math.abs(diff) >= 10 ? diff.toFixed(1) : diff.toFixed(2);
      return { delta: `${sign}${formattedDiff} (${sign}${pct}%)`, isNegative: isNeg };
    }
    return { delta: `${sign}${diff.toFixed(2)}`, isNegative: isNeg };
  }

  return { delta: "Modified", isNegative: false };
}

/**
 * Computes net cumulative cell diffs across the slice of events between an older baseline
 * event and a newer target event (eventsDescending is newest-first).
 */
export function diffChangelogRevisions(
  eventsDescending: ChangelogChainItem[],
  olderEventId: string,
  newerEventId: string
): RevisionDiffRow[] {
  const chronological = [...eventsDescending].reverse();
  const olderIdx = chronological.findIndex((e) => e.id === olderEventId);
  const newerIdx = chronological.findIndex((e) => e.id === newerEventId);
  if (olderIdx === -1 || newerIdx === -1) return [];

  const startIdx = Math.min(olderIdx, newerIdx) + 1;
  const endIdx = Math.max(olderIdx, newerIdx);
  const slice = chronological.slice(startIdx, endIdx + 1);

  const map = new Map<string, RevisionDiffRow>();
  for (const ev of slice) {
    for (const ch of ev.changes || []) {
      const normalizedCell = ch.cellId.includes("!") ? ch.cellId : `${ch.sheet}!${ch.cellId}`;
      const existing = map.get(normalizedCell);
      if (!existing) {
        map.set(normalizedCell, {
          cellId: normalizedCell,
          sheet: ch.sheet,
          metric: ch.metric,
          olderValue: ch.oldValue,
          newerValue: ch.newValue,
          olderFormula: ch.oldFormula,
          newerFormula: ch.newFormula,
          delta: ch.delta,
          isNegative: ch.isNegative,
          changedInEventIds: [ev.id],
          latestReason: ch.reason,
        });
      } else {
        const net = calculateChangeDelta(existing.olderValue, ch.newValue);
        existing.newerValue = ch.newValue;
        if (ch.newFormula !== undefined) existing.newerFormula = ch.newFormula;
        existing.delta = net.delta;
        existing.isNegative = net.isNegative;
        existing.changedInEventIds.push(ev.id);
        existing.latestReason = ch.reason;
      }
    }
  }

  return Array.from(map.values()).filter(
    (row) => row.olderValue !== row.newerValue || row.olderFormula !== row.newerFormula
  );
}

/**
 * Exports full immutable audit ledger as RFC 4180 CSV for Excel / Compliance review.
 */
export function formatChangelogCsv(ticker: string, events: ChangelogChainItem[]): string {
  const esc = (v: unknown) => {
    const str = v == null ? "" : String(v);
    return `"${str.replace(/"/g, '""')}"`;
  };

  const headers = [
    "Ticker",
    "VersionTag",
    "EventType",
    "Timestamp",
    "Title",
    "TriggerType",
    "TriggerSource",
    "FilingRef",
    "Actor",
    "ActorRole",
    "SEBIRegNo",
    "Sheet",
    "CellRef",
    "Metric",
    "PriorValue",
    "NewValue",
    "Delta",
    "Rationale",
    "Citation",
    "PriorTP",
    "NewTP",
    "TPDeltaPct",
    "RecordHashSHA256",
    "PreviousHashSHA256",
  ];

  const rows: string[] = [headers.map(esc).join(",")];
  for (const ev of events) {
    const changes = ev.changes && ev.changes.length > 0 ? ev.changes : [null];
    for (const ch of changes) {
      rows.push(
        [
          ticker.toUpperCase(),
          ev.versionTag,
          ev.eventType || "version_commit",
          ev.isoTimestamp || ev.date,
          ev.title,
          ev.trigger.type,
          ev.trigger.source,
          ev.trigger.filingRef || "",
          ev.actor.name,
          ev.actor.role,
          ev.actor.sebiRegNo || "",
          ch?.sheet || "",
          ch?.cellId || "",
          ch?.metric || "",
          ch?.oldValue || "",
          ch?.newValue || "",
          ch?.delta || "",
          ch?.reason || "",
          ch?.citation || "",
          ev.valuationImpact?.priorTP || "",
          ev.valuationImpact?.newTP || "",
          ev.valuationImpact?.deltaPct || "",
          ev.recordHash,
          ev.previousHash,
        ]
          .map(esc)
          .join(",")
      );
    }
  }

  return rows.join("\n");
}
