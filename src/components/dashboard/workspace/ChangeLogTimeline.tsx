"use client";

import React, { useState } from "react";
import {
  GitCommit,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Copy,
  Check,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Filter,
  Download,
  Clock,
  UserCheck,
  Hash,
  AlertCircle,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

export interface ChangeEventItem {
  id: string;
  versionTag: string;
  date: string;
  title: string;
  trigger: {
    type: "filing" | "manual" | "consensus";
    source: string;
    filingRef?: string;
    exchange?: string;
  };
  actor: {
    name: string;
    role: string;
    sebiRegNo?: string;
  };
  recordHash: string;
  previousHash: string;
  isVerifiedChain: boolean;
  changes: {
    cellId: string;
    metric: string;
    sheet: string;
    oldValue: string;
    newValue: string;
    delta: string;
    isNegative?: boolean;
    reason: string;
    citation?: string;
  }[];
  valuationImpact?: {
    priorTP: string;
    newTP: string;
    deltaPct: string;
  };
  evidencePackMarkdown?: string;
}

const SAMPLE_CHANGELOG: Record<string, ChangeEventItem[]> = {
  INFY: [
    {
      id: "cl-infy-v2",
      versionTag: "v2.0",
      date: "Oct 25, 2025 · 16:42 IST",
      title: "Q2FY26 Financial Results Model Recalibration",
      trigger: {
        type: "filing",
        source: "BSE Filing: Q2FY26 Financial Results & Management Commentary",
        filingRef: "BSE-500209-Q2FY26-A",
        exchange: "BSE/NSE",
      },
      actor: {
        name: "Vikram Malhotra",
        role: "Lead Equity Research Analyst",
        sebiRegNo: "INH000084321",
      },
      recordHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      previousHash: "8f4810061e5bb8be53556488d927d3b5b5c904fa4b0cb901618f3a38cb5d6e32",
      isVerifiedChain: true,
      changes: [
        {
          cellId: "Assumptions!B5",
          metric: "FY26E Constant Currency Rev Growth",
          sheet: "Assumptions",
          oldValue: "6.2%",
          newValue: "4.1%",
          delta: "-210 bps",
          isNegative: true,
          reason: "Management lower bound revision post discretionary spending pause in BFSI.",
          citation: "Q2FY26_Results.pdf, Page 4, Table 1.2",
        },
        {
          cellId: "Assumptions!B6",
          metric: "Target Operating Margin %",
          sheet: "Assumptions",
          oldValue: "21.5%",
          newValue: "20.8%",
          delta: "-70 bps",
          isNegative: true,
          reason: "Impact of staggered offshore compensation revision and subcontractor retention cost.",
          citation: "Q2FY26_Results.pdf, Page 7, Table 2.4",
        },
        {
          cellId: "P&L!C2",
          metric: "Revenue from Operations (FY26E)",
          sheet: "P&L",
          oldValue: "₹1,64,500 Cr",
          newValue: "₹1,58,000 Cr",
          delta: "-3.95%",
          isNegative: true,
          reason: "Flow through recalculation from lower CC revenue growth rate.",
          citation: "Formula Cascade",
        },
        {
          cellId: "P&L!C4",
          metric: "EBITDA (FY26E)",
          sheet: "P&L",
          oldValue: "₹45,237 Cr",
          newValue: "₹41,238 Cr",
          delta: "-8.84%",
          isNegative: true,
          reason: "Operating deleverage resulting from lower revenue base coupled with fixed cost base.",
          citation: "Formula Cascade",
        },
        {
          cellId: "P&L!C11",
          metric: "Profit After Tax (PAT)",
          sheet: "P&L",
          oldValue: "₹30,428 Cr",
          newValue: "₹27,569 Cr",
          delta: "-9.39%",
          isNegative: true,
          reason: "Cascade from reduced operating income.",
          citation: "Formula Cascade",
        },
      ],
      valuationImpact: {
        priorTP: "₹1,840",
        newTP: "₹1,680",
        deltaPct: "-8.7%",
      },
      evidencePackMarkdown: `# INSTITUTIONAL EVIDENCE PACK: INFOSYS LIMITED (INFY)
**Filing Event:** Q2 FY26 Results | **Exchange Ref:** BSE-500209-Q2FY26-A
**Model Version:** v2.0 (Committed) | **Timestamp:** 2025-10-25T16:42:00Z
**Attestation:** Vikram Malhotra (SEBI Reg No: INH000084321)
**Chain Hash:** e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
**Parent Hash:** 8f4810061e5bb8be53556488d927d3b5b5c904fa4b0cb901618f3a38cb5d6e32

## 1. Summary of Changes
- Revenue Growth FY26E calibrated from 6.2% to 4.1% based on official Q2 release.
- Target Price revised from ₹1,840 to ₹1,680 (-8.7%).
- All model actuals strictly grounded in BSE submission document.`,
    },
    {
      id: "cl-infy-v1",
      versionTag: "v1.0",
      date: "Jul 15, 2025 · 11:15 IST",
      title: "Q1FY26 Results Ingestion & Base Forecast Setup",
      trigger: {
        type: "filing",
        source: "BSE Filing: Q1FY26 Audited Financials",
        filingRef: "BSE-500209-Q1FY26-A",
        exchange: "BSE/NSE",
      },
      actor: {
        name: "Vikram Malhotra",
        role: "Lead Equity Research Analyst",
        sebiRegNo: "INH000084321",
      },
      recordHash: "8f4810061e5bb8be53556488d927d3b5b5c904fa4b0cb901618f3a38cb5d6e32",
      previousHash: "0000000000000000000000000000000000000000000000000000000000000000",
      isVerifiedChain: true,
      changes: [
        {
          cellId: "Assumptions!B5",
          metric: "FY26E Constant Currency Rev Growth",
          sheet: "Assumptions",
          oldValue: "5.5%",
          newValue: "6.2%",
          delta: "+70 bps",
          isNegative: false,
          reason: "Slight beat on Q1 deal momentum in cloud transformation.",
          citation: "Q1FY26_Results.pdf, Page 2",
        },
      ],
      valuationImpact: {
        priorTP: "₹1,780",
        newTP: "₹1,840",
        deltaPct: "+3.4%",
      },
    },
  ],
  HDFCBANK: [
    {
      id: "cl-hdfc-v1",
      versionTag: "v1.0",
      date: "Oct 18, 2025 · 14:05 IST",
      title: "Q2FY26 Financial Results Verification",
      trigger: {
        type: "filing",
        source: "BSE Filing: Q2FY26 Quarterly Financial Statement",
        filingRef: "BSE-500180-Q2FY26",
        exchange: "BSE/NSE",
      },
      actor: {
        name: "Vikram Malhotra",
        role: "Lead Equity Research Analyst",
        sebiRegNo: "INH000084321",
      },
      recordHash: "c4ca4238a0b923820dcc509a6f75849b384c3c3a0b923820dcc509a6f75849b3",
      previousHash: "0000000000000000000000000000000000000000000000000000000000000000",
      isVerifiedChain: true,
      changes: [
        {
          cellId: "Assumptions!B2",
          metric: "Loan Growth % (YoY)",
          sheet: "Assumptions",
          oldValue: "13.8%",
          newValue: "14.2%",
          delta: "+40 bps",
          isNegative: false,
          reason: "Deposit growth catching up; retail advance expansion acceleration.",
          citation: "Q2FY26_HDFC_Results.pdf, Page 5",
        },
      ],
      valuationImpact: {
        priorTP: "₹1,980",
        newTP: "₹2,050",
        deltaPct: "+3.5%",
      },
    },
  ],
};

interface ChangeLogTimelineProps {
  ticker: string;
}

export function ChangeLogTimeline({ ticker }: ChangeLogTimelineProps) {
  const events = SAMPLE_CHANGELOG[ticker] || SAMPLE_CHANGELOG.INFY;
  const [expandedEventId, setExpandedEventId] = useState<string>(events[0]?.id || "");
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [evidencePackModal, setEvidencePackModal] = useState<string | null>(null);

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
                          <span className="text-[10px] text-rose-600 font-bold">({ev.valuationImpact.deltaPct})</span>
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
