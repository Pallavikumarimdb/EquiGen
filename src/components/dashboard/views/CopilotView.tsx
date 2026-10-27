"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Sparkles,
  Send,
  RotateCcw,
  ChevronDown,
  Bot,
  User,
  Building2,
  FileText,
  GitCompare,
  Zap,
  Key,
} from "lucide-react";

interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  context?: string;
  timestamp: Date;
}

interface CopilotContext {
  company?: string;
  ticker?: string;
  sheet?: string;
  cell?: string;
  source?: "workbook" | "events" | "screener" | "general";
}

interface CopilotViewProps {
  companyName?: string;
  ticker?: string;
  initialContext?: CopilotContext;
  hasApiKey?: boolean;
  onGoToApiKeys?: () => void;
}

const SUGGESTED_PROMPTS = [
  { label: "Summarise Q2 Results", icon: FileText },
  { label: "Bull / Bear case", icon: GitCompare },
  { label: "Update target price", icon: Zap },
  { label: "Margin bridge analysis", icon: Building2 },
];

const SAMPLE_COMPANIES = ["INFY", "HDFCBANK", "RELIANCE", "TATASTEEL", "TCS"];

function formatTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function CopilotView({
  companyName,
  ticker,
  hasApiKey = false,
  onGoToApiKeys,
}: CopilotViewProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [activeTicker, setActiveTicker] = useState(ticker || "");
  const [isCompanyDropdownOpen, setIsCompanyDropdownOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed) return;

    const userMsg: CopilotMessage = {
      id: `msg_${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsTyping(true);

    // Simulated response — will be wired to real LLM in backend phase
    setTimeout(() => {
      setIsTyping(false);
      const assistantMsg: CopilotMessage = {
        id: `msg_${Date.now()}_ai`,
        role: "assistant",
        content: hasApiKey
          ? `Based on the data for ${activeTicker || "the selected company"}, here is my analysis...\n\n*(Connect your OpenAI API key in Settings → API Keys to get real AI-powered responses.)*`
          : `To get AI-powered analysis, please add your OpenAI API key in **Settings → API Keys** (BYOK). Your key is stored locally and never shared.`,
        context: activeTicker ? `${activeTicker} — Model Data` : undefined,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    }, 1200);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const resolvedCompany = companyName || (activeTicker ? `${activeTicker} Ltd.` : "");

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden">
      {/* ── Copilot Header ───────────────────────────────────────────────── */}
      <div className="shrink-0 flex items-center justify-between px-6 py-3.5 bg-white border-b border-[#E3DFD5] shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#1A1917] flex items-center justify-center shadow-xs">
            <Sparkles className="w-4 h-4 text-amber-400 fill-amber-400" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#1A1917] leading-tight">AI Copilot</h2>
            <p className="text-[11px] text-[#7A7569]">
              In-house research assistant — connected to your models & filings
            </p>
          </div>
        </div>

        {/* Context selector — which company is this Copilot focused on */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider hidden sm:block">
            Context:
          </span>
          <div className="relative">
            <button
              id="copilot-company-selector"
              onClick={() => setIsCompanyDropdownOpen((o) => !o)}
              className="flex items-center gap-2 px-3 py-1.5 bg-[#F4F1EA] border border-[#E3DFD5] rounded-lg text-xs font-bold text-[#1A1917] hover:border-[#1A1917] transition-all cursor-pointer"
            >
              {activeTicker ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-indigo-500" />
                  {activeTicker}
                </>
              ) : (
                <span className="text-[#8C877D]">Select company</span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#7A7569] transition-transform ${
                  isCompanyDropdownOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            {isCompanyDropdownOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-44 bg-white border border-[#E3DFD5] rounded-xl shadow-lg z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="p-1.5 space-y-0.5">
                  <button
                    className="w-full text-left px-3 py-2 text-xs text-[#7A7569] hover:bg-[#F4F1EA] rounded-lg transition-all cursor-pointer"
                    onClick={() => {
                      setActiveTicker("");
                      setIsCompanyDropdownOpen(false);
                    }}
                  >
                    General (no context)
                  </button>
                  {SAMPLE_COMPANIES.map((t) => (
                    <button
                      key={t}
                      className="w-full flex items-center gap-2 text-left px-3 py-2 text-xs font-semibold text-[#1A1917] hover:bg-[#F4F1EA] rounded-lg transition-all cursor-pointer"
                      onClick={() => {
                        setActiveTicker(t);
                        setIsCompanyDropdownOpen(false);
                      }}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Reset conversation */}
          {messages.length > 0 && (
            <button
              id="copilot-reset"
              onClick={() => setMessages([])}
              className="p-1.5 rounded-lg text-[#8C877D] hover:text-[#1A1917] hover:bg-[#F4F1EA] transition-all cursor-pointer"
              title="Clear conversation"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* ── BYOK Banner (if no API key) ───────────────────────────────────── */}
      {!hasApiKey && (
        <div className="shrink-0 mx-4 mt-3 flex items-center gap-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs">
          <Key className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="text-amber-800 flex-1">
            Add your OpenAI API key to unlock full AI responses.{" "}
            <strong>Your key is stored locally — never logged.</strong>
          </span>
          <button
            id="copilot-add-api-key"
            onClick={onGoToApiKeys}
            className="shrink-0 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg transition-all cursor-pointer"
          >
            Add Key
          </button>
        </div>
      )}

      {/* ── Messages Feed ─────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
        {messages.length === 0 ? (
          /* Empty State */
          <div className="flex flex-col items-center justify-center h-full gap-6 py-12">
            <div className="text-center space-y-2 max-w-sm">
              <div className="w-14 h-14 rounded-2xl bg-[#1A1917] flex items-center justify-center mx-auto mb-4 shadow-sm">
                <Sparkles className="w-7 h-7 text-amber-400 fill-amber-400" />
              </div>
              <h3 className="text-base font-extrabold text-[#1A1917]">
                {resolvedCompany ? `Ask about ${resolvedCompany}` : "Ask Copilot anything"}
              </h3>
              <p className="text-xs text-[#7A7569] leading-relaxed">
                {resolvedCompany
                  ? `I have context from ${activeTicker}'s model, filings, and change log. Ask about drivers, margins, valuation, or get a paragraph for your research note.`
                  : "Select a company from the dropdown above to get context-aware answers, or ask a general equity research question."}
              </p>
            </div>

            {/* Suggested prompts */}
            <div className="grid grid-cols-2 gap-2 w-full max-w-sm">
              {SUGGESTED_PROMPTS.map(({ label, icon: Icon }) => (
                <button
                  key={label}
                  id={`copilot-suggest-${label.toLowerCase().replace(/\s+/g, "-")}`}
                  onClick={() => {
                    setInput(label);
                    inputRef.current?.focus();
                  }}
                  className="flex items-center gap-2 px-3 py-2.5 bg-white border border-[#E3DFD5] rounded-xl text-xs font-semibold text-[#1A1917] hover:border-[#1A1917] hover:shadow-xs transition-all text-left cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 text-[#8C877D] shrink-0" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Message Thread */
          <>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}
              >
                {/* Avatar */}
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    msg.role === "user"
                      ? "bg-[#1A1917] text-white"
                      : "bg-amber-100 text-amber-700 border border-amber-200"
                  }`}
                >
                  {msg.role === "user" ? (
                    <User className="w-3.5 h-3.5" />
                  ) : (
                    <Bot className="w-3.5 h-3.5" />
                  )}
                </div>

                {/* Bubble */}
                <div
                  className={`max-w-[78%] flex flex-col gap-1 ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  {msg.context && (
                    <span className="text-[10px] text-[#8C877D] font-medium px-2 py-0.5 bg-[#F4F1EA] rounded-md border border-[#E3DFD5]">
                      📌 {msg.context}
                    </span>
                  )}
                  <div
                    className={`px-4 py-3 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === "user"
                        ? "bg-[#1A1917] text-white rounded-tr-sm"
                        : "bg-white border border-[#E3DFD5] text-[#1A1917] rounded-tl-sm shadow-xs"
                    }`}
                  >
                    {msg.content}
                  </div>
                  <span className="text-[10px] text-[#B5B0A6]">{formatTime(msg.timestamp)}</span>
                </div>
              </div>
            ))}

            {/* Typing indicator */}
            {isTyping && (
              <div className="flex gap-3">
                <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                  <Bot className="w-3.5 h-3.5" />
                </div>
                <div className="px-4 py-3 bg-white border border-[#E3DFD5] rounded-2xl rounded-tl-sm shadow-xs">
                  <div className="flex gap-1 items-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#8C877D] animate-bounce [animation-delay:0ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#8C877D] animate-bounce [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#8C877D] animate-bounce [animation-delay:300ms]" />
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* ── Input Bar ────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2">
        <div className="flex items-end gap-2 bg-white border border-[#E3DFD5] rounded-2xl shadow-xs px-4 py-3 focus-within:border-[#1A1917] transition-colors">
          <textarea
            ref={inputRef}
            id="copilot-input"
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              activeTicker
                ? `Ask about ${activeTicker}…`
                : "Ask a question or select a company above…"
            }
            className="flex-1 resize-none bg-transparent text-xs text-[#1A1917] placeholder-[#B5B0A6] focus:outline-none leading-relaxed max-h-32 overflow-y-auto"
            style={{ minHeight: "20px" }}
          />
          <button
            id="copilot-send"
            onClick={handleSend}
            disabled={!input.trim() || isTyping}
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-[#1A1917] text-white hover:bg-[#2C2A26] disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
        <p className="text-[10px] text-[#B5B0A6] text-center mt-2">
          Copilot has context from {activeTicker || "your active company"}'s model, filings, and change log.
        </p>
      </div>
    </div>
  );
}
