import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  authenticateTenantApiKey,
  hashApiKey,
  createTenantApiKey,
} from "@/lib/auth/tenant-api-key";
import { resetRateLimits } from "@/lib/utils/rate-limit";

// In-memory store for mocked tenantApiKey queries
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const apiKeyStore = new Map<string, any>();

vi.mock("@/lib/db", () => ({
  prisma: {
    tenantApiKey: {
      findUnique: vi.fn(({ where }: { where: { keyHash: string } }) =>
        Promise.resolve(apiKeyStore.get(where.keyHash) ?? null)
      ),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const record = { id: `key-${Date.now()}`, ...data };
        apiKeyStore.set(data.keyHash as string, record);
        return Promise.resolve(record);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        for (const [, rec] of apiKeyStore.entries()) {
          if (rec.id === where.id) {
            Object.assign(rec, data);
            return Promise.resolve(rec);
          }
        }
        return Promise.resolve(null);
      }),
    },
  },
}));

describe("Tenant-Scoped API Keys and Rate Limiter (Week 10: W10-4)", () => {
  beforeEach(() => {
    resetRateLimits();
    apiKeyStore.clear();
  });

  it("creates a new tenant API key and formats prefix properly", async () => {
    const created = await createTenantApiKey({
      orgId: "org-alpha-capital",
      name: "Integration Key",
      scopes: ["read", "valuation"],
    });

    expect(created.rawKey.startsWith("eq_live_")).toBe(true);
    expect(created.keyPrefix.startsWith("eq_live_")).toBe(true);
    expect(created.name).toBe("Integration Key");
  });

  it("hashes API keys deterministically using SHA-256", () => {
    const key = "eq_live_1234567890abcdef1234567890abcdef";
    const hash1 = hashApiKey(key);
    const hash2 = hashApiKey(key);
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });

  it("returns 401 when no API key is provided", async () => {
    const req = new Request("http://localhost:3000/api/variance");
    const result = await authenticateTenantApiKey(req);

    expect(result.authenticated).toBe(false);
    if (!result.authenticated) {
      expect(result.status).toBe(401);
      expect(result.error).toContain("Missing API Key");
    }
  });

  it("returns 401 when invalid API key is provided", async () => {
    const req = new Request("http://localhost:3000/api/variance", {
      headers: { "x-api-key": "eq_live_bogus_key" },
    });
    const result = await authenticateTenantApiKey(req);

    expect(result.authenticated).toBe(false);
    if (!result.authenticated) {
      expect(result.status).toBe(401);
      expect(result.error).toContain("Invalid API key");
    }
  });

  it("successfully authenticates a valid tenant API key", async () => {
    const rawKey = "eq_live_validkey123456789abcdef";
    const keyHash = hashApiKey(rawKey);

    apiKeyStore.set(keyHash, {
      id: "key-rec-1",
      orgId: "org-alpha-capital",
      name: "Terminal Connector",
      keyHash,
      keyPrefix: "eq_live_val...",
      rateLimitRpm: 60,
      scopes: ["read", "valuation", "variance", "mcp"],
      expiresAt: null,
      revokedAt: null,
    });

    const req = new Request("http://localhost:3000/api/variance", {
      headers: { "x-api-key": rawKey },
    });
    const result = await authenticateTenantApiKey(req, "valuation");

    expect(result.authenticated).toBe(true);
    if (result.authenticated) {
      expect(result.tenantId).toBe("org-alpha-capital");
      expect(result.keyName).toBe("Terminal Connector");
      expect(result.scopes).toContain("valuation");
      expect(result.rateLimit.allowed).toBe(true);
    }
  });

  it("rejects revoked API keys with 403 Forbidden", async () => {
    const rawKey = "eq_live_revokedkey123";
    const keyHash = hashApiKey(rawKey);

    apiKeyStore.set(keyHash, {
      id: "key-rec-revoked",
      orgId: "org-alpha-capital",
      name: "Compromised Key",
      keyHash,
      rateLimitRpm: 60,
      scopes: ["read"],
      expiresAt: null,
      revokedAt: new Date(Date.now() - 3600_000), // revoked an hour ago
    });

    const req = new Request("http://localhost:3000/api/variance", {
      headers: { "x-api-key": rawKey },
    });
    const result = await authenticateTenantApiKey(req);

    expect(result.authenticated).toBe(false);
    if (!result.authenticated) {
      expect(result.status).toBe(403);
      expect(result.error).toContain("revoked");
    }
  });

  it("rejects expired API keys with 403 Forbidden", async () => {
    const rawKey = "eq_live_expiredkey123";
    const keyHash = hashApiKey(rawKey);

    apiKeyStore.set(keyHash, {
      id: "key-rec-expired",
      orgId: "org-alpha-capital",
      name: "Old Key",
      keyHash,
      rateLimitRpm: 60,
      scopes: ["read"],
      expiresAt: new Date(Date.now() - 1000), // expired 1s ago
      revokedAt: null,
    });

    const req = new Request("http://localhost:3000/api/variance", {
      headers: { "x-api-key": rawKey },
    });
    const result = await authenticateTenantApiKey(req);

    expect(result.authenticated).toBe(false);
    if (!result.authenticated) {
      expect(result.status).toBe(403);
      expect(result.error).toContain("expired");
    }
  });

  it("rejects request if key lacks required scope with 403 Forbidden", async () => {
    const rawKey = "eq_live_readonlykey123";
    const keyHash = hashApiKey(rawKey);

    apiKeyStore.set(keyHash, {
      id: "key-rec-readonly",
      orgId: "org-alpha-capital",
      name: "Read-Only Terminal",
      keyHash,
      rateLimitRpm: 60,
      scopes: ["read"], // only "read", missing "valuation"
      expiresAt: null,
      revokedAt: null,
    });

    const req = new Request("http://localhost:3000/api/what-if/rerun", {
      headers: { "x-api-key": rawKey },
    });
    const result = await authenticateTenantApiKey(req, "valuation");

    expect(result.authenticated).toBe(false);
    if (!result.authenticated) {
      expect(result.status).toBe(403);
      expect(result.error).toContain("Insufficient API key permissions");
    }
  });

  it("enforces tenant-scoped rate limits and returns 429 upon exceeding limit", async () => {
    const rawKey = "eq_live_ratelimitedkey";
    const keyHash = hashApiKey(rawKey);

    apiKeyStore.set(keyHash, {
      id: "key-rec-tight-limit",
      orgId: "org-alpha-capital",
      name: "Tight Limit Key",
      keyHash,
      rateLimitRpm: 3, // only 3 rpm allowed
      scopes: ["read"],
      expiresAt: null,
      revokedAt: null,
    });

    const makeReq = () =>
      new Request("http://localhost:3000/api/variance", {
        headers: { "x-api-key": rawKey },
      });

    // 1st, 2nd, 3rd requests should succeed
    const r1 = await authenticateTenantApiKey(makeReq());
    const r2 = await authenticateTenantApiKey(makeReq());
    const r3 = await authenticateTenantApiKey(makeReq());
    expect(r1.authenticated).toBe(true);
    expect(r2.authenticated).toBe(true);
    expect(r3.authenticated).toBe(true);

    // 4th request should fail with 429
    const r4 = await authenticateTenantApiKey(makeReq());
    expect(r4.authenticated).toBe(false);
    if (!r4.authenticated) {
      expect(r4.status).toBe(429);
      expect(r4.error).toContain("rate limit exceeded");
      expect(r4.rateLimit?.retryAfterMs).toBeGreaterThan(0);
    }
  });
});
