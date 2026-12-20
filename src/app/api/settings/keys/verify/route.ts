import { NextRequest, NextResponse } from "next/server";
import { isTenantFailure, requireTenantSession } from "@/lib/utils/tenant";
import { ALLOWED_BYOK_PROVIDERS } from "@/lib/byok/providers";
import { getDecryptedApiKey } from "@/lib/utils/api-keys";

export const dynamic = "force-dynamic";

/**
 * POST /api/settings/keys/verify
 * Validates a BYOK LLM or Financial Dataset key with a lightweight provider ping.
 */
export async function POST(req: NextRequest) {
  const guard = await requireTenantSession(req);
  if (isTenantFailure(guard)) return guard.response;
  const session = guard;

  try {
    const body = await req.json();
    const provider = String(body?.provider || "").trim();
    const rawKey = String(body?.apiKey || "").trim();

    if (!ALLOWED_BYOK_PROVIDERS.includes(provider)) {
      return NextResponse.json({ ok: false, message: "Unsupported provider." }, { status: 400 });
    }

    const key = rawKey || (await getDecryptedApiKey(session.orgId, provider)) || "";
    if (!key && provider !== "ollama" && provider !== "gov_official") {
      return NextResponse.json({ ok: false, message: "No API key provided." }, { status: 400 });
    }

    let ok = false;
    let detail = "";

    switch (provider) {
      case "groq": {
        const res = await fetch("https://api.groq.com/openai/v1/models", {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(6000),
        });
        ok = res.ok;
        detail = res.ok ? "Groq API key verified." : `Groq returned HTTP ${res.status}`;
        break;
      }
      case "openai": {
        const res = await fetch("https://api.openai.com/v1/models", {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(6000),
        });
        ok = res.ok;
        detail = res.ok ? "OpenAI API key verified." : `OpenAI returned HTTP ${res.status}`;
        break;
      }
      case "anthropic": {
        const res = await fetch("https://api.anthropic.com/v1/models", {
          headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
          signal: AbortSignal.timeout(6000),
        });
        ok = res.ok;
        detail = res.ok ? "Anthropic API key verified." : `Anthropic returned HTTP ${res.status}`;
        break;
      }
      case "gemini": {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
          { signal: AbortSignal.timeout(6000) },
        );
        ok = res.ok;
        detail = res.ok ? "Google Gemini API key verified." : `Gemini returned HTTP ${res.status}`;
        break;
      }
      case "openrouter": {
        const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(6000),
        });
        ok = res.ok;
        detail = res.ok ? "OpenRouter API key verified." : `OpenRouter returned HTTP ${res.status}`;
        break;
      }
      case "ollama": {
        const base = (key || "http://localhost:11434").replace(/\/v1\/?$/, "").replace(/\/+$/, "");
        const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(4000) });
        ok = res.ok;
        detail = res.ok ? `Connected to Ollama at ${base}.` : `Ollama unreachable at ${base}`;
        break;
      }
      case "gov_official": {
        const res = await fetch(
          "https://api.bseindia.com/BseIndiaAPI/api/ListofScripData/w?Group=&Scripcode=500325",
          {
            headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.bseindia.com/" },
            signal: AbortSignal.timeout(6000),
          },
        );
        ok = res.ok;
        detail = res.ok
          ? "Official BSE/NSE statutory feed reachable."
          : `Official feed returned HTTP ${res.status}`;
        break;
      }
      case "financialdatasets": {
        const res = await fetch(
          "https://api.financialdatasets.ai/prices/snapshot/?ticker=AAPL",
          { headers: { "X-API-KEY": key }, signal: AbortSignal.timeout(6000) },
        );
        ok = res.ok;
        detail = res.ok
          ? "Financial Datasets API key verified."
          : `Financial Datasets returned HTTP ${res.status}`;
        break;
      }
      case "fmp": {
        const res = await fetch(
          `https://financialmodelingprep.com/api/v3/quote/AAPL?apikey=${encodeURIComponent(key)}`,
          { signal: AbortSignal.timeout(6000) },
        );
        ok = res.ok;
        detail = res.ok ? "FMP API key verified." : `FMP returned HTTP ${res.status}`;
        break;
      }
      case "twelvedata": {
        const res = await fetch(
          `https://api.twelvedata.com/quote?symbol=AAPL&apikey=${encodeURIComponent(key)}`,
          { signal: AbortSignal.timeout(6000) },
        );
        const data = await res.json().catch(() => null);
        ok = res.ok && data?.status !== "error";
        detail = ok ? "TwelveData API key verified." : data?.message || `HTTP ${res.status}`;
        break;
      }
      case "alphavantage": {
        const res = await fetch(
          `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=IBM&apikey=${encodeURIComponent(key)}`,
          { signal: AbortSignal.timeout(6000) },
        );
        const data = await res.json().catch(() => null);
        ok = res.ok && !data?.["Error Message"];
        detail = ok ? "Alpha Vantage API key verified." : "Alpha Vantage rejected key.";
        break;
      }
      case "kite": {
        ok = key.includes(":");
        detail = ok
          ? "Kite credentials format valid (api_key:access_token)."
          : "Expected format api_key:access_token";
        break;
      }
    }

    return NextResponse.json({ ok, message: detail }, { status: ok ? 200 : 400 });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Verification failed.",
      },
      { status: 500 },
    );
  }
}
