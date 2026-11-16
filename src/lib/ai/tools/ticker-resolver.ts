/**
 * Indian Equity Ticker Resolver
 *
 * Resolves natural language company names or search terms
 * (e.g., "PONDY OXIDES AND CHEMICALS LIMITED", "Pondy Oxides", "Tata Motors")
 * to valid Indian exchange tickers (e.g., "POCL", "TMPV", "HDFCBANK").
 *
 * Uses Yahoo Finance Search API with fallback heuristics.
 */

export interface ResolvedTickerInfo {
  ticker: string;           // Clean ticker without exchange suffix, e.g. "POCL"
  symbol: string;           // Exchange symbol, e.g. "POCL.NS" or "POCL.BO"
  companyName: string;      // Official company name, e.g. "Pondy Oxides And Chemicals Limited"
  exchange: "NSE" | "BSE";
  isDualListed: boolean;
  isResolved: boolean;
}

export interface ResolveTickerOptions {
  preferredExchange?: "NSE" | "BSE";
}

// Well-known Indian equities map for instant zero-latency resolution
const COMMON_EQUITY_MAP: Record<string, { ticker: string; bseCode?: string; name: string; isDualListed: boolean }> = {
  RELIANCE: { ticker: "RELIANCE", bseCode: "500325", name: "Reliance Industries Limited", isDualListed: true },
  TCS: { ticker: "TCS", bseCode: "532540", name: "Tata Consultancy Services Limited", isDualListed: true },
  INFY: { ticker: "INFY", bseCode: "500209", name: "Infosys Limited", isDualListed: true },
  HDFCBANK: { ticker: "HDFCBANK", bseCode: "500180", name: "HDFC Bank Limited", isDualListed: true },
  ICICIBANK: { ticker: "ICICIBANK", bseCode: "532174", name: "ICICI Bank Limited", isDualListed: true },
  SBIN: { ticker: "SBIN", bseCode: "500112", name: "State Bank of India", isDualListed: true },
  BHARTIARTL: { ticker: "BHARTIARTL", bseCode: "532454", name: "Bharti Airtel Limited", isDualListed: true },
  ITC: { ticker: "ITC", bseCode: "500875", name: "ITC Limited", isDualListed: true },
  KOTAKBANK: { ticker: "KOTAKBANK", bseCode: "500247", name: "Kotak Mahindra Bank Limited", isDualListed: true },
  LT: { ticker: "LT", bseCode: "500510", name: "Larsen & Toubro Limited", isDualListed: true },
  POCL: { ticker: "POCL", bseCode: "532626", name: "Pondy Oxides And Chemicals Limited", isDualListed: true },
  PONDYOXIDE: { ticker: "POCL", bseCode: "532626", name: "Pondy Oxides And Chemicals Limited", isDualListed: true },
  SUZLON: { ticker: "SUZLON", bseCode: "532667", name: "Suzlon Energy Limited", isDualListed: true },
  ZOMATO: { ticker: "ZOMATO", bseCode: "543320", name: "Zomato Limited", isDualListed: true },
  PAYTM: { ticker: "PAYTM", bseCode: "543396", name: "One97 Communications Limited", isDualListed: true },
  NESTLEIND: { ticker: "NESTLEIND", bseCode: "500790", name: "Nestle India Limited", isDualListed: true },
  NESTLE: { ticker: "NESTLEIND", bseCode: "500790", name: "Nestle India Limited", isDualListed: true },
};

// Known BSE-only scrip prefixes/patterns or symbols
const BSE_ONLY_SYMBOLS = new Set([
  "BSE", "INDAG", "ELIXIR", "SCANPOINT", "VISHAL", "SRESTHA", "INTEGRA"
]);

/**
 * Checks whether a given ticker is BSE-only.
 */
export function isBseOnlyTicker(ticker: string): boolean {
  const clean = ticker.trim().toUpperCase().replace(/\.(NS|BO)$/, "").replace(/^(BSE|BOM|NSE):/, "");
  if (BSE_ONLY_SYMBOLS.has(clean)) return true;
  // If explicitly designated with .BO or BSE: prefix without an NSE equivalent
  if (ticker.toUpperCase().endsWith(".BO") || ticker.toUpperCase().startsWith("BSE:") || ticker.toUpperCase().startsWith("BOM:")) {
    // If it's a known dual-listed equity, it's not strictly BSE-only (can trade on NSE unless analyst wants BSE)
    if (COMMON_EQUITY_MAP[clean]) return false;
    return true;
  }
  return false;
}

/**
 * Resolves the designated exchange for a ticker.
 * Rule:
 * 1. Honors explicit preferredExchange override ("NSE" | "BSE") if provided.
 * 2. Uses BSE when a stock is BSE-only.
 * 3. Defaults to NSE for dual-listed stocks (NSE carries most trading volume in Indian equities).
 */
export function resolveDesignatedExchange(
  ticker: string,
  preferredExchange?: "NSE" | "BSE" | null
): "NSE" | "BSE" {
  if (preferredExchange === "NSE" || preferredExchange === "BSE") {
    return preferredExchange;
  }
  if (isBseOnlyTicker(ticker)) {
    return "BSE";
  }
  const clean = ticker.trim().toUpperCase();
  if (clean.endsWith(".BO") || clean.startsWith("BSE:") || clean.startsWith("BOM:")) {
    const rawSymbol = clean.replace(/\.BO$/, "").replace(/^(BSE|BOM):/, "");
    if (!COMMON_EQUITY_MAP[rawSymbol]) {
      return "BSE";
    }
  }
  // Default to NSE for dual-listed and standard Indian stocks
  return "NSE";
}

/**
 * Resolves a company name or ticker query to an Indian NSE/BSE symbol.
 *
 * Rules:
 * - Default to NSE for stocks listed on both.
 * - Use BSE when a stock is BSE-only.
 * - Allow a per-company override if an analyst prefers the other exchange.
 */
export async function resolveCompanyTicker(
  companyName: string,
  rawTicker?: string,
  optionsOrExchange?: "NSE" | "BSE" | ResolveTickerOptions
): Promise<ResolvedTickerInfo> {
  const preferredExchange: "NSE" | "BSE" | undefined =
    typeof optionsOrExchange === "string"
      ? optionsOrExchange
      : optionsOrExchange?.preferredExchange;

  let cleanTicker = (rawTicker || "").trim().toUpperCase();
  const cleanName = (companyName || "").trim();

  // Strip exchange prefix if present (e.g., "NSE:RELIANCE" -> "RELIANCE")
  let explicitExchange: "NSE" | "BSE" | undefined;
  if (cleanTicker.startsWith("NSE:")) {
    cleanTicker = cleanTicker.replace(/^NSE:/, "");
    explicitExchange = "NSE";
  } else if (cleanTicker.startsWith("BSE:") || cleanTicker.startsWith("BOM:")) {
    cleanTicker = cleanTicker.replace(/^(BSE|BOM):/, "");
    explicitExchange = "BSE";
  } else if (cleanTicker.endsWith(".NS")) {
    cleanTicker = cleanTicker.replace(/\.NS$/, "");
    explicitExchange = "NSE";
  } else if (cleanTicker.endsWith(".BO")) {
    cleanTicker = cleanTicker.replace(/\.BO$/, "");
    explicitExchange = "BSE";
  }

  // 1. Direct match in common map (by ticker or BSE scrip code)
  let item = cleanTicker ? COMMON_EQUITY_MAP[cleanTicker] : undefined;
  if (!item && cleanTicker) {
    // Check if cleanTicker is a BSE scrip code matching a common equity (e.g. "500325")
    const foundByBse = Object.values(COMMON_EQUITY_MAP).find((m) => m.bseCode === cleanTicker);
    if (foundByBse) item = foundByBse;
  }

  if (item) {
    const exchange = preferredExchange || explicitExchange || "NSE";
    const symbol = `${item.ticker}.${exchange === "BSE" ? "BO" : "NS"}`;
    return {
      ticker: item.ticker,
      symbol,
      companyName: item.name,
      exchange,
      isDualListed: item.isDualListed,
      isResolved: true,
    };
  }

  const normalizedNameKey = cleanName.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (normalizedNameKey && COMMON_EQUITY_MAP[normalizedNameKey]) {
    const mapItem = COMMON_EQUITY_MAP[normalizedNameKey];
    const exchange = preferredExchange || explicitExchange || "NSE";
    const symbol = `${mapItem.ticker}.${exchange === "BSE" ? "BO" : "NS"}`;
    return {
      ticker: mapItem.ticker,
      symbol,
      companyName: mapItem.name,
      exchange,
      isDualListed: mapItem.isDualListed,
      isResolved: true,
    };
  }

  // 2. Query Yahoo Finance Search API
  const queriesToTry = [
    cleanName,
    cleanTicker,
    cleanName.replace(/\s+(LIMITED|LTD|INCORPORATED|INC|CORP|CORPORATION|PLC)$/i, "").trim(),
  ].filter(Boolean);

  for (const query of queriesToTry) {
    try {
      const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
          "Accept": "application/json",
        },
        signal: AbortSignal.timeout(2000),
      });

      if (!res.ok) {
        // If Yahoo Finance blocked or returned 403 / 429, don't keep hammering
        if (res.status === 403 || res.status === 429) break;
        continue;
      }

      const data = await res.json();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const quotes: any[] = data?.quotes || [];

      // Find quotes ending with .NS and .BO
      const nseQuote = quotes.find((q) => q.symbol && typeof q.symbol === "string" && q.symbol.endsWith(".NS"));
      const bseQuote = quotes.find((q) => q.symbol && typeof q.symbol === "string" && q.symbol.endsWith(".BO"));
      const isDualListed = Boolean(nseQuote && bseQuote);

      let selectedQuote = null;
      if (preferredExchange === "BSE") {
        selectedQuote = bseQuote || nseQuote;
      } else if (preferredExchange === "NSE") {
        selectedQuote = nseQuote || bseQuote;
      } else if (explicitExchange === "BSE") {
        selectedQuote = bseQuote || nseQuote;
      } else {
        // Default: NSE for dual-listed; BSE only when BSE-only
        selectedQuote = nseQuote || bseQuote;
      }

      if (selectedQuote) {
        const symbol: string = selectedQuote.symbol;
        const exchange: "NSE" | "BSE" = symbol.endsWith(".BO") ? "BSE" : "NSE";
        const ticker = symbol.replace(/\.(NS|BO)$/, "");
        const resolvedName = selectedQuote.longname || selectedQuote.shortname || cleanName || ticker;

        console.log(`[TickerResolver] ✓ Resolved "${query}" -> ${ticker} (${symbol}) [${resolvedName}] (Exchange: ${exchange}, DualListed: ${isDualListed})`);
        return {
          ticker,
          symbol,
          companyName: resolvedName,
          exchange,
          isDualListed,
          isResolved: true,
        };
      }
    } catch (err) {
      console.warn(`[TickerResolver] Search error for "${query}":`, err instanceof Error ? err.message : String(err));
      break;
    }
  }

  // 3. Fallback when search returns nothing
  const fallbackExchange: "NSE" | "BSE" =
    preferredExchange ||
    explicitExchange ||
    (isBseOnlyTicker(cleanTicker) ? "BSE" : "NSE");

  const fallbackTicker = cleanTicker || cleanName.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 10) || "TICKER";
  return {
    ticker: fallbackTicker,
    symbol: `${fallbackTicker}.${fallbackExchange === "BSE" ? "BO" : "NS"}`,
    companyName: cleanName || fallbackTicker,
    exchange: fallbackExchange,
    isDualListed: false,
    isResolved: false,
  };
}
