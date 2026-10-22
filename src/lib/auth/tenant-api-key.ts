/**
 * Tenant-Scoped API Keys and Rate Limiter Enforcement — planv1.md (Week 10: Task W10-4)
 *
 * Provides cryptographic authentication, tenant isolation, scope enforcement,
 * and per-key rate limiting for external distribution surfaces and design partner APIs.
 */

import crypto from "crypto";
import { prisma } from "../db";
import { rateLimit, RateLimitResult } from "../utils/rate-limit";

export interface TenantAuthSuccess {
  authenticated: true;
  tenantId: string;
  keyId: string;
  keyName: string;
  scopes: string[];
  rateLimit: RateLimitResult;
}

export interface TenantAuthFailure {
  authenticated: false;
  status: 401 | 403 | 429;
  error: string;
  rateLimit?: RateLimitResult;
}

export type TenantAuthResult = TenantAuthSuccess | TenantAuthFailure;

/**
 * Derives the SHA-256 hex digest for an API key.
 */
export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey.trim()).digest("hex");
}

/**
 * Validates a request against tenant-scoped API keys with rate-limit enforcement.
 */
export async function authenticateTenantApiKey(
  req: Request,
  requiredScope?: string
): Promise<TenantAuthResult> {
  const headers = req.headers;
  let rawKey = headers.get("x-api-key");

  if (!rawKey) {
    const authHeader = headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const candidate = authHeader.slice(7).trim();
      if (candidate.startsWith("eq_")) {
        rawKey = candidate;
      }
    }
  }

  if (!rawKey) {
    return {
      authenticated: false,
      status: 401,
      error: "Missing API Key. Provide 'x-api-key' or 'Authorization: Bearer eq_...'",
    };
  }

  const keyHash = hashApiKey(rawKey);

  try {
    const keyRecord = await prisma.tenantApiKey.findUnique({
      where: { keyHash },
      include: { org: true },
    });

    if (!keyRecord) {
      return {
        authenticated: false,
        status: 401,
        error: "Invalid API key.",
      };
    }

    if (keyRecord.revokedAt) {
      return {
        authenticated: false,
        status: 403,
        error: "API key has been revoked.",
      };
    }

    if (keyRecord.expiresAt && keyRecord.expiresAt < new Date()) {
      return {
        authenticated: false,
        status: 403,
        error: "API key has expired.",
      };
    }

    // Scopes validation
    const scopes = Array.isArray(keyRecord.scopes) ? (keyRecord.scopes as string[]) : [];
    if (requiredScope && !scopes.includes(requiredScope) && !scopes.includes("*") && !scopes.includes("admin")) {
      return {
        authenticated: false,
        status: 403,
        error: `Insufficient API key permissions. Required scope: '${requiredScope}'.`,
      };
    }

    // Enforce tenant-scoped rate limit
    const limitRpm = keyRecord.rateLimitRpm || 60;
    const rate = rateLimit(`tenant_api:${keyRecord.id}`, limitRpm, 60_000);

    if (!rate.allowed) {
      return {
        authenticated: false,
        status: 429,
        error: `Tenant API rate limit exceeded (${limitRpm} requests/minute). Retry in ${Math.ceil(
          rate.retryAfterMs / 1000
        )} seconds.`,
        rateLimit: rate,
      };
    }

    // Update lastUsedAt asynchronously (best effort)
    prisma.tenantApiKey
      .update({
        where: { id: keyRecord.id },
        data: { lastUsedAt: new Date() },
      })
      .catch((err) => console.warn("[TenantApiKey] Failed to record lastUsedAt:", err));

    return {
      authenticated: true,
      tenantId: keyRecord.orgId,
      keyId: keyRecord.id,
      keyName: keyRecord.name,
      scopes,
      rateLimit: rate,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[TenantApiKey] Database lookup error:", msg);
    return {
      authenticated: false,
      status: 401,
      error: "Authentication service error.",
    };
  }
}

/**
 * Creates a new programmatic API key for a tenant organization.
 */
export async function createTenantApiKey(params: {
  orgId: string;
  name: string;
  scopes?: string[];
  rateLimitRpm?: number;
  expiresInDays?: number;
}): Promise<{ rawKey: string; keyPrefix: string; id: string; name: string }> {
  const { orgId, name, scopes = ["read", "valuation", "variance", "reports", "mcp"], rateLimitRpm = 60, expiresInDays } = params;

  const randomPart = crypto.randomBytes(24).toString("hex");
  const rawKey = `eq_live_${randomPart}`;
  const keyPrefix = rawKey.slice(0, 14) + "...";
  const keyHash = hashApiKey(rawKey);

  const expiresAt = expiresInDays ? new Date(Date.now() + expiresInDays * 86400_000) : null;

  const record = await prisma.tenantApiKey.create({
    data: {
      orgId,
      name,
      keyHash,
      keyPrefix,
      scopes,
      rateLimitRpm,
      expiresAt,
    },
  });

  return {
    rawKey,
    keyPrefix,
    id: record.id,
    name: record.name,
  };
}
