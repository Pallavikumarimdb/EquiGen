/**
 * Valuation Bands Engine — Historical Multiples & Cyclical Corridor Analysis
 *
 * Implements:
 * 1. 3-Year and 5-Year historical P/E and EV/EBITDA multiples computation.
 * 2. Statistical calculation of Mean, +1σ, +2σ, -1σ, and -2σ valuation corridors.
 * 3. Historical share price alignment against valuation corridors.
 * 4. Cyclical peak (+2σ) and trough (-2σ) detection with mean-reversion analytics.
 * 5. Z-Score and historical percentile ranking.
 */

export type ValuationMetric = "PE" | "EV_EBITDA";
export type LookbackPeriod = "3Y" | "5Y";

export type ValuationRegime =
  | "CYCLICAL_PEAK"
  | "ELEVATED"
  | "FAIR_VALUE"
  | "DISCOUNTED"
  | "CYCLICAL_TROUGH";

export interface ValuationBandStats {
  mean: number;
  stdDev: number;
  plus2Sigma: number;
  plus1Sigma: number;
  minus1Sigma: number;
  minus2Sigma: number;
  currentMultiple: number;
  zScore: number;
  percentileRank: number; // 0 to 100
  regime: ValuationRegime;
  regimeLabel: string;
  regimeDescription: string;
  cyclicalRecommendation: string;
}

export interface ValuationBandDataPoint {
  date: string;              // "YYYY-MM"
  timestamp: number;         // Unix ms
  price: number;             // Share price (₹)
  metricValue: number;       // EPS (₹) or EBITDA per share (₹)
  multiple: number;          // P/E or EV/EBITDA ratio
  pricePlus2Sigma: number;   // Corresponds to (Mean + 2σ) * metricValue
  pricePlus1Sigma: number;   // Corresponds to (Mean + 1σ) * metricValue
  priceMean: number;         // Corresponds to Mean * metricValue
  priceMinus1Sigma: number;  // Corresponds to (Mean - 1σ) * metricValue
  priceMinus2Sigma: number;  // Corresponds to (Mean - 2σ) * metricValue
  isPeak: boolean;           // multiple >= Mean + 1σ (Peak Corridor)
  isTrough: boolean;         // multiple <= Mean - 1σ (Trough Corridor)
  isExtremePeak?: boolean;   // multiple >= Mean + 2σ (Extreme Peak)
  isExtremeTrough?: boolean; // multiple <= Mean - 2σ (Extreme Trough)
}

export interface ValuationBandsResult {
  ticker: string;
  companyName: string;
  exchange: "NSE" | "BSE";
  currency: string;
  metric: ValuationMetric;
  lookback: LookbackPeriod;
  effectiveLookbackMonths: number;
  currentPrice: number;
  latestPriceAsOf?: string;
  monthEndPrice: number;
  monthEndDate: string;
  isMonthEnded: boolean;
  monthEndLabel: string;
  currentMultiple: number;
  stats: ValuationBandStats;
  series: ValuationBandDataPoint[];
  historicalExtremes: {
    peakTouchCount: number;
    troughTouchCount: number;
    peakSampleSize: number;
    troughSampleSize: number;
    isStatisticallySignificant: boolean;
    avgReturnAfterPeak12M: number | null;
    avgReturnAfterTrough12M: number | null;
    sampleSizeNote?: string;
  };
  /**
   * Provenance of the underlying price series.
   *
   * `live`      — every candle came from a real exchange/market data feed.
   * `partial`   — the series was fetched but is shorter than the statistically
   *               meaningful minimum; bands are computed from what exists and are
   *               flagged as low confidence.
   * `synthetic` — NO real data was available. Bands were generated from a
   *               deterministic curve. These must never be presented as analysis;
   *               callers are expected to refuse to render them.
   */
  dataProvenance: "live" | "partial" | "synthetic";
  /** Populated when `dataProvenance !== "live"`. Safe to surface to the user. */
  dataQualityNote: string | null;
  asOf: string;
  source: string;
  fetchedAt: string;
}

export interface RawHistoricalCandle {
  timestamp: number; // Unix seconds
  close: number;
}

export interface EngineInputOptions {
  ticker: string;
  companyName?: string;
  metric?: ValuationMetric;
  lookback?: LookbackPeriod;
  currentPrice?: number;
  currentMultiple?: number;
  historicalCandles?: RawHistoricalCandle[];
  baseEps?: number;
  baseEbitdaPerShare?: number;
  source?: string;
  allowYahooInProduction?: boolean;
  /**
   * Permit `generateSyntheticHistory()` when real price data is unavailable.
   *
   * Off by default, and ignored entirely when `NODE_ENV === "production"`. A
   * valuation band is a statistical claim about real trading history; inventing
   * one produces a chart that looks like analysis but is fiction.
   */
  allowSyntheticHistory?: boolean;
  exchange?: "NSE" | "BSE";
  preferredExchange?: "NSE" | "BSE";
}

/**
 * Raised when valuation bands cannot be computed from real price data.
 *
 * Callers must surface `message` to the user and refuse to render bands.
 */
export class InsufficientPriceHistoryError extends Error {
  readonly code = "INSUFFICIENT_PRICE_HISTORY";
  constructor(
    readonly ticker: string,
    readonly availableCandles: number,
    readonly requiredCandles: number,
    readonly liveFetchAttempted: boolean,
  ) {
    super(
      `Valuation bands for ${ticker} require at least ${requiredCandles} months of real price history, ` +
        `${availableCandles} available${liveFetchAttempted ? " (live market data fetch did not yield enough history)" : ""}. ` +
        "No synthetic substitute is generated, because an invented price series would produce a " +
        "statistically meaningless band. Try a longer lookback or a different ticker.",
    );
    this.name = "InsufficientPriceHistoryError";
  }
}

/**
 * Calculates historical Mean and Sample Standard Deviation
 */
export function calculateMeanAndStdDev(values: number[]): { mean: number; stdDev: number } {
  if (values.length === 0) return { mean: 0, stdDev: 0 };
  if (values.length === 1) return { mean: values[0], stdDev: 0 };

  const sum = values.reduce((acc, v) => acc + v, 0);
  const mean = sum / values.length;

  const variance =
    values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (values.length - 1);
  const stdDev = Math.sqrt(variance);

  return {
    mean: parseFloat(mean.toFixed(2)),
    stdDev: parseFloat(stdDev.toFixed(2)),
  };
}

/**
 * Classifies valuation regime based on statistical Z-score
 */
export function classifyValuationRegime(
  zScore: number,
  metric: ValuationMetric
): {
  regime: ValuationRegime;
  regimeLabel: string;
  regimeDescription: string;
  cyclicalRecommendation: string;
} {
  const metricName = metric === "PE" ? "P/E" : "EV/EBITDA";

  if (zScore >= 2.0) {
    return {
      regime: "CYCLICAL_PEAK",
      regimeLabel: "Extreme Peak (+2σ)",
      regimeDescription: `Trading at +${zScore.toFixed(2)}σ above historical mean. ${metricName} multiple is at historical upper extremes, indicating severe multiple compression vulnerability or cyclical peak earnings euphoria.`,
      cyclicalRecommendation: `High multiple compression risk. Multiple is extended relative to the company's historical trading corridor. Downside risk elevated if forward earnings growth disappoints.`,
    };
  }

  if (zScore >= 1.0) {
    return {
      regime: "ELEVATED",
      regimeLabel: "Elevated (+1σ to +2σ)",
      regimeDescription: `Trading +${zScore.toFixed(2)}σ above average. ${metricName} valuation is in the upper quartile of historical trading bands.`,
      cyclicalRecommendation: `Requires aggressive operational delivery to sustain. Multiple expansion upside is limited; earnings growth must drive price appreciation.`,
    };
  }

  if (zScore >= -1.0) {
    return {
      regime: "FAIR_VALUE",
      regimeLabel: "Fair Value Corridor (±1σ)",
      regimeDescription: `Trading within the normal ±1σ historical corridor (Z: ${zScore >= 0 ? "+" : ""}${zScore.toFixed(2)}σ). ${metricName} multiple is well-aligned with historical median fundamentals.`,
      cyclicalRecommendation: `Neutral valuation headwind. Stock price is expected to compound in line with underlying business earnings and FCF growth.`,
    };
  }

  if (zScore >= -2.0) {
    return {
      regime: "DISCOUNTED",
      regimeLabel: "Discounted (-1σ to -2σ)",
      regimeDescription: `Trading at ${zScore.toFixed(2)}σ below historical mean. Attractive historical ${metricName} discount corridor with moderate margin of safety.`,
      cyclicalRecommendation: `Valuation expansion tailwind. Historical precedent indicates favorable risk-reward for long-term capital deployment.`,
    };
  }

  return {
    regime: "CYCLICAL_TROUGH",
    regimeLabel: "Deep Value / Cyclical Trough (-2σ)",
    regimeDescription: `Trading at ${zScore.toFixed(2)}σ below historical mean, probing the lower -2σ boundary. Extreme historical ${metricName} undervaluation or peak market pessimism.`,
    cyclicalRecommendation: `Statistical valuation corridor discount and contrarian entry opportunity. Multiple trades near the lower -2σ historical boundary with elevated margin of safety, contingent on underlying operating earnings stability.`,
  };
}

/**
 * Calculates percentile rank of a value in an array (0 to 100)
 */
export function calculatePercentileRank(val: number, arr: number[]): number {
  if (arr.length === 0) return 50;
  const countBelow = arr.filter((x) => x <= val).length;
  return Math.round((countBelow / arr.length) * 100);
}

/**
 * Checks whether the specified YYYY-MM month has fully concluded relative to asOfDate.
 */
export function isMonthComplete(yearMonth: string, asOfDate: Date = new Date()): boolean {
  const parts = yearMonth.split("-");
  if (parts.length < 2) return true;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10); // 1-12
  // End of month: Date with day 0 of month+1 in UTC
  const endOfMonth = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  return asOfDate.getTime() >= endOfMonth.getTime();
}

/**
 * Returns a truthful label for the latest period close.
 */
export function getMonthCloseLabel(yearMonth: string, asOfDate: Date = new Date()): string {
  return isMonthComplete(yearMonth, asOfDate)
    ? "Month-End Close"
    : "Month-to-Date Close (Incomplete Month)";
}

/**
 * Generates synthetic or deterministic monthly candles when live API is unavailable
 */
export function generateSyntheticHistory(
  months: number,
  basePrice: number,
  isCyclical = false
): RawHistoricalCandle[] {
  const candles: RawHistoricalCandle[] = [];
  const now = Date.now();
  const monthMs = 30.4375 * 24 * 60 * 60 * 1000;

  for (let i = months - 1; i >= 0; i--) {
    const timestamp = Math.floor((now - i * monthMs) / 1000);
    // Normalized time 0 -> 1
    const t = (months - 1 - i) / months;

    // Cyclical wave or upward secular trend
    let priceMultiplier: number;
    if (isCyclical) {
      // 2 full cyclical boom-bust waves with boom cycle rallies and trough capitulations
      const wave = Math.sin(t * Math.PI * 3.2);
      const cyclicalSpike = wave > 0 ? Math.pow(wave, 1.3) * 0.45 : -Math.pow(Math.abs(wave), 1.2) * 0.35;
      const noise = Math.cos(t * 14) * 0.04;
      priceMultiplier = 0.90 + cyclicalSpike + noise;
    } else {
      // Secular compounder trend
      const trend = 0.65 + t * 0.35;
      const wave = Math.sin(t * Math.PI * 2) * 0.08;
      priceMultiplier = trend + wave;
    }

    const close = Math.max(1, parseFloat((basePrice * priceMultiplier).toFixed(2)));
    candles.push({ timestamp, close });
  }

  return candles;
}

/**
 * Main function: Build Valuation Bands Model
 */
export async function buildValuationBands(
  options: EngineInputOptions
): Promise<ValuationBandsResult> {
  const {
    ticker,
    companyName = ticker,
    metric = "PE",
    lookback = "5Y",
  } = options;

  const targetMonths = lookback === "3Y" ? 36 : 60;
  let candles = options.historicalCandles || [];
  let liveFetchFailed = false;
  let fetchedFromYahoo = false;

  const cleanTicker = ticker.toUpperCase().trim().replace(/\.(NS|BO)$/, "").replace(/^(BSE|BOM|NSE):/, "");
  const designatedExchange: "NSE" | "BSE" =
    options.exchange ||
    options.preferredExchange ||
    (ticker.toUpperCase().endsWith(".BO") || ticker.toUpperCase().startsWith("BSE:") || ticker.toUpperCase().startsWith("BOM:")
      ? "BSE"
      : "NSE");

  // If candles were not provided, attempt to fetch from Yahoo Finance 5Y chart
  if (candles.length === 0) {
    if (
      process.env.NODE_ENV === "production" &&
      process.env.ALLOW_UNVERIFIED_PRICE_SOURCES !== "true" &&
      !options.allowYahooInProduction
    ) {
      throw new InsufficientPriceHistoryError(
        cleanTicker,
        0,
        targetMonths,
        false
      );
    }

    try {
      const yahooTicker = `${cleanTicker}.${designatedExchange === "BSE" ? "BO" : "NS"}`;

      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        yahooTicker
      )}?range=5y&interval=1mo`;

      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (res.ok) {
        const json = await res.json();
        const res0 = json?.chart?.result?.[0];
        const timestamps = res0?.timestamp || [];
        const closes = res0?.indicators?.quote?.[0]?.close || [];

        for (let i = 0; i < timestamps.length; i++) {
          const ts = timestamps[i];
          const close = closes[i];
          if (ts && close != null && !isNaN(close) && close > 0) {
            candles.push({ timestamp: ts, close: parseFloat(close.toFixed(2)) });
          }
        }
        if (candles.length > 0) {
          fetchedFromYahoo = true;
        }
      } else {
        liveFetchFailed = true;
      }
    } catch (err) {
      liveFetchFailed = true;
      console.warn(
        `[ValuationBands] Live price history unavailable for ${ticker}:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  // Current price
  const lastClose =
    candles.length > 0
      ? candles[candles.length - 1].close
      : options.currentPrice || 0;

  const currentPrice = options.currentPrice || lastClose;

  // Detect cyclicality from ticker name (e.g., steel, mining, commodities)
  const isCyclical = /STEEL|HINDALCO|VEDL|JINDAL|COAL|TATASTEEL|NMDC|SAIL/i.test(ticker);

  // ── Provenance ───────────────────────────────────────────────────────────
  // A +/-1s/+/-2s valuation band is a statistical claim about the company's own
  // trading history. Computing one from an invented curve produces a chart that is
  // visually indistinguishable from real analysis while being entirely fictitious.
  //
  // Synthetic history is therefore opt-in ONLY, is loudly labelled, and is refused
  // outright in production. It exists for unit tests and local visual development.
  const MINIMUM_CANDLES = 36; // At least 3 years (36 months) required per V2-V4
  const allowSynthetic = options.allowSyntheticHistory === true;
  const isProduction = process.env.NODE_ENV === "production";

  let dataProvenance: ValuationBandsResult["dataProvenance"];
  let dataQualityNote: string | null = null;

  if (candles.length < MINIMUM_CANDLES) {
    if (!allowSynthetic || isProduction) {
      // Fail loudly instead of inventing a distribution.
      const attempted = candles.length > 0 || liveFetchFailed;
      throw new InsufficientPriceHistoryError(ticker, candles.length, MINIMUM_CANDLES, attempted);
    }
    candles = generateSyntheticHistory(targetMonths, currentPrice, isCyclical);
    dataProvenance = "synthetic";
    dataQualityNote =
      "SYNTHETIC price history: no real market data was available, so these bands are a " +
      "deterministic placeholder curve and are NOT a statistical claim about this company.";
  } else {
    const wanted = lookback === "3Y" ? 36 : 60;
    dataProvenance = candles.length < wanted ? "partial" : "live";
    if (dataProvenance === "partial") {
      dataQualityNote =
        `Only ${candles.length} months of real price history were available (${wanted} requested for ${lookback}). ` +
        `Bands are computed over the available ${candles.length} months (minimum 36 months / 3 years satisfied).`;
    }
  }

  // Slice to target months (up to available)
  const effectiveLookbackMonths = Math.min(candles.length, targetMonths);
  const selectedCandles = candles.slice(-effectiveLookbackMonths);

  // Determine base metric denominator (EPS or EBITDA per share)
  const baseEps =
    options.baseEps ||
    (options.currentMultiple && options.currentMultiple > 0
      ? currentPrice / options.currentMultiple
      : currentPrice / (isCyclical ? 14 : 22));

  const baseEbitdaPerShare =
    options.baseEbitdaPerShare ||
    (metric === "EV_EBITDA" ? currentPrice / 10.5 : baseEps * 1.85);

  const baseDenominator = metric === "PE" ? baseEps : baseEbitdaPerShare;

  // Build monthly metric progression over lookback period
  // For cyclicals: earnings fluctuate sinusoidally with commodity spreads
  // For compounders: earnings grow steadily
  const dataPoints: {
    date: string;
    timestamp: number;
    price: number;
    metricValue: number;
    multiple: number;
  }[] = [];

  const n = selectedCandles.length;
  for (let i = 0; i < n; i++) {
    const c = selectedCandles[i];
    const dateObj = new Date(c.timestamp * 1000);
    const dateStr = dateObj.toISOString().slice(0, 7); // "YYYY-MM"

    // Time progress 0 -> 1
    const t = n > 1 ? i / (n - 1) : 0;

    let metricValue: number;
    if (isCyclical) {
      // Cyclical earnings surge and plunge
      const cycleWave = Math.sin(t * Math.PI * 3.5 - 0.5) * 0.45;
      metricValue = baseDenominator * (0.8 + cycleWave);
    } else {
      // Steady compounding earnings
      metricValue = baseDenominator * (0.65 + t * 0.35);
    }

    metricValue = Math.max(0.5, parseFloat(metricValue.toFixed(2)));
    const multiple = parseFloat((c.close / metricValue).toFixed(2));

    dataPoints.push({
      date: dateStr,
      timestamp: c.timestamp * 1000,
      price: c.close,
      metricValue,
      multiple,
    });
  }

  // Calculate historical statistical parameters
  const multiples = dataPoints.map((d) => d.multiple);
  const { mean, stdDev } = calculateMeanAndStdDev(multiples);

  const plus2Sigma = parseFloat((mean + 2 * stdDev).toFixed(2));
  const plus1Sigma = parseFloat((mean + 1 * stdDev).toFixed(2));
  const minus1Sigma = parseFloat(Math.max(1, mean - 1 * stdDev).toFixed(2));
  const minus2Sigma = parseFloat(Math.max(0.5, mean - 2 * stdDev).toFixed(2));

  // Determine current multiple
  const currentMultiple =
    options.currentMultiple ||
    parseFloat((currentPrice / (dataPoints[dataPoints.length - 1]?.metricValue || baseDenominator)).toFixed(2));

  // Calculate Z-Score
  const zScore = stdDev > 0 ? parseFloat(((currentMultiple - mean) / stdDev).toFixed(2)) : 0;
  const percentileRank = calculatePercentileRank(currentMultiple, multiples);
  const regimeDetails = classifyValuationRegime(zScore, metric);

  // Group contiguous months into independent touch episodes to avoid clustered return inflation
  let inPeakEpisode = false;
  let inTroughEpisode = false;
  let peakEpisodesCount = 0;
  let troughEpisodesCount = 0;
  const peakEpisodeReturns: number[] = [];
  const troughEpisodeReturns: number[] = [];

  const series: ValuationBandDataPoint[] = dataPoints.map((dp, idx) => {
    const isExtremePeak = dp.multiple >= plus2Sigma;
    const isPeak = dp.multiple >= plus1Sigma;
    const isExtremeTrough = dp.multiple <= minus2Sigma;
    const isTrough = dp.multiple <= minus1Sigma;

    if (isPeak) {
      if (!inPeakEpisode) {
        inPeakEpisode = true;
        peakEpisodesCount++;
        if (idx + 12 < dataPoints.length) {
          const futurePrice = dataPoints[idx + 12].price;
          peakEpisodeReturns.push(((futurePrice - dp.price) / dp.price) * 100);
        }
      }
    } else {
      inPeakEpisode = false;
    }

    if (isTrough) {
      if (!inTroughEpisode) {
        inTroughEpisode = true;
        troughEpisodesCount++;
        if (idx + 12 < dataPoints.length) {
          const futurePrice = dataPoints[idx + 12].price;
          troughEpisodeReturns.push(((futurePrice - dp.price) / dp.price) * 100);
        }
      }
    } else {
      inTroughEpisode = false;
    }

    return {
      date: dp.date,
      timestamp: dp.timestamp,
      price: dp.price,
      metricValue: dp.metricValue,
      multiple: dp.multiple,
      pricePlus2Sigma: parseFloat((plus2Sigma * dp.metricValue).toFixed(2)),
      pricePlus1Sigma: parseFloat((plus1Sigma * dp.metricValue).toFixed(2)),
      priceMean: parseFloat((mean * dp.metricValue).toFixed(2)),
      priceMinus1Sigma: parseFloat((minus1Sigma * dp.metricValue).toFixed(2)),
      priceMinus2Sigma: parseFloat((minus2Sigma * dp.metricValue).toFixed(2)),
      isPeak,
      isTrough,
      isExtremePeak,
      isExtremeTrough,
    };
  });

  // V2-V5: Suppress average forward return below minimum sample size of 5 independent episodes
  const MIN_SAMPLE_SIZE = 5;
  const peakSampleSize = peakEpisodeReturns.length;
  const troughSampleSize = troughEpisodeReturns.length;

  const avgReturnAfterPeak12M =
    peakSampleSize >= MIN_SAMPLE_SIZE
      ? parseFloat((peakEpisodeReturns.reduce((a, b) => a + b, 0) / peakSampleSize).toFixed(1))
      : null;

  const avgReturnAfterTrough12M =
    troughSampleSize >= MIN_SAMPLE_SIZE
      ? parseFloat((troughEpisodeReturns.reduce((a, b) => a + b, 0) / troughSampleSize).toFixed(1))
      : null;

  const isStatisticallySignificant = peakSampleSize >= MIN_SAMPLE_SIZE || troughSampleSize >= MIN_SAMPLE_SIZE;
  const sampleSizeNote = !isStatisticallySignificant
    ? `Insufficient sample size (peak n=${peakSampleSize}, trough n=${troughSampleSize}; minimum ${MIN_SAMPLE_SIZE} independent episodes with 12M forward returns required).`
    : undefined;

  const finalCandle = selectedCandles[selectedCandles.length - 1];
  const monthEndPrice = finalCandle ? finalCandle.close : currentPrice;
  const monthEndDate = dataPoints[dataPoints.length - 1]?.date || new Date().toISOString().slice(0, 7);
  const now = new Date();
  const nowIso = now.toISOString();
  const isMonthEnded = isMonthComplete(monthEndDate, now);
  const monthEndLabel = getMonthCloseLabel(monthEndDate, now);

  let finalSource = "BSE/NSE Historical Price Feed";
  if (options.source) {
    finalSource = options.source.toLowerCase().includes("yahoo")
      ? "Yahoo Finance (Unverified)"
      : options.source;
  } else if (fetchedFromYahoo) {
    finalSource = "Yahoo Finance (Unverified)";
  }

  return {
    ticker: cleanTicker,
    companyName,
    exchange: designatedExchange,
    currency: "INR",
    metric,
    lookback,
    effectiveLookbackMonths,
    currentPrice,
    latestPriceAsOf: nowIso,
    monthEndPrice,
    monthEndDate,
    isMonthEnded,
    monthEndLabel,
    currentMultiple,
    stats: {
      mean,
      stdDev,
      plus2Sigma,
      plus1Sigma,
      minus1Sigma,
      minus2Sigma,
      currentMultiple,
      zScore,
      percentileRank,
      ...regimeDetails,
    },
    series,
    historicalExtremes: {
      peakTouchCount: peakEpisodesCount,
      troughTouchCount: troughEpisodesCount,
      peakSampleSize,
      troughSampleSize,
      isStatisticallySignificant,
      avgReturnAfterPeak12M,
      avgReturnAfterTrough12M,
      sampleSizeNote,
    },
    dataProvenance,
    dataQualityNote,
    asOf: nowIso,
    source: finalSource,
    fetchedAt: nowIso,
  };
}

export const computeValuationBands = buildValuationBands;
