"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Key, X } from "lucide-react";

const LLM_KEY_IDS = ["groq", "openai", "anthropic", "gemini", "openrouter", "ollama"];

export function ByokSetupBanner() {
  const isDesktop = process.env.NEXT_PUBLIC_EQUIGEN_RUNTIME === "desktop";
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isDesktop) return;
    if (typeof window !== "undefined" && sessionStorage.getItem("equigen_byok_dismissed") === "1") {
      return;
    }

    let cancelled = false;
    fetch("/api/settings/keys?all=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.configured) return;
        const hasAnyLlm = LLM_KEY_IDS.some((id) => Boolean(data.configured[id]));
        if (!hasAnyLlm) {
          setVisible(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isDesktop]);

  if (!isDesktop || !visible) return null;

  return (
    <div className="w-full bg-[#1A1917] text-[#F6F4EE] px-4 py-2 text-xs flex items-center justify-between gap-3 border-b border-[#2E2C29] z-50">
      <div className="flex items-center gap-2">
        <Key className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>
          <strong>Local Desktop Mode:</strong> Configure your BYOK LLM key (Groq, OpenAI, Anthropic, Gemini, or local Ollama) and optional Financial Dataset key to run research locally.
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Link
          href="/settings/organization"
          className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#1A1917] font-bold transition-colors"
        >
          Configure Keys
        </Link>
        <button
          type="button"
          aria-label="Dismiss BYOK banner"
          onClick={() => {
            sessionStorage.setItem("equigen_byok_dismissed", "1");
            setVisible(false);
          }}
          className="p-1 text-[#9C978B] hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
