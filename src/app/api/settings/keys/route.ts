import { NextRequest, NextResponse } from "next/server";
import { getDecryptedApiKey, saveEncryptedApiKey } from "@/lib/utils/api-keys";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { ALLOWED_BYOK_PROVIDERS, FINANCIAL_DATASET_PROVIDERS } from "@/lib/byok/providers";
import { ACTIVE_DATA_SOURCE_KEY, getOrgActiveDataSource } from "@/lib/market-data/provider-registry";

/**
 * GET /api/settings/keys?provider=groq
 * or GET /api/settings/keys?all=1
 * Returns whether keys are configured for the tenant (never returns raw keys).
 */
export async function GET(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const { searchParams } = new URL(req.url);
    const orgId = session.orgId;

    if (searchParams.get("all") === "1") {
      const configured: Record<string, boolean> = {};
      await Promise.all(
        ALLOWED_BYOK_PROVIDERS.map(async (provider) => {
          const key = await getDecryptedApiKey(orgId, provider);
          configured[provider] = !!key;
        }),
      );
      const hasEnvLlm = Boolean(
        process.env.GROQ_API_KEY ||
          process.env.OPENAI_API_KEY ||
          process.env.ANTHROPIC_API_KEY ||
          process.env.OPENROUTER_API_KEY ||
          process.env.GEMINI_API_KEY ||
          process.env.GOOGLE_API_KEY ||
          process.env.OLLAMA_BASE_URL,
      );
      const hasAnyLlm =
        hasEnvLlm ||
        ["groq", "openai", "anthropic", "gemini", "openrouter", "ollama"].some(
          (id) => configured[id],
        );
      const activeDataSource = await getOrgActiveDataSource(orgId);
      return NextResponse.json({ configured, hasAnyLlm, activeDataSource }, { status: 200 });
    }

    const provider = searchParams.get("provider");
    if (!provider || !ALLOWED_BYOK_PROVIDERS.includes(provider)) {
      return NextResponse.json(
        { message: `Invalid provider. Allowed: ${ALLOWED_BYOK_PROVIDERS.join(", ")}` },
        { status: 400 },
      );
    }

    const key = await getDecryptedApiKey(orgId, provider);
    return NextResponse.json({ configured: !!key }, { status: 200 });
  } catch (error: unknown) {
    console.error("API Error: GET /api/settings/keys failed:", error);
    return NextResponse.json(
      { message: "Failed to fetch key status." },
      { status: 500 },
    );
  }
}

/**
 * POST /api/settings/keys
 * Receives key payload and encrypts it in database (Postgres or local PGlite).
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const isAdmin =
      session.isPlatformOperator ||
      (session.role ?? "").toLowerCase() === "admin";
    if (!isAdmin) {
      return NextResponse.json(
        { message: "Forbidden. Organization Administrator access required to configure API keys." },
        { status: 403 },
      );
    }

    const body = await req.json();
    const { provider, apiKey, setActive } = body;

    if (provider === ACTIVE_DATA_SOURCE_KEY) {
      const validIds = new Set(FINANCIAL_DATASET_PROVIDERS.map((p) => p.id));
      if (!apiKey || !validIds.has(String(apiKey))) {
        return NextResponse.json(
          { message: `Invalid data source. Allowed: ${Array.from(validIds).join(", ")}` },
          { status: 400 },
        );
      }
      await saveEncryptedApiKey(session.orgId, ACTIVE_DATA_SOURCE_KEY, String(apiKey));
      return NextResponse.json(
        { message: `Active financial data source set to ${apiKey}.`, activeDataSource: apiKey },
        { status: 200 },
      );
    }

    if (!provider || !ALLOWED_BYOK_PROVIDERS.includes(provider)) {
      return NextResponse.json(
        { message: `Invalid provider. Allowed: ${ALLOWED_BYOK_PROVIDERS.join(", ")}` },
        { status: 400 },
      );
    }

    await saveEncryptedApiKey(session.orgId, provider, apiKey || "");
    if (setActive && FINANCIAL_DATASET_PROVIDERS.some((p) => p.id === provider)) {
      await saveEncryptedApiKey(session.orgId, ACTIVE_DATA_SOURCE_KEY, provider);
    }

    return NextResponse.json(
      {
        success: true,
        message: `${provider} key updated securely.`,
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    console.error("API Error: POST /api/settings/keys failed:", error);
    return NextResponse.json({ message: "Internal Server Error." }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
