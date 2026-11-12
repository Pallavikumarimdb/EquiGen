"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Sparkles,
  Bot,
  User,
  Send,
  Square,
  RotateCcw,
  PanelRightClose,
  Check,
  FileSpreadsheet,
  Zap,
} from "lucide-react";
import { EquityResearchData } from "@/types";
import { useConversationManager } from "@/hooks/useConversationManager";
import { FormattedChatMessage } from "../shared/FormattedChatMessage";
import {
  ChatDiffProposalCard,
  ChatMemoryNoticePill,
  ChatToolStepsBar,
} from "../shared/ChatDiffProposalCard";
import {
  AgentMemoryPopover,
  LiveWorkspaceContextBar,
} from "../shared/AgentMemoryPopover";
import {
  createWorkspaceVersion,
  getWorkspaceVersions,
  ModelChangeDetail,
} from "@/lib/workspace/workspaceManager";

interface WorkspaceCopilotDrawerProps {
  ticker: string;
  companyName: string;
  isOpen: boolean;
  onClose: () => void;
  reportData?: EquityResearchData | null;
  onUpdateReportData?: (updated: EquityResearchData) => void;
  reportId?: string | null;
  activeSheet?: string;
  activeCellRef?: string;
  pendingPrompt?: string | null;
  onClearPendingPrompt?: () => void;
  onApplyProposal?: (detail: ModelChangeDetail) => void;
}

export function WorkspaceCopilotDrawer({
  ticker,
  companyName,
  isOpen,
  onClose,
  reportData,
  onUpdateReportData,
  reportId,
  activeSheet,
  activeCellRef,
  pendingPrompt,
  onClearPendingPrompt,
  onApplyProposal,
}: WorkspaceCopilotDrawerProps) {
  const sessionId = reportId ? reportId.replace(/^rep_/, "") : `ws_${ticker.toLowerCase()}`;

  const {
    activeThread: messages,
    memories,
    liveTelemetry,
    isStreaming,
    sendPrompt,
    stopGeneration,
    applyPatch,
    undoPatch,
    dismissPatch,
    refreshMemories,
    clearHistory: handleClearHistory,
  } = useConversationManager({
    sessionId,
    reportId: reportId || `rep_${ticker.toLowerCase()}`,
    companyName,
    ticker,
    reportData,
    onUpdateReportData,
  });

  const [input, setInput] = useState("");
  const [appliedProposals, setAppliedProposals] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll to bottom of messages
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isStreaming, scrollToBottom]);

  // Handle incoming pendingPrompt from external triggers (e.g. Workbook cell diff clicks)
  useEffect(() => {
    if (pendingPrompt && pendingPrompt.trim()) {
      setInput(pendingPrompt);
      if (textareaRef.current) {
        textareaRef.current.focus();
      }
      onClearPendingPrompt?.();
    }
  }, [pendingPrompt, onClearPendingPrompt]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim() || isStreaming) return;

    const query = input.trim();
    setInput("");

    // Append context regarding the currently active sheet & cell if present
    let enrichedPrompt = query;
    if (activeCellRef || activeSheet) {
      enrichedPrompt = `[Context: Active Sheet = ${activeSheet || "Overview"}, Active Cell = ${activeCellRef || "None"}]\n${query}`;
    }

    await sendPrompt(enrichedPrompt);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleApplyModelChange = (detail: ModelChangeDetail, proposalId: string) => {
    if (appliedProposals.has(proposalId)) return;

    if (onApplyProposal) {
      onApplyProposal(detail);
    } else {
      // Create a new version in workspace manager and notify components
      const currentVersions = getWorkspaceVersions(ticker);
      const nextNum = currentVersions.length + 1;
      const nextTag = `v${nextNum}`;

      createWorkspaceVersion(ticker, {
        versionTag: nextTag,
        title: `AI Copilot Revision: ${detail.metric}`,
        targetPrice: undefined,
        priorTargetPrice: undefined,
        changes: [detail],
      });

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("equigen:workspace-updated", {
            detail: { ticker: ticker.toUpperCase() },
          })
        );
      }
    }

    setAppliedProposals((prev) => new Set([...prev, proposalId]));
  };

  if (!isOpen) return null;

  return (
    <aside
      className="w-96 md:w-[420px] h-full bg-[#FAF8F5] border-l border-[#E3DFD5] flex flex-col shrink-0 z-20 shadow-lg animate-fadeIn select-none"
      id="workspace-copilot-drawer"
    >
      {/* ── Top Header Bar ────────────────────────────────────────────── */}
      <div className="min-h-[64px] px-5 py-3.5 border-b border-[#E3DFD5] bg-white flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#1A1917] text-amber-400 flex items-center justify-center shadow-xs shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black text-[#1A1917] tracking-tight">Research Copilot</span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">
                AI
              </span>
            </div>
            <div className="text-[10px] text-[#7A7569] font-medium truncate mt-0.5">
              {ticker} · {companyName}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <AgentMemoryPopover
            ticker={ticker}
            memories={memories}
            onRefresh={refreshMemories}
          />
          <button
            onClick={handleClearHistory}
            className="p-2 text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA] rounded-lg transition-colors cursor-pointer"
            title="Clear Copilot Conversation"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            className="p-2 text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA] rounded-lg transition-colors cursor-pointer"
            title="Close Copilot Panel (⌘J)"
          >
            <PanelRightClose className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ── Active Context Ribbon ─────────────────────────────────────── */}
      <div className="px-5 py-2.5 bg-[#F1EFEA] border-b border-[#E3DFD5] flex items-center justify-between text-[11px] text-[#59554A]">
        <div className="flex items-center gap-2 truncate">
          <FileSpreadsheet className="w-3.5 h-3.5 text-[#7A7569] shrink-0" />
          <span className="font-semibold text-[#1A1917]">
            {liveTelemetry?.activeSheetName || activeSheet || "P&L"}
          </span>
          {(liveTelemetry?.selectedRange || activeCellRef) && (
            <span className="font-mono bg-white px-2 py-0.5 rounded border border-[#D5D0C3] text-[#1A1917] font-bold text-[10px]">
              {liveTelemetry?.selectedRange || activeCellRef}
            </span>
          )}
        </div>
        <span className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Shared Thread · Live
        </span>
      </div>

      {/* ── Conversation Message Stream ───────────────────────────────── */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 select-text">
        {messages.map((node) => {
          const isUser = node.role === "user";
          return (
            <div
              key={node.id}
              className={`flex gap-2.5 ${isUser ? "justify-end" : "justify-start"}`}
            >
              {!isUser && (
                <div className="w-6 h-6 rounded-md bg-[#1A1917] text-amber-400 flex items-center justify-center shrink-0 mt-0.5 text-xs shadow-2xs">
                  <Bot className="w-3.5 h-3.5" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs transition-all ${
                  isUser
                    ? "bg-[#1A1917] text-white rounded-tr-none shadow-xs"
                    : "bg-white border border-[#E3DFD5] text-[#1A1917] rounded-tl-none shadow-2xs"
                }`}
              >
                {!isUser && <ChatMemoryNoticePill notice={node.memoryNotice} />}
                {!isUser && <ChatToolStepsBar toolEvents={node.toolEvents} />}
                <FormattedChatMessage content={node.content} isUser={isUser} />

                {/* Interactive Diff Confirmation Cards with One-Click Undo */}
                {!isUser && node.workspacePatches && node.workspacePatches.length > 0 && (
                  <div className="space-y-2">
                    {node.workspacePatches.map((patch) => (
                      <ChatDiffProposalCard
                        key={patch.id}
                        patch={patch}
                        onApply={() => applyPatch(node.id, patch.id)}
                        onUndo={() => undoPatch(node.id, patch.id)}
                        onDismiss={() => dismissPatch(node.id, patch.id)}
                      />
                    ))}
                  </div>
                )}

                {/* Inline Proposals from Agent Tools */}
                {node.appliedChanges && node.appliedChanges.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-[#E3DFD5] space-y-2">
                    <div className="text-[10px] font-black uppercase text-[#8C877D] tracking-wider flex items-center gap-1">
                      <Zap className="w-3 h-3 text-amber-500" />
                      Model Change Proposals
                    </div>
                    {node.appliedChanges.map((change, idx) => {
                      const propKey = `${node.id}_${idx}`;
                      const isApplied = appliedProposals.has(propKey);

                      return (
                        <div
                          key={propKey}
                          className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#E3DFD5] space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px] font-bold text-[#1A1917]">
                            <span>{change.field}</span>
                            <span className="text-[10px] text-[#7A7569] font-mono">
                              {String(change.from)} → {String(change.to)}
                            </span>
                          </div>
                          {change.reason && (
                            <p className="text-[10px] text-[#7A7569] leading-tight">
                              {change.reason}
                            </p>
                          )}
                          <div className="flex items-center justify-end pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleApplyModelChange(
                                  {
                                    cellId: change.field,
                                    metric: change.field,
                                    sheet: activeSheet || "Assumptions",
                                    oldValue: String(change.from),
                                    newValue: String(change.to),
                                    delta: "+Diff",
                                    reason: change.reason || "AI Copilot Proposal",
                                  },
                                  propKey
                                )
                              }
                              disabled={isApplied}
                              className={`px-2.5 py-1 text-[10px] font-bold rounded-md flex items-center gap-1 transition-all ${
                                isApplied
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300 cursor-default"
                                  : "bg-[#1A1917] hover:bg-[#2C2A26] text-white cursor-pointer shadow-2xs"
                              }`}
                            >
                              {isApplied ? (
                                <>
                                  <Check className="w-2.5 h-2.5 text-emerald-600" />
                                  <span>Applied to Model</span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-2.5 h-2.5 text-amber-400" />
                                  <span>Apply to Model</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div
                  className={`text-[9px] font-medium mt-1 text-right ${
                    isUser ? "text-white/60" : "text-[#A8A296]"
                  }`}
                >
                  {node.timestamp}
                </div>
              </div>

              {isUser && (
                <div className="w-6 h-6 rounded-md bg-[#FAF8F5] border border-[#DDD9CE] text-[#1A1917] flex items-center justify-center shrink-0 mt-0.5 text-xs shadow-2xs font-bold">
                  <User className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          );
        })}

        {isStreaming && (
          <div className="flex gap-2.5 items-center text-xs text-[#7A7569] italic">
            <div className="w-6 h-6 rounded-md bg-[#1A1917] text-amber-400 flex items-center justify-center shadow-2xs animate-pulse">
              <Bot className="w-3.5 h-3.5" />
            </div>
            <span>Analyzing model formulas & BSE disclosures...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* ── Quick Prompt Chips ────────────────────────────────────────── */}
      <div className="px-3 py-2 border-t border-[#E3DFD5] bg-white flex items-center gap-1.5 overflow-x-auto shrink-0 scrollbar-none">
        <button
          type="button"
          onClick={() => {
            const q = activeCellRef
              ? `Why did ${activeCellRef} change in the current model version?`
              : "What are the key variance drivers in the latest quarter?";
            setInput(q);
          }}
          className="px-2.5 py-1 rounded-full bg-[#F4F1EA] hover:bg-[#E9E5DB] text-[#59554A] hover:text-[#1A1917] text-[10px] font-semibold whitespace-nowrap border border-[#E3DFD5] transition-all cursor-pointer"
        >
          🔍 Explain Cell Variance
        </button>
        <button
          type="button"
          onClick={() => {
            setInput(`Check management commentary from the latest concall on capex and volume growth for ${ticker}.`);
          }}
          className="px-2.5 py-1 rounded-full bg-[#F4F1EA] hover:bg-[#E9E5DB] text-[#59554A] hover:text-[#1A1917] text-[10px] font-semibold whitespace-nowrap border border-[#E3DFD5] transition-all cursor-pointer"
        >
          🎙️ Audit Concall Guidance
        </button>
        <button
          type="button"
          onClick={() => {
            setInput("Run sensitivity analysis: what happens to Target Price if WACC increases by 50 bps?");
          }}
          className="px-2.5 py-1 rounded-full bg-[#F4F1EA] hover:bg-[#E9E5DB] text-[#59554A] hover:text-[#1A1917] text-[10px] font-semibold whitespace-nowrap border border-[#E3DFD5] transition-all cursor-pointer"
        >
          ⚡ WACC Sensitivity
        </button>
      </div>

      {/* ── Input Box & Controls ──────────────────────────────────────── */}
      <div className="p-3 bg-white border-t border-[#E3DFD5] shrink-0">
        <LiveWorkspaceContextBar telemetry={liveTelemetry} memoryCount={memories.length} />
        <form onSubmit={handleSubmit} className="relative">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Ask Copilot about ${ticker} model, filings, or thesis...`}
            rows={2}
            className="w-full bg-[#FAF8F5] border border-[#DDD9CE] focus:border-[#1A1917] focus:bg-white rounded-xl px-3 py-2 pr-18 text-xs text-[#1A1917] placeholder-[#8C877D] resize-none outline-none transition-all shadow-inner"
          />

          <div className="absolute right-2 bottom-2.5 flex items-center gap-1">
            {isStreaming ? (
              <button
                type="button"
                onClick={stopGeneration}
                className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-all shadow-xs cursor-pointer"
                title="Stop Response"
              >
                <Square className="w-3.5 h-3.5 fill-white" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="p-1.5 rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] disabled:opacity-40 text-white transition-all shadow-xs cursor-pointer"
                title="Send to Copilot (Enter)"
              >
                <Send className="w-3.5 h-3.5 text-amber-400" />
              </button>
            )}
          </div>
        </form>

        <div className="flex items-center justify-between mt-1.5 text-[9px] text-[#8C877D]">
          <span>SEBI RA Reg 19/20 Compliant</span>
          <span>Shift+Enter for new line · ⌘J to toggle</span>
        </div>
      </div>
    </aside>
  );
}

