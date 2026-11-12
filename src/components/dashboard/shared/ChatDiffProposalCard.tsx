"use client";

import React from "react";
import {
  Check,
  Undo2,
  X,
  Wrench,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Brain,
  FileSpreadsheet,
  BarChart3,
  StickyNote,
  FileText,
} from "lucide-react";
import type { ChatToolEvent } from "@/hooks/useConversationManager";
import type { WorkspacePatchProposal } from "@/lib/workspace/liveWorkspaceTelemetry";

export function ChatToolStepsBar({ toolEvents }: { toolEvents?: ChatToolEvent[] }) {
  if (!toolEvents || toolEvents.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 mb-2">
      {toolEvents.map((ev) => (
        <div
          key={ev.toolCallId}
          title={ev.argsSummary || ev.summary || ev.toolName}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-mono border ${
            ev.status === "running"
              ? "bg-amber-50 border-amber-200 text-amber-800"
              : ev.status === "failed"
                ? "bg-rose-50 border-rose-200 text-rose-700"
                : "bg-[#F4F1EA] border-[#E3DFD5] text-[#5A554E]"
          }`}
        >
          {ev.status === "running" ? (
            <Loader2 className="w-2.5 h-2.5 animate-spin text-amber-600" />
          ) : ev.status === "failed" ? (
            <AlertCircle className="w-2.5 h-2.5 text-rose-600" />
          ) : (
            <Wrench className="w-2.5 h-2.5 text-emerald-700" />
          )}
          <span className="font-semibold">{ev.toolName}</span>
          {typeof ev.durationMs === "number" && (
            <span className="text-[9px] text-[#8B8680]">{ev.durationMs}ms</span>
          )}
        </div>
      ))}
    </div>
  );
}

export function ChatMemoryNoticePill({ notice }: { notice?: string }) {
  if (!notice) return null;
  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 mb-2 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-medium">
      <Brain className="w-3 h-3 shrink-0 text-indigo-600" />
      <span>{notice}</span>
    </div>
  );
}

interface ChatDiffProposalCardProps {
  patch: WorkspacePatchProposal;
  onApply: () => void;
  onUndo: () => void;
  onDismiss: () => void;
}

export function ChatDiffProposalCard({
  patch,
  onApply,
  onUndo,
  onDismiss,
}: ChatDiffProposalCardProps) {
  const kindIcon =
    patch.kind === "excel_chart" ? (
      <BarChart3 className="w-3.5 h-3.5 text-emerald-700" />
    ) : patch.kind === "workspace_note" ? (
      <StickyNote className="w-3.5 h-3.5 text-amber-700" />
    ) : patch.kind === "report_fields" ? (
      <FileText className="w-3.5 h-3.5 text-indigo-700" />
    ) : (
      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
    );

  return (
    <div
      data-testid={`diff-card-${patch.id}`}
      className={`mt-2.5 rounded-xl border text-xs overflow-hidden transition-colors ${
        patch.status === "applied"
          ? "border-emerald-300 bg-emerald-50/40"
          : patch.status === "undone"
            ? "border-[#D5D0C5] bg-[#FAF8F5]"
            : patch.status === "dismissed"
              ? "border-[#E8E4DA] bg-[#FAF8F5] opacity-65"
              : "border-amber-300 bg-white shadow-xs"
      }`}
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-[#ECE8DF] bg-[#FAF8F3] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {kindIcon}
          <span className="font-bold text-[#1A1917] truncate text-[11px]">{patch.title}</span>
        </div>
        <span
          className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
            patch.status === "applied"
              ? "bg-emerald-100 text-emerald-800"
              : patch.status === "undone"
                ? "bg-zinc-200 text-zinc-700"
                : patch.status === "dismissed"
                  ? "bg-zinc-100 text-zinc-500"
                  : "bg-amber-100 text-amber-800"
          }`}
        >
          {patch.status}
        </span>
      </div>

      {/* Diff Table */}
      <div className="px-3 py-2">
        {patch.diffs.length > 0 && (
          <div className="border border-[#ECE8DF] rounded-lg overflow-hidden mb-2">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-[#F4F1EA] text-[#6A655E] border-b border-[#ECE8DF]">
                  <th className="text-left px-2 py-1 font-semibold">Target</th>
                  <th className="text-right px-2 py-1 font-semibold">Before</th>
                  <th className="text-right px-2 py-1 font-semibold">After</th>
                </tr>
              </thead>
              <tbody>
                {patch.diffs.map((d, i) => (
                  <tr key={i} className="border-b last:border-b-0 border-[#F0ECE3]">
                    <td className="px-2 py-1 font-mono text-[#1A1917]">
                      {d.target}
                      {d.label && d.label !== d.target && (
                        <span className="block text-[9px] font-sans text-[#8B8680] truncate max-w-[140px]">
                          {d.label}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1 text-right font-mono text-rose-700 line-through">
                      {d.before}
                    </td>
                    <td className="px-2 py-1 text-right font-mono font-bold text-emerald-800">
                      {d.after}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-[11px] text-[#5A554E] leading-relaxed mb-2">
          <span className="font-semibold text-[#1A1917]">Rationale:</span> {patch.reason}
          {patch.citation ? (
            <span className="block text-[10px] font-mono text-indigo-700 mt-0.5">
              Source: {patch.citation}
            </span>
          ) : null}
        </p>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {patch.status === "pending" || patch.status === "undone" ? (
            <>
              <button
                type="button"
                onClick={onApply}
                className="flex items-center gap-1 px-2.5 h-6 rounded bg-[#107C41] hover:bg-[#0D6635] text-white text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>{patch.status === "undone" ? "Re-apply Change" : "Apply Change"}</span>
              </button>
              {patch.status === "pending" && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="flex items-center gap-1 px-2 h-6 rounded border border-[#D5D0C5] bg-white hover:bg-[#F4F1EA] text-[#5A554E] text-[11px] font-medium transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>Dismiss</span>
                </button>
              )}
            </>
          ) : patch.status === "applied" ? (
            <div className="flex items-center justify-between w-full">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Applied to Workspace</span>
              </span>
              <button
                type="button"
                onClick={onUndo}
                className="flex items-center gap-1 px-2.5 h-6 rounded border border-[#C8C2B6] bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-[#1A1917] text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                <span>Undo</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

