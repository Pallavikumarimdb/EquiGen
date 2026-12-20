export type ByokCategory = "llm" | "financial_dataset";

export interface ByokProviderMeta {
  id: string;
  label: string;
  category: ByokCategory;
  placeholder: string;
  helperText: string;
  docsUrl: string;
  optionalKey?: boolean;
}

export const BYOK_PROVIDERS: ByokProviderMeta[] = [
  // ── LLM Providers ──────────────────────────────────────────────────────────
  {
    id: "groq",
    label: "Groq LPU",
    category: "llm",
    placeholder: "gsk_...",
    helperText: "High-speed inference for Llama 3.3 70B & Vision OCR.",
    docsUrl: "https://console.groq.com/keys",
  },
  {
    id: "openai",
    label: "OpenAI",
    category: "llm",
    placeholder: "sk-...",
    helperText: "GPT-4o / GPT-4.5 / o3-mini structured synthesis.",
    docsUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    category: "llm",
    placeholder: "sk-ant-...",
    helperText: "Claude 3.7 / 3.5 Sonnet for multi-segment research prose.",
    docsUrl: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    category: "llm",
    placeholder: "AIza...",
    helperText: "Gemini 2.5 Pro / Flash with 1M+ token DRHP context.",
    docsUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    category: "llm",
    placeholder: "sk-or-...",
    helperText: "Unified gateway to 100+ cloud & free-tier models.",
    docsUrl: "https://openrouter.ai/keys",
  },
  {
    id: "ollama",
    label: "Local Ollama (Air-Gapped)",
    category: "llm",
    placeholder: "http://localhost:11434/v1",
    helperText: "100% offline local models (optional base URL override).",
    docsUrl: "https://ollama.com",
    optionalKey: true,
  },

  // ── Financial Dataset Providers ────────────────────────────────────────────
  {
    id: "gov_official",
    label: "Official Exchange & Gov Filings (BSE / NSE / EDGAR)",
    category: "financial_dataset",
    placeholder: "Optional institutional feed token",
    helperText:
      "Enabled by default for statutory filings & quotes. Add a token only if using an authenticated exchange feed.",
    docsUrl: "https://www.bseindia.com",
    optionalKey: true,
  },
  {
    id: "financialdatasets",
    label: "Financial Datasets API",
    category: "financial_dataset",
    placeholder: "fd_...",
    helperText: "Structured financial statements, prices & SEC/global metrics.",
    docsUrl: "https://www.financialdatasets.ai",
  },
  {
    id: "fmp",
    label: "Financial Modeling Prep (FMP)",
    category: "financial_dataset",
    placeholder: "fmp_...",
    helperText: "Global & Indian equity fundamentals, ratios, and quotes.",
    docsUrl: "https://site.financialmodelingprep.com/developer/docs",
  },
  {
    id: "twelvedata",
    label: "TwelveData",
    category: "financial_dataset",
    placeholder: "td_...",
    helperText: "Real-time & historical equity quotes (NSE/BSE/US).",
    docsUrl: "https://twelvedata.com",
  },
  {
    id: "alphavantage",
    label: "Alpha Vantage",
    category: "financial_dataset",
    placeholder: "AV_...",
    helperText: "Equity fundamentals, earnings, and market time series.",
    docsUrl: "https://www.alphavantage.co/support/#api-key",
  },
  {
    id: "kite",
    label: "Zerodha Kite Connect",
    category: "financial_dataset",
    placeholder: "api_key:access_token",
    helperText: "Live NSE/BSE market quotes via Kite Connect credentials.",
    docsUrl: "https://kite.trade",
  },
];

export const ALLOWED_BYOK_PROVIDERS = BYOK_PROVIDERS.map((p) => p.id);

export const LLM_PROVIDERS = BYOK_PROVIDERS.filter((p) => p.category === "llm");
export const FINANCIAL_DATASET_PROVIDERS = BYOK_PROVIDERS.filter(
  (p) => p.category === "financial_dataset",
);
