"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Database, Key, Sparkles, X } from "lucide-react";

export function ByokSetupBanner() {
  const [modalOpen, setModalOpen] = useState(false);
  const [hasDatasetKey, setHasDatasetKey] = useState(false);
  const [triggerMessage, setTriggerMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onSettingsPage = window.location.pathname.startsWith("/settings/organization");
    const dismissed = sessionStorage.getItem("equigen_byok_dismissed") === "1";

    let cancelled = false;
    fetch("/api/settings/keys?all=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const datasetConfigured = ["financialdatasets", "fmp", "twelvedata", "alphavantage", "kite"].some(
          (id) => Boolean(data.configured?.[id]),
        );
        setHasDatasetKey(datasetConfigured);

        if (!data.hasAnyLlm && !dismissed && !onSettingsPage) {
          setModalOpen(true);
        }
      })
      .catch(() => {});

    const handleMissingKeyEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      setTriggerMessage(
        detail?.message ||
          "No LLM API key is configured. Add your key in Settings to run AI Chat and Research Agents.",
      );
      setModalOpen(true);
    };
    window.addEventListener("equigen:missing-byok-key", handleMissingKeyEvent);

    // Lightweight fetch interceptor so any 428 MISSING_BYOK_KEY response opens the popup cleanly
    const origFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const res = await origFetch(...args);
      if (res.status === 428) {
        try {
          const cloned = res.clone();
          const body = await cloned.json();
          if (body?.code === "MISSING_BYOK_KEY") {
            window.dispatchEvent(
              new CustomEvent("equigen:missing-byok-key", {
                detail: { message: body.message },
              }),
            );
          }
        } catch {
          // ignore parse errors
        }
      }
      return res;
    };

    return () => {
      cancelled = true;
      window.removeEventListener("equigen:missing-byok-key", handleMissingKeyEvent);
      window.fetch = origFetch;
    };
  }, []);

  if (!modalOpen) return null;

  const dismiss = () => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("equigen_byok_dismissed", "1");
    }
    setModalOpen(false);
    setTriggerMessage(null);
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fadeIn">
      <div className="w-full max-w-md bg-white border border-[#E3DFD5] rounded-3xl shadow-2xl overflow-hidden text-[#1A1917]">
        <div className="px-6 py-4 bg-[#FAF8F5] border-b border-[#E3DFD5] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center">
              <Key className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-[#1A1917]">
                Configure API Keys (BYOK)
              </h2>
              <p className="text-[11px] text-[#7A7569]">
                Required for AI Chat &amp; Research Swarm
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close API key prompt"
            className="p-1.5 rounded-lg text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EFECE6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          {triggerMessage ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{triggerMessage}</span>
            </div>
          ) : (
            <p className="text-[#59554A] leading-relaxed">
              No LLM API key was found in your environment or workspace vault. EquiGen will continue working for Excel models and filings, and you can add your own key anytime to enable AI features.
            </p>
          )}

          <div className="space-y-2">
            <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <div>
                  <div className="font-bold text-[#1A1917]">LLM Provider Key</div>
                  <div className="text-[10px] text-[#7A7569]">
                    Groq, OpenAI, Anthropic, Gemini, OpenRouter, or Ollama
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                Not Set
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600" />
                <div>
                  <div className="font-bold text-[#1A1917]">Financial Dataset Feed</div>
                  <div className="text-[10px] text-[#7A7569]">
                    Official BSE/NSE feeds active · Optional BYOK supported
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {hasDatasetKey ? "BYOK Active" : "Gov Default"}
              </span>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={dismiss}
              className="px-4 py-2 rounded-xl bg-white hover:bg-[#FAF8F5] border border-[#E0DCD3] text-[#59554A] font-bold cursor-pointer"
            >
              Continue Without AI
            </button>
            <Link
              href="/settings/organization?tab=keys"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl bg-[#1A1917] hover:bg-[#2C2A26] text-white font-bold shadow-xs"
            >
              Configure API Keys
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
