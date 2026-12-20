import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  isDesktopRuntime,
  getDataDir,
  getPgDataDir,
  getReportsTempDir,
} from "@/lib/runtime";
import {
  ALLOWED_BYOK_PROVIDERS,
  FINANCIAL_DATASET_PROVIDERS,
  LLM_PROVIDERS,
} from "@/lib/byok/providers";
import { createLangChainChatModel } from "@/lib/ai/langchain-service";

describe("Runtime & BYOK configuration", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...prevEnv };
  });

  afterEach(() => {
    process.env = prevEnv;
  });

  it("defaults to web runtime when EQUIGEN_RUNTIME is unset", () => {
    delete process.env.EQUIGEN_RUNTIME;
    delete process.env.NEXT_PUBLIC_EQUIGEN_RUNTIME;
    expect(isDesktopRuntime()).toBe(false);
  });

  it("detects desktop runtime and resolves EQUIGEN_DATA_DIR", () => {
    process.env.EQUIGEN_RUNTIME = "desktop";
    process.env.EQUIGEN_DATA_DIR = "/tmp/equigen-user-data";
    expect(isDesktopRuntime()).toBe(true);
    expect(getDataDir()).toBe("/tmp/equigen-user-data");
    expect(getPgDataDir()).toContain("pgdata");
    expect(getReportsTempDir()).toContain("reports");
  });

  it("exposes both LLM and Financial Dataset BYOK providers", () => {
    expect(LLM_PROVIDERS.map((p) => p.id)).toContain("gemini");
    expect(FINANCIAL_DATASET_PROVIDERS.map((p) => p.id)).toContain("gov_official");
    expect(FINANCIAL_DATASET_PROVIDERS.map((p) => p.id)).toContain("financialdatasets");
    expect(ALLOWED_BYOK_PROVIDERS.length).toBe(
      LLM_PROVIDERS.length + FINANCIAL_DATASET_PROVIDERS.length,
    );
  });

  it("instantiates Gemini chat model with BYOK key", () => {
    const model = createLangChainChatModel({
      provider: "gemini",
      apiKey: "test-gemini-placeholder",
    });
    expect(model).toBeDefined();
  });
});
