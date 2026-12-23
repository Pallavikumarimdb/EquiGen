import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/utils/password";

export const CLOUD_AUTH_BASE = (
  process.env.EQUIGEN_CLOUD_AUTH_URL ||
  process.env.NEXT_PUBLIC_CLOUD_APP_URL ||
  "https://equigen.grepa.xyz"
).replace(/\/+$/, "");

export interface CloudUserIdentity {
  id: string;
  name: string;
  email: string;
  role: string;
  sebiRegNo: string | null;
  orgId: string;
  orgName: string;
}

export type CloudAuthResult =
  | { ok: true; user: CloudUserIdentity }
  | { ok: false; offline: boolean; status: number; message: string };

function extractSessionCookie(res: Response): string | null {
  const headersObj = res.headers as unknown as { getSetCookie?: () => string[] };
  const setCookies =
    typeof headersObj.getSetCookie === "function"
      ? headersObj.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie") as string]
        : [];

  for (const raw of setCookies) {
    const match = raw.match(/(?:^|,\s*)session_token=([^;]+)/);
    if (match?.[1]) return match[1];
  }
  return null;
}

/**
 * Authenticates or registers a Desktop user against the centralized cloud DB
 * (without syncing any local financial data or BYOK keys to the cloud).
 */
export async function authenticateWithCloud(
  endpoint: "/api/auth/signin" | "/api/auth/signup",
  payload: Record<string, unknown>,
): Promise<CloudAuthResult> {
  try {
    const res = await fetch(`${CLOUD_AUTH_BASE}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      user?: Partial<CloudUserIdentity>;
    };

    if (!res.ok) {
      return {
        ok: false,
        offline: false,
        status: res.status,
        message: data.message || "Cloud authentication failed.",
      };
    }

    const sessionToken = extractSessionCookie(res);
    let meUser: Partial<CloudUserIdentity> | undefined = data.user;

    if (sessionToken) {
      try {
        const meRes = await fetch(`${CLOUD_AUTH_BASE}/api/auth/me`, {
          headers: { Cookie: `session_token=${sessionToken}` },
        });
        if (meRes.ok) {
          const meData = (await meRes.json().catch(() => ({}))) as {
            user?: Partial<CloudUserIdentity>;
          };
          if (meData.user) meUser = meData.user;
        }
      } catch {
        // Fall back to user object from auth response
      }
    }

    const email = String(meUser?.email || payload.email || "").trim().toLowerCase();
    const id = String(meUser?.id || "");
    const orgId = String(meUser?.orgId || "");
    if (!email || !id || !orgId) {
      return {
        ok: false,
        offline: false,
        status: 502,
        message: "Cloud auth response missing user identity fields.",
      };
    }

    return {
      ok: true,
      user: {
        id,
        email,
        name: String(meUser?.name || payload.name || email.split("@")[0]),
        role: String(meUser?.role || "analyst"),
        sebiRegNo: meUser?.sebiRegNo ?? null,
        orgId,
        orgName: String(meUser?.orgName || payload.orgName || "EquiGen Workspace"),
      },
    };
  } catch {
    return {
      ok: false,
      offline: true,
      status: 503,
      message: "Unable to reach centralized EquiGen authentication server.",
    };
  }
}

/**
 * Mirrors ONLY the authenticated cloud user & organization identity shell into
 * local PGlite so local foreign keys (reports, workspaces, BYOK keys) work offline.
 */
export async function syncCloudIdentityToLocalDb(
  identity: CloudUserIdentity,
  plainPassword?: string,
) {
  await prisma.organization.upsert({
    where: { id: identity.orgId },
    update: { name: identity.orgName },
    create: {
      id: identity.orgId,
      name: identity.orgName,
    },
  });

  const passwordHash = plainPassword
    ? await hashPassword(plainPassword)
    : "cloud-authenticated-user";

  const existingByEmail = await prisma.user.findUnique({
    where: { email: identity.email },
  });

  if (existingByEmail) {
    return prisma.user.update({
      where: { email: identity.email },
      data: {
        name: identity.name,
        role: identity.role,
        sebiRegNo: identity.sebiRegNo,
        orgId: identity.orgId,
        ...(plainPassword ? { passwordHash } : {}),
      },
      include: { org: true },
    });
  }

  return prisma.user.create({
    data: {
      id: identity.id,
      email: identity.email,
      name: identity.name,
      passwordHash,
      role: identity.role,
      sebiRegNo: identity.sebiRegNo,
      orgId: identity.orgId,
    },
    include: { org: true },
  });
}
