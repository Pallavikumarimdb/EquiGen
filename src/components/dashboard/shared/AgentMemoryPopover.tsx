"use client";

import React, { useState } from "react";
import { Brain, Pin, Trash2, Plus, X, Radio } from "lucide-react";
import type { AgentMemoryRecord, AgentMemoryScope } from "@/lib/ai/memory/agent-memory";
import type { LiveWorkspaceTelemetry } from "@/lib/workspace/liveWorkspaceTelemetry";

interface AgentMemoryPopoverProps {
  ticker?: string;
  memories: AgentMemoryRecord[];
  onRefresh: () => Promise<void> | void;
}

export function AgentMemoryPopover({
  ticker,
  memories,
  onRefresh,
}: AgentMemoryPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [newContent, setNewContent] = useState("");
  const [newScope, setNewScope] = useState<AgentMemoryScope>("company_fact");
  const [saving, setSaving] = useState(false);

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim() || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/agent/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker,
          scope: newScope,
          key: newContent.trim().slice(0, 48),
          content: newContent.trim(),
          pinned: true,
        }),
      });
      if (res.ok) {
        setNewContent("");
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (mem: AgentMemoryRecord) => {
    await fetch("/api/agent/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: mem.id, pinned: !mem.pinned }),
    });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/agent/memory?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !isOpen;
          setIsOpen(next);
          if (next) {
            void onRefresh();
          }
        }}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#E3DFD5] bg-[#FAF8F5] hover:bg-white text-[11px] font-semibold text-[#1A1917] transition-colors cursor-pointer"
        title="View & manage durable cross-session AI memory"
      >
        <Brain className="w-3.5 h-3.5 text-indigo-600" />
        <span>Memory</span>
        <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
          {memories.length}
        </span>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1.5 w-80 sm:w-96 bg-white border border-[#D5D0C5] rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#FAF8F3] border-b border-[#E3DFD5] flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-indigo-600" />
              <span className="text-xs font-bold text-[#1A1917]">
                Persistent Research Memory
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 rounded hover:bg-white text-[#6A655E] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-[#F0ECE3]">
            {memories.length === 0 ? (
              <div className="px-4 py-5 text-center text-[11px] text-[#6A655E]">
                No saved memories yet. Say <span className="font-semibold">&ldquo;Remember that...&rdquo;</span> in chat or add a rule below.
              </div>
            ) : (
              memories.map((m) => (
                <div key={m.id} className="px-3.5 py-2 flex items-start justify-between gap-2 hover:bg-[#FAF8F5]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-zinc-100 text-zinc-700">
                        {m.ticker === "__GLOBAL__" ? "Global" : m.ticker}
                      </span>
                      <span className="text-[9px] font-mono text-[#8B8680]">{m.scope}</span>
                    </div>
                    <p className="text-[11px] text-[#1A1917] leading-snug">{m.content}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(m)}
                      title={m.pinned ? "Unpin memory" : "Pin memory"}
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        m.pinned ? "text-indigo-700 bg-indigo-50" : "text-[#8B8680] hover:bg-zinc-100"
                      }`}
                    >
                      <Pin className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(m.id)}
                      title="Delete memory"
                      className="p-1 rounded text-[#8B8680] hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddMemory} className="p-2.5 bg-[#FAF8F3] border-t border-[#E3DFD5] flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <select
                value={newScope}
                onChange={(e) => setNewScope(e.target.value as AgentMemoryScope)}
                className="text-[10px] font-medium bg-white border border-[#D5D0C5] rounded px-1.5 py-1 text-[#1A1917]"
              >
                <option value="company_fact">Company Fact ({ticker || "Active"})</option>
                <option value="model_convention">Model Convention</option>
                <option value="analyst_preference">Global Analyst Rule</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Add rule (e.g. Always use 11.5% WACC)..."
                className="flex-1 text-[11px] bg-white border border-[#D5D0C5] rounded px-2 py-1 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={!newContent.trim() || saving}
                className="px-2 py-1 rounded bg-[#1A1917] text-white text-[10px] font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Save</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function LiveWorkspaceContextBar({
  telemetry,
  memoryCount,
}: {
  telemetry: LiveWorkspaceTelemetry | null;
  memoryCount: number;
}) {
  if (!telemetry && memoryCount === 0) return null;

  return (
    <div
      data-testid="live-workspace-context-bar"
      className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 mb-1.5 rounded-lg bg-[#F4F1EA] border border-[#E3DFD5] text-[10px] text-[#5A554E]"
    >
      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
        <Radio className="w-3 h-3 text-emerald-600" />
        <span>Live Sync</span>
      </span>
      {telemetry && (
        <>
          <span className="text-[#C8C2B6]">·</span>
          <span className="font-mono">
            {telemetry.activeSubTab === "document" && telemetry.activeDocTitle
              ? `Doc: ${telemetry.activeDocTitle}`
              : `${telemetry.activeSheetName}!${telemetry.selectedRange}`}
          </span>
          <span className="text-[#C8C2B6]">·</span>
          <span className="font-semibold">{telemetry.activeVersionTag}</span>
          {telemetry.recentEdits.length > 0 && (
            <>
              <span className="text-[#C8C2B6]">·</span>
              <span className="text-amber-800 font-medium">
                {telemetry.recentEdits.length} recent edit{telemetry.recentEdits.length === 1 ? "" : "s"}
              </span>
            </>
          )}
        </>
      )}
      {memoryCount > 0 && (
        <>
          <span className="text-[#C8C2B6]">·</span>
          <span className="text-indigo-700 font-medium">{memoryCount} active memories</span>
        </>
      )}
    </div>
  );
}

