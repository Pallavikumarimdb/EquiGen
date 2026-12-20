import { ChatGroq } from "@langchain/groq";
import { ChatOpenAI } from "@langchain/openai";
import { ChatAnthropic } from "@langchain/anthropic";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { EquityResearchData } from "@/types";
import { AIExtractionResult } from "./schema";
import { runOrResumeResearchPipeline } from "./langgraph-pipeline";
import { isSafeOutboundUrl } from "@/lib/utils/ssrf-guard";

export interface AIServiceOptions {
  provider: "groq" | "openai" | "openrouter" | "ollama" | "anthropic" | "gemini";
  modelName?: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
}

/**
 * Central factory to instantiate LangChain chat models for Groq, OpenRouter, Ollama, Anthropic, Gemini, and OpenAI.
 * Automatically injects user BYOK (Bring-Your-Own-Key) credentials or falls back to system env keys.
 */
export function createLangChainChatModel(options: AIServiceOptions): BaseChatModel {
  const provider = options.provider || "groq";
  const apiKey =
    options.apiKey ||
    (provider === "groq"
      ? process.env.GROQ_API_KEY
      : provider === "openrouter"
        ? process.env.OPENROUTER_API_KEY
        : provider === "anthropic"
          ? process.env.ANTHROPIC_API_KEY
          : provider === "gemini"
            ? (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)
            : provider === "ollama"
              ? (options.apiKey || "ollama")
              : process.env.OPENAI_API_KEY);

  if (!apiKey && provider !== "ollama") {
    throw new Error(`API key for provider "${provider}" is not configured.`);
  }

  const temperature = options.temperature ?? 0.1;
  const maxTokens = options.maxTokens ?? 4096;

  switch (provider) {
    case "groq":
      return new ChatGroq({
        apiKey: apiKey!,
        model: options.modelName || "openai/gpt-oss-120b",
        temperature,
        maxTokens,
        maxRetries: 3,
      });

    case "ollama": {
      if (options.baseUrl && !isSafeOutboundUrl(options.baseUrl) && !options.baseUrl.includes("localhost") && !options.baseUrl.includes("127.0.0.1")) {
        throw new Error("Prohibited or internal baseUrl rejected for SSRF protection.");
      }
      const ollamaBaseUrl = options.baseUrl || process.env.OLLAMA_BASE_URL || "http://localhost:11434/v1";
      return new ChatOpenAI({
        apiKey: apiKey || "ollama",
        configuration: {
          baseURL: ollamaBaseUrl.endsWith("/v1")
            ? ollamaBaseUrl
            : `${ollamaBaseUrl.replace(/\/+$/, "")}/v1`,
        },
        modelName: options.modelName || "llama3.3",
        temperature,
        maxTokens,
        maxRetries: 2,
      });
    }

    case "anthropic": {
      return new ChatAnthropic({
        apiKey: apiKey!,
        modelName: options.modelName || "claude-3-5-sonnet-20241022",
        temperature,
        maxTokens,
        maxRetries: 3,
      });
    }

    case "openrouter":
      return new ChatOpenAI({
        apiKey: apiKey!,
        configuration: {
          baseURL: "https://openrouter.ai/api/v1",
          defaultHeaders: {
            "HTTP-Referer": "https://equigen.ai",
            "X-Title": "EquiGen",
          },
        },
        model: options.modelName || "meta-llama/llama-3.3-70b-instruct:free",
        temperature,
        maxTokens,
        maxRetries: 3,
      });

    case "gemini":
      return new ChatOpenAI({
        apiKey: apiKey!,
        configuration: {
          baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
        },
        modelName: options.modelName || "gemini-2.5-flash",
        temperature,
        maxTokens,
        maxRetries: 3,
      });

    case "openai":
      return new ChatOpenAI({
        apiKey: apiKey!,
        model: options.modelName || "gpt-4o-mini",
        temperature,
        maxTokens,
        maxRetries: 3,
      });

    default:
      throw new Error(`Unsupported AI model provider: ${provider}`);
  }
}

/**
 * Normalizes a financial metric series to crore (Cr).
 * If the unit is million/mn/m, converts by dividing value by 10 (10 million = 1 crore).
 * Returns the series with values in crore and unit set to "Cr".
 */
function normalizeUnitToCrore(
  series: { period: string; value: string | number; unit?: string }[] | null | undefined,
): { period: string; value: number; unit: string }[] {
  if (!series) return [];
  return series.map((item) => {
    const rawVal = typeof item.value === "number" ? item.value : parseFloat(String(item.value).replace(/[^\d.-]/g, "")) || 0;
    const unit = (item.unit || "Cr").toLowerCase().trim();
    // Common million indicators: million, mn, m, inr mn, inr million, rs mn, rs million
    const isMillion = /^(million|mn|m|inr\s*mn|inr\s*million|rs\.?\s*mn|rs\.?\s*million|₹\s*mn|₹\s*million)$/i.test(unit);
    const valueCr = isMillion ? rawVal / 10 : rawVal;
    return { period: item.period, value: parseFloat(valueCr.toFixed(2)), unit: "Cr" };
  });
}

export class LangChainAIService {
  /**
   * Instantiates the correct LangChain model wrapper based on the selected provider.
   */
  public getModel(options: AIServiceOptions): BaseChatModel {
    return createLangChainChatModel(options);
  }

  /**
   * Maps raw schema outputs to the full EquityResearchData structure.
   */
  private mapToEquityResearchData(
    aiResult: AIExtractionResult,
  ): EquityResearchData {
    const currentPrice = aiResult.currentPrice ?? null;
    const targetPrice = aiResult.targetPrice ?? null;

    let upsidePotential: number | null = null;
    if (currentPrice !== null && targetPrice !== null && currentPrice > 0) {
      upsidePotential = parseFloat(
        (((targetPrice - currentPrice) / currentPrice) * 100).toFixed(2),
      );
    }

    const incomeStatement = [
      ...normalizeUnitToCrore(aiResult.revenue).map((r) => ({
        label: "Revenue",
        value: r.value,
        period: r.period,
        unit: r.unit,
      })),
      ...normalizeUnitToCrore(aiResult.ebitda).map((e) => ({
        label: "EBITDA",
        value: e.value,
        period: e.period,
        unit: e.unit,
      })),
      ...normalizeUnitToCrore(aiResult.pat).map((p) => ({
        label: "PAT",
        value: p.value,
        period: p.period,
        unit: p.unit,
      })),
    ];

    const p1h = aiResult.pageOneHighlights || [];
    const p2h = aiResult.pageTwoHighlights || [];

    // Coalesce companyData from nested object + root-level fallbacks
    // (LLM sometimes emits these at the root level instead of nesting them)
    const resolvedCompanyData = {
      marketCap: aiResult.companyData?.marketCap ?? aiResult.marketCap ?? null,
      highLow52W: aiResult.companyData?.highLow52W ?? aiResult.highLow52W ?? null,
      enterpriseValue: aiResult.companyData?.enterpriseValue ?? aiResult.companyData?.ev ?? aiResult.enterpriseValue ?? aiResult.ev ?? null,
      ev: aiResult.companyData?.ev ?? aiResult.ev ?? null,
      outstandingShares: aiResult.companyData?.outstandingShares ?? aiResult.outstandingShares ?? null,
      freeFloat: aiResult.companyData?.freeFloat ?? aiResult.freeFloat ?? null,
      dividendYield: aiResult.companyData?.dividendYield ?? aiResult.dividendYield ?? null,
      avgVolume6m: aiResult.companyData?.avgVolume6m ?? aiResult.companyData?.avgVolume ?? aiResult.avgVolume6m ?? aiResult.avgVolume ?? null,
      avgVolume: aiResult.companyData?.avgVolume ?? aiResult.avgVolume ?? null,
      beta: aiResult.companyData?.beta ?? aiResult.beta ?? null,
      faceValue: aiResult.companyData?.faceValue ?? aiResult.faceValue ?? null,
    };
    // Only set companyData if at least one field has a real value
    const hasAnyCompanyData = Object.values(resolvedCompanyData).some((v) => v != null);
    const companyData = hasAnyCompanyData ? resolvedCompanyData : null;

    return {
      company: {
        name: aiResult.companyName || "Unknown Company",
        ticker:
          aiResult.ticker ||
          (aiResult.companyName || "UNKN").substring(0, 4).toUpperCase(),
        sector: aiResult.sector || undefined,
        industry: aiResult.industry || undefined,
        reportDate: new Date().toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
      },
      recommendation: {
        rating: aiResult.recommendation,
        currentPrice,
        targetPrice,
        upsidePotential,
        rationale: p1h.slice(0, 3),
        currentPriceSource: aiResult.currentPriceSource ?? null,
      },
      executiveSummary:
        aiResult.investmentThesis || "No investment thesis provided.",
      keyFinancials: {
        incomeStatement,
        balanceSheet: [],
        cashFlow: [],
      },
      valuationAnalysis: aiResult.outlook || "No valuation outlook provided.",
      investmentRisks: aiResult.risks || [],
      swotAnalysis: {
        strengths: p1h.slice(0, 4),
        weaknesses: (aiResult.risks || []).slice(0, 4),
        opportunities: aiResult.futureGrowth ? [aiResult.futureGrowth] : [],
        threats: [],
      },
      narrativeSummary: p2h.join("\n\n") || aiResult.narrativeSummary,
      industryOverview: aiResult.industryOverview,
      businessOverview: aiResult.businessOverview,
      futureGrowth: aiResult.futureGrowth,

      // Map EquiGen report fields
      nseCode: aiResult.nseCode,
      bseCode: aiResult.bseCode,
      bloombergCode: aiResult.bloombergCode,
      timeFrame: aiResult.timeFrame || "12 Months",
      stockType: aiResult.stockType || "Large Cap",
      companyData,
      shareholding: aiResult.shareholding,
      promoterPledge: aiResult.promoterPledge,
      pricePerformance: aiResult.pricePerformance,
      estimates: aiResult.estimates,
      quarterlyFinancials: aiResult.quarterlyFinancials,
      detailedFinancials: aiResult.detailedFinancials,
      recommendationSummary: aiResult.recommendationSummary,
      sensexValue: aiResult.sensexValue,
      fiveYearSummary: aiResult.fiveYearSummary,
    };
  }

  /**
   * Executes structured data extraction using LangChain and withStructuredOutput.
   */
  public async extractFinancialData(
    companyName: string,
    rawText: string,
    options: AIServiceOptions = { provider: "groq" },
  ): Promise<EquityResearchData> {
    const jobId =
      "job_" + Math.random().toString(36).substring(2, 9) + "_" + Date.now();
    return this.extractOrResumeFinancialData(
      jobId,
      companyName,
      rawText,
      options,
      false,
    );
  }

  /**
   * Executes or resumes a stateful extraction job using LangGraph intermediate progress checkpointing.
   */
  public async extractOrResumeFinancialData(
    jobId: string,
    companyName?: string,
    rawText?: string,
    options: AIServiceOptions = { provider: "groq" },
    resume = false,
  ): Promise<EquityResearchData> {
    try {
      const response = await runOrResumeResearchPipeline(
        jobId,
        companyName,
        rawText,
        options,
        resume,
      );
      return this.mapToEquityResearchData(response);
    } catch (error) {
      console.error("LangGraph stateful research extraction failed:", error);
      // Let RateLimitError bubble up directly so it can trigger the HTTP 429 response flow
      if (error && typeof error === "object" && "retryAfterSeconds" in error) {
        throw error;
      }
      throw new Error(
        `AI Extraction Pipeline Failed: ${error instanceof Error ? error.message : "Unknown Error"}`,
      );
    }
  }
}

export const langchainAIService = new LangChainAIService();
