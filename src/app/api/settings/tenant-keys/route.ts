import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createTenantApiKey } from "@/lib/auth/tenant-api-key";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";

export const dynamic = "force-dynamic";

/**
 * GET /api/settings/tenant-keys
 * Returns all active and revoked tenant API keys for the organization.
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const keys = await prisma.tenantApiKey.findMany({
      where: { orgId: session.orgId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        rateLimitRpm: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ keys });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[TenantKeys] GET error:", msg);
    return NextResponse.json({ error: "Failed to list tenant API keys." }, { status: 500 });
  }
}

/**
 * POST /api/settings/tenant-keys
 * Generates a new cryptographically secure tenant API key.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const isAdmin =
    session.isPlatformOperator ||
    ["admin", "reviewer"].includes((session.role ?? "").toLowerCase());

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Forbidden: Administrator or Reviewer role required to create API keys." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const { name, scopes, rateLimitRpm, expiresInDays } = body;

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Key name is required." },
        { status: 400 }
      );
    }

    const result = await createTenantApiKey({
      orgId: session.orgId,
      name: name.trim(),
      scopes: Array.isArray(scopes) ? scopes : ["read", "valuation", "variance", "reports", "mcp"],
      rateLimitRpm: typeof rateLimitRpm === "number" && rateLimitRpm > 0 ? rateLimitRpm : 60,
      expiresInDays: typeof expiresInDays === "number" && expiresInDays > 0 ? expiresInDays : undefined,
    });

    return NextResponse.json({
      message: "API key created successfully. Save this secret key immediately; it will not be shown again.",
      apiKey: result.rawKey,
      keyPrefix: result.keyPrefix,
      id: result.id,
      name: result.name,
    }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[TenantKeys] POST error:", msg);
    return NextResponse.json({ error: "Failed to create API key." }, { status: 500 });
  }
}

/**
 * DELETE /api/settings/tenant-keys
 * Revokes a tenant API key immediately.
 */
export async function DELETE(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  const isAdmin =
    session.isPlatformOperator ||
    ["admin", "reviewer"].includes((session.role ?? "").toLowerCase());

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Forbidden: Administrator or Reviewer role required to revoke API keys." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const keyId = searchParams.get("keyId");

    if (!keyId) {
      return NextResponse.json({ error: "keyId parameter is required." }, { status: 400 });
    }

    const existing = await prisma.tenantApiKey.findFirst({
      where: { id: keyId, orgId: session.orgId },
    });

    if (!existing) {
      return NextResponse.json({ error: "API key not found." }, { status: 404 });
    }

    await prisma.tenantApiKey.update({
      where: { id: keyId },
      data: { revokedAt: new Date() },
    });

    return NextResponse.json({ message: "API key revoked successfully." });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[TenantKeys] DELETE error:", msg);
    return NextResponse.json({ error: "Failed to revoke API key." }, { status: 500 });
  }
}
