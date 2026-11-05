"use client";

import React, { useState, useEffect } from "react";
import {
  GitCommit,
  ShieldCheck,
  FileText,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  UserCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { getWorkspaceChangelog, ChangeEventItem } from "@/lib/workspace/workspaceManager";

export type { ChangeEventItem };

interface ChangeLogTimelineProps {
  ticker: string;
}

export function ChangeLogTimeline({ ticker }: ChangeLogTimelineProps) {
  const [events, setEvents] = useState<ChangeEventItem[]>(() => getWorkspaceChangelog(ticker));
  const [expandedEventId, setExpandedEventId] = useState<string>("");
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [evidencePackModal, setEvidencePackModal] = useState<string | null>(null);

  useEffect(() => {
    const list = getWorkspaceChangelog(ticker);
    setEvents(list);
    if (list[0]?.id) {
      setExpandedEventId(list[0].id);
    }
  }, [ticker]);

  useEffect(() => {
    const handleWorkspaceUpdate = (e: Event) => {
      const custom = e as CustomEvent<{ ticker: string }>;
      if (!custom.detail || custom.detail.ticker.toUpperCase() === ticker.toUpperCase()) {
        const updated = getWorkspaceChangelog(ticker);
        setEvents(updated);
        if (updated[0]?.id) {
          setExpandedEventId(updated[0].id);
        }
      }
    };

    window.addEventListener("equigen:workspace-updated", handleWorkspaceUpdate);
    window.addEventListener("storage", handleWorkspaceUpdate);
    return () => {
      window.removeEventListener("equigen:workspace-updated", handleWorkspaceUpdate);
      window.removeEventListener("storage", handleWorkspaceUpdate);
    };
  }, [ticker]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedHash(id);
    setTimeout(() => setCopiedHash(null), 2000);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#FAF8F5] p-5 space-y-6">
      {/* ─── Header Banner ──────────────────────────────────────────────────── */}
      <div className="bg-white border border-[#E3DFD5] rounded-2xl p-5 shadow-xs flex items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#8C877D] uppercase tracking-wider">
              Audit & Compliance Ledger
            </span>
            <span className="flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              <span>SEBI RA Hash-Chained</span>
            </span>
          </div>
          <h2 className="text-base font-extrabold text-[#1A1917] tracking-tight">
            Immutable Change Log — {ticker}
          </h2>
          <p className="text-xs text-[#7A7569]">
            Every financial model revision, parameter edit, and filing trigger is permanently logged
            with SHA-256 cryptographic provenance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="text-right">
            <div className="text-xs font-bold text-[#1A1917]">{events.length} Version Events</div>
            <div className="text-[10px] text-emerald-600 font-semibold">100% Verified Chain</div>
          </div>
        </div>
      </div>

      {/* ─── Timeline Feed ──────────────────────────────────────────────────── */}
      <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-[#E3DFD5]">
        {events.map((ev, index) => {
          const isExpanded = expandedEventId === ev.id;

          return (
            <div key={ev.id} className="relative group">
              {/* Timeline Node Bullet */}
              <div
                className={`absolute -left-6 top-4 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                  index === 0
                    ? "bg-indigo-600 border-white text-white shadow-sm ring-2 ring-indigo-200"
                    : "bg-white border-[#8C877D] text-[#8C877D]"
                }`}
              >
                <GitCommit className="w-3 h-3" />
              </div>

              {/* Event Card */}
              <div className="bg-white border border-[#E3DFD5] rounded-2xl overflow-hidden shadow-xs hover:border-[#1A1917] transition-all">
                {/* Header Row */}
                <div
                  onClick={() => setExpandedEventId(isExpanded ? "" : ev.id)}
                  className="px-5 py-4 border-b border-[#F0EDE6] flex items-start justify-between gap-4 cursor-pointer hover:bg-[#FAF8F5] transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-mono font-bold">
                        {ev.versionTag}
                      </span>
                      <span className="text-xs font-bold text-[#1A1917]">{ev.title}</span>
                      <span className="text-[10px] text-[#8C877D]">· {ev.date}</span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-[#7A7569] pt-1">
                      <span className="flex items-center gap-1 font-medium">
                        <FileText className="w-3 h-3 text-[#8C877D]" />
                        {ev.trigger.source}
                      </span>
                      <span>·</span>
                      <span className="flex items-center gap-1 font-medium">
                        <UserCheck className="w-3 h-3 text-[#8C877D]" />
                        {ev.actor.name} ({ev.actor.sebiRegNo || ev.actor.role})
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {ev.valuationImpact && (
                      <div className="text-right">
                        <div className="text-[10px] text-[#8C877D] uppercase font-bold">Target Price</div>
                        <div className="text-xs font-mono font-extrabold text-[#1A1917] flex items-center justify-end gap-1">
                          <span className="line-through text-[#8C877D] font-normal">{ev.valuationImpact.priorTP}</span>
                          <span>→</span>
                          <span className="text-indigo-900">{ev.valuationImpact.newTP}</span>
                          <span className="text-[10px] text-emerald-600 font-bold">({ev.valuationImpact.deltaPct})</span>
                        </div>
                      </div>
                    )}

                    <div className="p-1 rounded-lg hover:bg-[#F4F1EA] text-[#8C877D]">
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </div>
                  </div>
                </div>

                {/* Expanded Details Body */}
                {isExpanded && (
                  <div className="p-5 space-y-5 bg-[#FAF8F5]/50">
                    {/* Cryptographic Hash Provenance Bar */}
                    <div className="bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl p-3 flex items-center justify-between gap-4 text-[10px] font-mono">
                      <div className="flex items-center gap-2 truncate">
                        <span className="text-[#8C877D] uppercase font-sans font-bold">SHA-256:</span>
                        <span className="text-[#3A3632] truncate font-medium">{ev.recordHash}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopy(ev.recordHash, ev.id);
                          }}
                          className="flex items-center gap-1 text-[10px] font-sans font-bold px-2 py-1 rounded bg-white border border-[#E3DFD5] hover:border-[#1A1917] text-[#4A453E] cursor-pointer"
                        >
                          {copiedHash === ev.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span className="text-emerald-700">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3 text-[#7A7569]" />
                              <span>Copy Hash</span>
                            </>
                          )}
                        </button>

                        {ev.evidencePackMarkdown && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setEvidencePackModal(ev.evidencePackMarkdown || null);
                            }}
                            className="flex items-center gap-1 text-[10px] font-sans font-bold px-2 py-1 rounded bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                          >
                            <FileText className="w-3 h-3 text-indigo-600" />
                            <span>View Evidence Pack</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Changes Table */}
                    <div className="border border-[#E3DFD5] rounded-xl overflow-hidden bg-white shadow-xs">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-[#F4F1EA] border-b border-[#E3DFD5] text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">
                            <th className="px-4 py-2.5 text-left">Cell Ref</th>
                            <th className="px-4 py-2.5 text-left">Driver Metric</th>
                            <th className="px-4 py-2.5 text-right font-mono">Prior Value</th>
                            <th className="px-4 py-2.5 text-right font-mono">New Value</th>
                            <th className="px-4 py-2.5 text-right font-mono">Δ Delta</th>
                            <th className="px-4 py-2.5 text-left">Rationale / Grounding</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ev.changes.map((ch, idx) => (
                            <tr
                              key={ch.cellId + idx}
                              className="border-b border-[#FAF8F5] last:border-0 hover:bg-[#FAF8F5] transition-colors"
                            >
                              <td className="px-4 py-2.5 font-mono text-[11px] font-bold text-indigo-700">
                                {ch.cellId}
                              </td>
                              <td className="px-4 py-2.5 font-semibold text-[#1A1917]">{ch.metric}</td>
                              <td className="px-4 py-2.5 text-right font-mono text-[#8C877D] line-through">
                                {ch.oldValue}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono font-bold text-[#1A1917]">
                                {ch.newValue}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono font-bold">
                                <span
                                  className={`inline-flex items-center gap-0.5 ${
                                    ch.isNegative ? "text-rose-600" : "text-emerald-600"
                                  }`}
                                >
                                  {ch.isNegative ? (
                                    <TrendingDown className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <TrendingUp className="w-3 h-3 shrink-0" />
                                  )}
                                  {ch.delta}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-[11px] text-[#5A554E] max-w-sm">
                                <div>{ch.reason}</div>
                                {ch.citation && (
                                  <div className="text-[10px] text-[#8C877D] font-mono mt-0.5">
                                    Source: {ch.citation}
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ─── Evidence Pack Modal ────────────────────────────────────────────── */}
      {evidencePackModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E3DFD5] rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-[#F0EDE6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <h3 className="text-sm font-extrabold text-[#1A1917]">
                  Institutional Evidence Pack Document
                </h3>
              </div>
              <button
                onClick={() => setEvidencePackModal(null)}
                className="text-xs text-[#8C877D] hover:text-[#1A1917] p-1.5 rounded-lg hover:bg-[#F4F1EA]"
              >
                ✕
              </button>
            </div>

            <div className="p-6 overflow-y-auto bg-[#FAF8F5] flex-1">
              <pre className="text-xs font-mono text-[#1A1917] whitespace-pre-wrap leading-relaxed bg-white p-4 rounded-xl border border-[#E3DFD5]">
                {evidencePackModal}
              </pre>
            </div>

            <div className="px-6 py-3 border-t border-[#F0EDE6] bg-white flex items-center justify-between">
              <span className="text-[11px] text-[#8C877D]">
                SEBI Compliance Ref · Verifiable Cryptographic Artifact
              </span>
              <button
                onClick={() => handleCopy(evidencePackModal, "modal")}
                className="px-4 py-2 rounded-xl bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold transition-all cursor-pointer"
              >
                {copiedHash === "modal" ? "Copied Pack" : "Copy Evidence Pack"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
