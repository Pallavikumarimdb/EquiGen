"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  User,
  Key,
  Shield,
  Building2,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Save,
  LogOut,
  Cpu,
  BarChart3,
  Sparkles,
  Terminal,
  Copy,
  Database,
} from "lucide-react";
import { FINANCIAL_DATASET_PROVIDERS } from "@/lib/byok/providers";

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  sebiRegNo: string | null;
  orgName?: string;
  orgId?: string;
}

type SettingsTab = "profile" | "keys" | "mcp" | "compliance";

export default function UserSettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>("keys");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [_loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Profile Form
  const [userName, setUserName] = useState("");
  const [userSebi, setUserSebi] = useState("");

  // MCP API Keys State (eq_...)
  const [mcpKeys, setMcpKeys] = useState<Array<{ id: string; name: string; keyPrefix: string; createdAt: string; revokedAt: string | null }>>([]);
  const [newMcpKeyName, setNewMcpKeyName] = useState("Claude / Cursor MCP");
  const [creatingMcpKey, setCreatingMcpKey] = useState(false);
  const [createdMcpKey, setCreatedMcpKey] = useState<string | null>(null);

  // Financial Data Source Switcher State
  const [activeDataSource, setActiveDataSource] = useState("gov_official");
  const [selectedDataSource, setSelectedDataSource] = useState("gov_official");
  const [datasetKeyInput, setDatasetKeyInput] = useState("");
  const [savingDataset, setSavingDataset] = useState(false);

  // AI Provider & Keys State
  const [defaultProvider, setDefaultProvider] = useState("groq");
  const [defaultModel, setDefaultModel] = useState("openai/gpt-oss-120b");

  const [keysConfigured, setKeysConfigured] = useState<Record<string, boolean>>({
    groq: false,
    openrouter: false,
    openai: false,
    anthropic: false,
    ollama: false,
  });

  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({
    groq: "",
    openrouter: "",
    openai: "",
    anthropic: "",
    ollama: "",
  });

  const [showKey, setShowKey] = useState<Record<string, boolean>>({
    groq: false,
    openrouter: false,
    openai: false,
    anthropic: false,
    ollama: false,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "profile" || tabParam === "keys" || tabParam === "mcp" || tabParam === "compliance") {
        setActiveTab(tabParam);
      }
    }
    fetchUserData();
    fetchKeysStatus();
  }, []);

  const fetchUserData = async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          setUser(data.user);
          setUserName(data.user.name || "");
          setUserSebi(data.user.sebiRegNo || "");
        }
      }
      const tkRes = await fetch("/api/settings/tenant-keys");
      if (tkRes.ok) {
        const tkData = await tkRes.json();
        setMcpKeys(Array.isArray(tkData.keys) ? tkData.keys : []);
      }
    } catch {
      // Fallback demo user
      const demoUser: UserProfile = {
        id: "demo-user",
        name: "Pallavi Kumari",
        email: "pallavi@equigen.ai",
        role: "analyst",
        sebiRegNo: "",
        orgName: "",
      };
      setUser(demoUser);
      setUserName(demoUser.name);
      setUserSebi(demoUser.sebiRegNo || "");
    } finally {
      setLoading(false);
    }
  };

  const fetchKeysStatus = async () => {
    const configuredMap: Record<string, boolean> = {};
    try {
      const res = await fetch("/api/settings/keys?all=1");
      if (res.ok) {
        const data = await res.json();
        Object.assign(configuredMap, data.configured || {});
        if (typeof data.activeDataSource === "string") {
          setActiveDataSource(data.activeDataSource);
          setSelectedDataSource(data.activeDataSource);
        }
      }
    } catch {
      // ignore
    }
    setKeysConfigured(configuredMap);

    // Load non-secret UI preferences and purge any legacy plaintext API keys from localStorage
    try {
      for (const legacyKey of [
        "equigen_groq_api_key",
        "equigen_openai_api_key",
        "equigen_openrouter_api_key",
        "equigen_anthropic_api_key",
      ]) {
        localStorage.removeItem(legacyKey);
      }
      const localOllama = localStorage.getItem("equigen_ollama_base_url");
      const localProvider = localStorage.getItem("equigen_ai_provider");
      const localModel = localStorage.getItem("equigen_groq_model");

      if (localProvider) setDefaultProvider(localProvider);
      if (localModel) setDefaultModel(localModel);

      setKeyInputs((prev) => ({
        ...prev,
        ollama: localOllama || prev.ollama || "http://localhost:11434",
      }));
    } catch {
      // ignore
    }
  };

  const [savingProfile, setSavingProfile] = useState(false);

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    setSaveSuccess(null);
    setSaveError(null);

    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: userName,
          sebiRegNo: userSebi,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Failed to save profile changes.");
      }

      if (data.user) {
        setUser((prev) => prev ? { ...prev, name: data.user.name, sebiRegNo: data.user.sebiRegNo } : data.user);
      }
      setSaveSuccess("Profile and SEBI registration credentials saved successfully.");
      setTimeout(() => setSaveSuccess(null), 4000);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Error saving profile");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveKey = async (provider: string) => {
    setSavingKey(provider);
    setSaveSuccess(null);
    setSaveError(null);

    const val = keyInputs[provider]?.trim() || "";

    try {
      const res = await fetch("/api/settings/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: val }),
      });

      if (res.ok) {
        setKeysConfigured((prev) => ({ ...prev, [provider]: !!val }));
        setKeyInputs((prev) => ({ ...prev, [provider]: "" }));
        setSaveSuccess(`${provider.toUpperCase()} API key saved securely.`);
        setTimeout(() => setSaveSuccess(null), 4000);
      } else {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || "Failed to save key to database.");
      }
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Error saving key");
    } finally {
      setSavingKey(null);
    }
  };

  const handleSavePreferences = () => {
    try {
      localStorage.setItem("equigen_ai_provider", defaultProvider);
      localStorage.setItem("equigen_groq_model", defaultModel);
      if (keyInputs.ollama) {
        localStorage.setItem("equigen_ollama_base_url", keyInputs.ollama);
      }
      setSaveSuccess("AI model preferences saved successfully.");
      setTimeout(() => setSaveSuccess(null), 3000);
    } catch {
      setSaveError("Failed to save preferences to browser storage.");
    }
  };

  const handleSignOut = async () => {
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem("equigen_user");
        localStorage.removeItem("equigen_session_token");
        document.cookie = "session_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      }
      await fetch("/api/auth/signout", { method: "POST" });
    } catch (err) {
      console.warn("Signout request failed, forcing client redirect:", err);
    } finally {
      window.location.href = "/signin";
    }
  };

  const userInitials = user?.name
    ? user.name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
    : "AN";

  return (
    <div className="auth-theme relative min-h-screen w-full flex flex-col bg-[#F6F4EE] text-[#1A1917] antialiased font-sans">
      {/* ── Subtle Ambient Texture ───────────────────────────────────────── */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(#D8D4C9_1px,transparent_1px)] [background-size:26px_26px] opacity-[0.35]" />
        <div className="absolute w-[520px] h-[520px] rounded-full bg-amber-300/20 blur-[130px] -top-40 -left-28" />
        <div className="absolute w-[560px] h-[560px] rounded-full bg-emerald-200/25 blur-[140px] -bottom-48 -right-32" />
      </div>

      {/* ── Top Header Bar (mirrors dashboard & billing HeaderNav) ─────────── */}
      <header className="relative z-20 h-[68px] w-full bg-white border-b border-[#E3DFD5] px-5 sm:px-6 flex items-center justify-between shrink-0 shadow-2xs">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="flex items-center gap-3 group"
            aria-label="Back to dashboard"
          >
            <div className="w-9 h-9 rounded-xl bg-[#1A1917] flex items-center justify-center shadow-xs">
              <BarChart3 className="w-5 h-5 text-white stroke-[2.5]" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-extrabold tracking-tight text-[#1A1917]">EquiGen</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1EFEA] text-[#7A7569] border border-[#E3DFD5] tracking-wider uppercase">
                Pro
              </span>
            </div>
          </Link>

          <div className="h-4 w-[1px] bg-[#E3DFD5]" />

          <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-[#59554A]">
            <span>Settings</span>
            <span className="text-[#9C978B]">/</span>
            <span className="text-[#1A1917] font-bold">User &amp; AI Configuration</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="h-9 px-3.5 flex items-center gap-1.5 bg-white border border-[#E0DCD3] rounded-xl text-xs font-bold text-[#1A1917] hover:bg-[#FAF8F5] hover:border-[#D5D0C3] transition-all duration-200 shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back to Dashboard</span>
            <span className="sm:hidden">Dashboard</span>
          </Link>

          {user && (
            <button
              onClick={handleSignOut}
              className="h-9 px-3 flex items-center gap-1.5 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          )}
        </div>
      </header>

      {/* ── Main Layout Body ──────────────────────────────────────────────── */}
      <div className="relative z-10 flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8 flex flex-col md:flex-row gap-6">
        {/* Left Navigation Sidebar */}
        <aside className="w-full md:w-64 shrink-0 space-y-2">
          {/* User Profile Badge Card */}
          <div className="p-4 rounded-2xl bg-white border border-[#E3DFD5] mb-3 flex items-center gap-3 shadow-2xs">
            <div className="w-10 h-10 rounded-xl bg-[#1A1917] text-white flex items-center justify-center font-extrabold text-xs shadow-xs">
              {userInitials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[#1A1917] truncate">{user?.name || "Analyst"}</div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="inline-block text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333]">
                  {user?.role || "analyst"}
                </span>
                <span className="text-[10px] text-[#7A7569] truncate">
                  {user?.orgName || "EquiGen Org"}
                </span>
              </div>
            </div>
          </div>

          {/* Navigation Items */}
          <div className="space-y-1">
            {[
              { id: "keys" as const, label: "AI Providers & API Keys", desc: "LLMs, Groq, Ollama & BYOK", icon: Key },
              { id: "mcp" as const, label: "MCP Client Setup", desc: "Claude Desktop, Cursor & Windsurf", icon: Terminal },
              { id: "profile" as const, label: "Profile & SEBI Reg", desc: "Analyst credentials & name", icon: User },
              { id: "compliance" as const, label: "Statutory Disclosures", desc: "SEBI warning & rating scale", icon: Shield },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-left transition-all cursor-pointer ${isActive
                    ? "bg-[#1A1917] text-white shadow-xs font-bold"
                    : "bg-white/60 hover:bg-white text-[#59554A] hover:text-[#1A1917] border border-[#E3DFD5]/70 hover:border-[#E3DFD5]"
                    }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-amber-400" : "text-[#7A7569]"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs leading-tight font-bold">{item.label}</div>
                    <div className={`text-[10px] leading-tight mt-0.5 truncate ${isActive ? "text-zinc-300" : "text-[#9C978B]"}`}>
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Organization Switch Link */}
          <div className="pt-3 border-t border-[#E3DFD5]">
            <Link
              href="/settings/organization"
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#59554A] hover:text-[#1A1917] bg-white/40 hover:bg-white border border-[#E3DFD5]/60 hover:border-[#E3DFD5] transition-all group"
            >
              <Building2 className="w-4 h-4 text-emerald-600 group-hover:scale-105 transition-transform" />
              <div className="min-w-0 flex-1">
                <span className="font-bold text-[#1A1917]">Organization Settings</span>
                <span className="block text-[10px] text-[#9C978B]">Team, branding &amp; firm info</span>
              </div>
            </Link>
          </div>
        </aside>

        {/* Right Settings Main Content Panel */}
        <main className="flex-1 bg-white border border-[#E3DFD5] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs relative z-10">
          {/* Notifications */}
          {saveSuccess && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333] text-xs font-semibold animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{saveSuccess}</span>
            </div>
          )}

          {saveError && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{saveError}</span>
            </div>
          )}

          {/* TAB 1: AI Providers & API Keys */}
          {activeTab === "keys" && (
            <div className="space-y-6">
              <div className="border-b border-[#E3DFD5] pb-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E3DFD5] text-[10px] font-bold text-[#7A7569] uppercase tracking-wider mb-2">
                  <Cpu className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Inference Engines</span>
                </div>
                <h2 className="text-lg font-extrabold text-[#1A1917] tracking-tight">
                  AI Inference Engines &amp; API Keys
                </h2>
                <p className="text-xs text-[#59554A] mt-1 leading-relaxed">
                  Configure your inference credentials. EquiGen encrypts all API keys using AES-256-GCM before database storage. Keys are processed securely and never exposed in browser state.
                </p>
              </div>

              {/* Active Model Configuration */}
              <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold text-[#1A1917] uppercase tracking-wider flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span>Default Model Provider &amp; Engine</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333]">
                    Active Selection
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                      Provider
                    </label>
                    <select
                      value={defaultProvider}
                      onChange={(e) => {
                        const prov = e.target.value;
                        setDefaultProvider(prov);
                        if (prov === "groq") setDefaultModel("openai/gpt-oss-120b");
                        else if (prov === "openrouter") setDefaultModel("openrouter/free");
                        else if (prov === "ollama") setDefaultModel("llama3.3");
                        else if (prov === "anthropic") setDefaultModel("claude-3-5-sonnet-20241022");
                        else if (prov === "openai") setDefaultModel("gpt-4o");
                      }}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] font-medium focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                    >
                      <option value="groq">⚡ Groq (Ultra-Low Latency Cloud LPU)</option>
                      <option value="openrouter">🌐 OpenRouter (Freemium Cloud Router)</option>
                      <option value="ollama">🦙 Ollama (Local &amp; Offline — Zero Limits &amp; 100% Private)</option>
                      <option value="anthropic">🧠 Anthropic Claude (Commercial BYOK)</option>
                      <option value="openai">🤖 OpenAI (Commercial BYOK)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                      Model Engine
                    </label>
                    {defaultProvider === "groq" && (
                      <select
                        value={defaultModel}
                        onChange={(e) => setDefaultModel(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] font-medium focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                      >
                        <option value="openai/gpt-oss-120b">openai/gpt-oss-120b (Primary 70B/120B Flagship)</option>
                        <option value="openai/gpt-oss-20b">openai/gpt-oss-20b (Fast 8B/20B Workhorse)</option>
                        <option value="qwen/qwen3.8-27b">qwen/qwen3.8-27b (27B Secondary Fallback)</option>
                      </select>
                    )}
                    {defaultProvider === "openrouter" && (
                      <select
                        value={defaultModel}
                        onChange={(e) => setDefaultModel(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] font-medium focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                      >
                        <option value="openrouter/free">openrouter/free (Dynamic Free Auto-Router)</option>
                        <option value="meta-llama/llama-3.3-70b-instruct:free">meta-llama/llama-3.3-70b-instruct:free (128k Free)</option>
                        <option value="deepseek/deepseek-chat">deepseek/deepseek-chat (DeepSeek V3)</option>
                        <option value="anthropic/claude-3.5-sonnet">anthropic/claude-3.5-sonnet (via OpenRouter)</option>
                      </select>
                    )}
                    {defaultProvider === "ollama" && (
                      <div className="space-y-1">
                        <input
                          type="text"
                          value={defaultModel}
                          onChange={(e) => setDefaultModel(e.target.value)}
                          placeholder="e.g. llama3.3, qwen2.5:32b, deepseek-r1:14b"
                          className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] font-medium focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                        />
                        <span className="text-[10px] text-[#7A7569]">Run `ollama run &lt;model&gt;` in your local terminal</span>
                      </div>
                    )}
                    {defaultProvider === "anthropic" && (
                      <select
                        value={defaultModel}
                        onChange={(e) => setDefaultModel(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] font-medium focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                      >
                        <option value="claude-3-5-sonnet-20241022">claude-3-5-sonnet (Institutional Gold Standard)</option>
                        <option value="claude-3-5-haiku-20241022">claude-3-5-haiku (Fast &amp; Accurate)</option>
                      </select>
                    )}
                    {defaultProvider === "openai" && (
                      <select
                        value={defaultModel}
                        onChange={(e) => setDefaultModel(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] font-medium focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                      >
                        <option value="gpt-4o">gpt-4o (OpenAI Flagship)</option>
                        <option value="gpt-4o-mini">gpt-4o-mini (Fast / Cost Efficient)</option>
                      </select>
                    )}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    onClick={handleSavePreferences}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1A1917] hover:bg-[#2E2C29] text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Model Preferences</span>
                  </button>
                </div>
              </div>

              {/* API Keys List */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold text-[#1A1917] uppercase tracking-wider">
                    Provider API Keys &amp; Endpoints
                  </div>
                  <span className="text-[11px] text-[#7A7569]">AES-256-GCM Encrypted at rest</span>
                </div>

                {[
                  {
                    id: "groq",
                    name: "Groq API Key",
                    placeholder: "gsk_...",
                    desc: "Powers ultra-fast subagent planning and document financial table extraction.",
                  },
                  {
                    id: "openrouter",
                    name: "OpenRouter API Key",
                    placeholder: "sk-or-...",
                    desc: "Powers openrouter/free auto-routing and 128k context fallback models.",
                  },
                  {
                    id: "ollama",
                    name: "Ollama Local Endpoint",
                    placeholder: "http://localhost:11434",
                    desc: "Local offline LLM runner. 100% private, zero rate limits. Defaults to http://localhost:11434.",
                  },
                  {
                    id: "anthropic",
                    name: "Anthropic Claude API Key",
                    placeholder: "sk-ant-...",
                    desc: "Powers Claude 3.5 Sonnet for institutional research and balance sheet analysis.",
                  },
                  {
                    id: "openai",
                    name: "OpenAI API Key",
                    placeholder: "sk-proj-...",
                    desc: "Powers GPT-4o financial modeling fallback and embeddings.",
                  },
                ].map((item) => (
                  <div key={item.id} className="p-4 sm:p-5 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-[#1A1917] flex items-center gap-2">
                        <span>{item.name}</span>
                        {keysConfigured[item.id] ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333]">
                            Configured
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F1EFEA] border border-[#E3DFD5] text-[#7A7569]">
                            Not Set
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-medium text-[#7A7569]">Scoped to Organization</span>
                    </div>

                    <p className="text-xs text-[#59554A]">{item.desc}</p>

                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showKey[item.id] ? "text" : "password"}
                          value={keyInputs[item.id] || ""}
                          onChange={(e) =>
                            setKeyInputs((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder={keysConfigured[item.id] ? "••••••••••••••••••••••••••••••••" : item.placeholder}
                          className="w-full px-3.5 py-2.5 pr-10 bg-white border border-[#E0DCD3] rounded-xl text-xs font-mono text-[#1A1917] placeholder-[#9C978B] focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7A7569] hover:text-[#1A1917] cursor-pointer"
                        >
                          {showKey[item.id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      <button
                        onClick={() => handleSaveKey(item.id)}
                        disabled={savingKey === item.id}
                        className="px-4 py-2.5 bg-[#1A1917] hover:bg-[#2E2C29] disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {savingKey === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Save Key</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Financial Data Source (1-Click Switcher) */}
              <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-600" />
                    <div>
                      <div className="text-sm font-extrabold text-[#1A1917]">
                        Financial Data Source (BYOK)
                      </div>
                      <div className="text-[11px] text-[#7A7569]">
                        Switch between free official BSE/NSE feeds or your own market data API key in one click.
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                    Active: {FINANCIAL_DATASET_PROVIDERS.find((p) => p.id === activeDataSource)?.label || activeDataSource}
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                      Choose Data Provider
                    </label>
                    <select
                      value={selectedDataSource}
                      onChange={(e) => {
                        setSelectedDataSource(e.target.value);
                        setDatasetKeyInput("");
                      }}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs font-semibold text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                    >
                      {FINANCIAL_DATASET_PROVIDERS.map((dp) => (
                        <option key={dp.id} value={dp.id}>
                          {dp.label} {keysConfigured[dp.id] ? "✓ (Key saved)" : dp.optionalKey ? "(Free Default)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  {(() => {
                    const meta = FINANCIAL_DATASET_PROVIDERS.find((p) => p.id === selectedDataSource);
                    if (!meta) return null;
                    return (
                      <div className="space-y-2.5">
                        <p className="text-[11px] text-[#59554A]">{meta.helperText}</p>
                        {(!meta.optionalKey || selectedDataSource !== "gov_official") && (
                          <input
                            type="password"
                            value={datasetKeyInput}
                            onChange={(e) => setDatasetKeyInput(e.target.value)}
                            placeholder={
                              keysConfigured[selectedDataSource]
                                ? "•••••••••••••••• (key already saved — paste to replace)"
                                : meta.placeholder
                            }
                            className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs font-mono text-[#1A1917] placeholder-[#9C978B] focus:outline-none focus:border-[#1A1917]"
                          />
                        )}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <a
                            href={meta.docsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-[#59554A] hover:text-[#1A1917] underline"
                          >
                            Get {meta.label} key ↗
                          </a>
                          <button
                            type="button"
                            disabled={savingDataset}
                            onClick={async () => {
                              setSavingDataset(true);
                              setSaveError(null);
                              setSaveSuccess(null);
                              try {
                                if (datasetKeyInput.trim()) {
                                  const saveRes = await fetch("/api/settings/keys", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      provider: selectedDataSource,
                                      apiKey: datasetKeyInput.trim(),
                                      setActive: true,
                                    }),
                                  });
                                  const saveData = await saveRes.json().catch(() => ({}));
                                  if (!saveRes.ok) throw new Error(saveData.message || "Failed to save key");
                                  setKeysConfigured((prev) => ({ ...prev, [selectedDataSource]: true }));
                                  setDatasetKeyInput("");
                                } else {
                                  if (!meta.optionalKey && !keysConfigured[selectedDataSource]) {
                                    throw new Error(`Please enter your ${meta.label} API key first.`);
                                  }
                                  const actRes = await fetch("/api/settings/keys", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      provider: "active_data_source",
                                      apiKey: selectedDataSource,
                                    }),
                                  });
                                  const actData = await actRes.json().catch(() => ({}));
                                  if (!actRes.ok) throw new Error(actData.message || "Failed to switch data source");
                                }
                                setActiveDataSource(selectedDataSource);
                                setSaveSuccess(`Active financial data source set to ${meta.label}.`);
                              } catch (err: unknown) {
                                setSaveError(err instanceof Error ? err.message : "Failed to update data source");
                              } finally {
                                setSavingDataset(false);
                              }
                            }}
                            className="px-4 py-2 bg-[#1A1917] hover:bg-[#2E2C29] disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                          >
                            {savingDataset ? "Saving..." : "Save & Use as Data Source"}
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MCP Client Setup */}
          {activeTab === "mcp" && (
            <div className="space-y-6">
              <div className="border-b border-[#E3DFD5] pb-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 uppercase tracking-wider mb-2">
                  <Terminal className="w-3.5 h-3.5" />
                  <span>17 Deterministic MCP Tools</span>
                </div>
                <h2 className="text-lg font-extrabold text-[#1A1917] tracking-tight">
                  Connect Claude Desktop, Cursor, or Windsurf via MCP
                </h2>
                <p className="text-xs text-[#59554A] mt-1 leading-relaxed">
                  Use EquiGen&apos;s deterministic DCF/SOTP models, workbook diffs, audit trail, and SEBI compliance tools directly inside your AI client—even without configuring LLM keys in EquiGen.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-2">
                <div className="text-xs font-bold text-[#1A1917]">1. Streamable HTTP MCP Endpoint</div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-[#E0DCD3] font-mono text-xs text-[#1A1917]">
                  <span className="truncate">
                    {typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "http://127.0.0.1:3000/api/mcp"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const url = typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "http://127.0.0.1:3000/api/mcp";
                      navigator.clipboard?.writeText(url);
                      setSaveSuccess("Copied MCP endpoint URL.");
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1A1917] text-white text-[10px] font-bold cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#7A7569]">
                  On the Desktop app, local loopback requests from <code className="font-mono">127.0.0.1</code> work directly. For remote web instances, create an <code className="font-mono">eq_...</code> key in{" "}
                  <Link href="/settings/organization" className="underline font-semibold text-[#1A1917]">
                    Organization API Keys
                  </Link>
                  .
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-3">
                <div className="text-xs font-bold text-[#1A1917]">2. Generate an MCP API Key (`eq_...`)</div>
                <p className="text-[11px] text-[#59554A] leading-relaxed">
                  Required for remote web instances like <code className="font-mono text-[#1A1917]">equigen.grepa.xyz/api/mcp</code> or Claude custom connectors. (Optional on local Desktop <code className="font-mono">127.0.0.1</code>.)
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newMcpKeyName}
                    onChange={(e) => setNewMcpKeyName(e.target.value)}
                    placeholder="Key label (e.g. Claude Connector)"
                    className="flex-1 px-3 py-2 bg-white border border-[#E0DCD3] rounded-lg text-xs text-[#1A1917]"
                  />
                  <button
                    type="button"
                    disabled={creatingMcpKey || !newMcpKeyName.trim()}
                    onClick={async () => {
                      setCreatingMcpKey(true);
                      setSaveError(null);
                      try {
                        const res = await fetch("/api/settings/tenant-keys", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            name: newMcpKeyName.trim(),
                            scopes: ["read", "valuation", "variance", "reports", "mcp"],
                          }),
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || "Failed to generate key");
                        setCreatedMcpKey(data.apiKey);
                        setSaveSuccess("MCP API key generated. Copy it now—it will not be shown again.");
                        const listRes = await fetch("/api/settings/tenant-keys");
                        if (listRes.ok) {
                          const listData = await listRes.json();
                          setMcpKeys(Array.isArray(listData.keys) ? listData.keys : []);
                        }
                      } catch (err: unknown) {
                        setSaveError(err instanceof Error ? err.message : "Failed to generate MCP key");
                      } finally {
                        setCreatingMcpKey(false);
                      }
                    }}
                    className="px-4 py-2 bg-[#1A1917] hover:bg-[#2E2C29] disabled:opacity-40 text-white rounded-lg text-xs font-bold cursor-pointer shrink-0"
                  >
                    {creatingMcpKey ? "Generating..." : "Generate eq_ Key"}
                  </button>
                </div>

                {createdMcpKey && (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                    <code className="text-[11px] font-mono text-emerald-900 break-all">{createdMcpKey}</code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(createdMcpKey);
                        setSaveSuccess("Copied eq_ API key.");
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-700 text-white text-[10px] font-bold cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </button>
                  </div>
                )}

                {mcpKeys.length > 0 && (
                  <div className="pt-1 space-y-1">
                    {mcpKeys.slice(0, 4).map((k) => (
                      <div key={k.id} className="flex items-center justify-between text-[11px] text-[#59554A] bg-white px-2.5 py-1.5 rounded border border-[#E3DFD5]">
                        <span className="font-semibold text-[#1A1917]">{k.name}</span>
                        <span className="font-mono text-[#7A7569]">{k.keyPrefix}...</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-[#121110] text-[#F6F4EE] border border-[#262420] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">3. Claude / Cursor Config (`mcpServers` or Custom Connector)</span>
                  <button
                    type="button"
                    onClick={() => {
                      const origin = typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3000";
                      const snippet = JSON.stringify(
                        {
                          mcpServers: {
                            equigen: {
                              url: `${origin}/api/mcp`,
                              headers: {
                                "x-api-key": "eq_your_org_api_key_optional_on_local_desktop",
                              },
                            },
                          },
                        },
                        null,
                        2,
                      );
                      navigator.clipboard?.writeText(snippet);
                      setSaveSuccess("Copied MCP client JSON configuration.");
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy JSON</span>
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-emerald-300 overflow-x-auto leading-relaxed">
                  {`{
  "mcpServers": {
    "equigen": {
      "url": "${typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3000"}/api/mcp",
      "headers": {
        "x-api-key": "eq_your_org_api_key_optional_on_local_desktop"
      }
    }
  }
}`}
                </pre>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-1.5">
                <div className="text-xs font-bold text-[#1A1917]">3. Stdio Bridge (For Stdio-Only MCP Clients)</div>
                <p className="text-[11px] text-[#59554A] leading-relaxed">
                  If your client only supports local stdio commands, point it at{" "}
                  <code className="font-mono text-[#1A1917]">node scripts/equigen-mcp-stdio.mjs</code> with{" "}
                  <code className="font-mono text-[#1A1917]">EQUIGEN_MCP_URL</code> and optional{" "}
                  <code className="font-mono text-[#1A1917]">EQUIGEN_API_KEY</code>.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: User Profile & Credentials */}
          {activeTab === "profile" && (
            <div className="space-y-6">
              <div className="border-b border-[#E3DFD5] pb-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E3DFD5] text-[10px] font-bold text-[#7A7569] uppercase tracking-wider mb-2">
                  <User className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Analyst Credentials</span>
                </div>
                <h2 className="text-lg font-extrabold text-[#1A1917] tracking-tight">
                  Analyst Profile &amp; Regulatory Credentials
                </h2>
                <p className="text-xs text-[#59554A] mt-1 leading-relaxed">
                  Your identity as it appears on official institutional equity research reports, executive tear sheets, and statutory sign-offs.
                </p>
              </div>

              <div className="space-y-5 max-w-xl">
                <div>
                  <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                    Full Legal Name
                  </label>
                  <input
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E0DCD3] rounded-xl text-xs sm:text-sm text-[#1A1917] focus:bg-white focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                  />
                  <span className="text-[10px] text-[#7A7569] mt-1 block">
                    Displayed on the cover page and analyst attribution line of compiled reports.
                  </span>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    disabled
                    value={user?.email || "pallavi@equigen.ai"}
                    className="w-full px-3.5 py-2.5 bg-[#F1EFEA] border border-[#E3DFD5] rounded-xl text-xs sm:text-sm text-[#59554A] opacity-80 cursor-not-allowed font-sans"
                  />
                  <span className="text-[10px] text-[#7A7569] mt-1 block">
                    Account email is managed by your organization administrator.
                  </span>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                    SEBI Research Analyst Registration Number
                  </label>
                  <input
                    type="text"
                    value={userSebi}
                    onChange={(e) => setUserSebi(e.target.value)}
                    placeholder="e.g. INH000012345"
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E0DCD3] rounded-xl text-xs sm:text-sm font-mono text-[#1A1917] focus:bg-white focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all"
                  />
                  <span className="text-[10px] text-[#7A7569] mt-1 block">
                    Mandatory for Registered Analysts under SEBI (Research Analysts) Regulations, 2014. Printed on Page 1 and Page 4 of all compiled PDF research reports.
                  </span>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                    Organization / Firm
                  </label>
                  <input
                    type="text"
                    disabled
                    value={user?.orgName || "EquiGen Institutional Research"}
                    className="w-full px-3.5 py-2.5 bg-[#F1EFEA] border border-[#E3DFD5] rounded-xl text-xs sm:text-sm text-[#59554A] opacity-80 cursor-not-allowed font-sans"
                  />
                </div>

                <div className="pt-3">
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    disabled={savingProfile}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1A1917] hover:bg-[#2E2C29] disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition-all shadow-xs cursor-pointer"
                  >
                    {savingProfile ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{savingProfile ? "Saving Profile..." : "Save Profile & SEBI Credentials"}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Statutory Disclosures */}
          {activeTab === "compliance" && (
            <div className="space-y-6">
              <div className="border-b border-[#E3DFD5] pb-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E3DFD5] text-[10px] font-bold text-[#7A7569] uppercase tracking-wider mb-2">
                  <Shield className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Compliance Engine</span>
                </div>
                <h2 className="text-lg font-extrabold text-[#1A1917] tracking-tight">
                  SEBI Compliance &amp; Statutory Disclosure Templates
                </h2>
                <p className="text-xs text-[#59554A] mt-1 leading-relaxed">
                  Configure statutory disclaimers and rating scales enforced under SEBI (Research Analysts) Regulations, 2014 and SEBI Master Circular 2024.
                </p>
              </div>

              {/* Statutory Warning Notice */}
              <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#1A1917] uppercase tracking-wider">
                    Mandatory Statutory Warning Notice
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333]">
                    Enforced on all Reports
                  </span>
                </div>
                <div className="text-xs text-[#1A1917] font-serif italic bg-white p-4 rounded-xl border border-[#E3DFD5] leading-relaxed shadow-2xs">
                  &ldquo;Investments in securities market are subject to market risks. Read all the related documents carefully before investing. Registration granted by SEBI and certification from NISM in no way guarantee performance of the intermediary or provide any assurance of returns to investors.&rdquo;
                </div>
                <p className="text-[11px] text-[#7A7569]">
                  Enforced on all published research documents per SEBI Master Circular 2024. Appears automatically on final compiled PDFs.
                </p>
              </div>

              {/* 12-Month Rating Horizon Scale */}
              <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-3">
                <div className="text-xs font-extrabold text-[#1A1917] uppercase tracking-wider">
                  12-Month Target Horizon Rating Scale
                </div>
                <p className="text-xs text-[#59554A]">
                  EquiGen maps all automated valuation target price upside / downside percentages to standard SEBI-approved recommendation buckets:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center text-xs pt-1">
                  <div className="p-3 rounded-xl bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333] font-bold shadow-2xs">
                    BUY
                    <div className="text-[10px] font-normal text-[#137333]/80 mt-0.5">&gt; 15% upside</div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold shadow-2xs">
                    ACCUMULATE
                    <div className="text-[10px] font-normal text-emerald-700/80 mt-0.5">5% to 15%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FEF7E0] border border-[#FDE293] text-[#B06000] font-bold shadow-2xs">
                    HOLD
                    <div className="text-[10px] font-normal text-[#B06000]/80 mt-0.5">-5% to +5%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold shadow-2xs">
                    REDUCE
                    <div className="text-[10px] font-normal text-rose-700/80 mt-0.5">-5% to -15%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-100/70 border border-rose-300 text-rose-900 font-bold shadow-2xs">
                    SELL
                    <div className="text-[10px] font-normal text-rose-800/80 mt-0.5">&lt; -15% downside</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}