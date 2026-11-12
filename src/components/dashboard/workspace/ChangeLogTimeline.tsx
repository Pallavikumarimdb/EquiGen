"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  GitCommit,
  ShieldCheck,
  ShieldAlert,
  FileText,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  UserCheck,
  TrendingDown,
  TrendingUp,
  Sparkles,
  Pencil,
  RotateCcw,
  Search,
  Download,
  GitCompare,
  MessageSquarePlus,
  ExternalLink,
  Layers,
  Filter,
  SlidersHorizontal,
} from "lucide-react";
import {
  getWorkspaceChangelog,
  syncWorkspaceChangelogFromServer,
  annotateWorkspaceChangelogEvent,
  rollbackWorkspaceToEvent,
  ChangeEventItem,
} from "@/lib/workspace/workspaceManager";
import {
  verifyChangelogChain,
  diffChangelogRevisions,
  formatChangelogCsv,
  ChangelogEventType,
} from "@/lib/workspace/changelogChain";

export type { ChangeEventItem };

interface ChangeLogTimelineProps {
  ticker: string;
  onJumpToCell?: (sheet: string, coord: string) => void;
}

type CategoryFilter =
  | "all"
  | "commits"
  | "ai"
  | "manual"
  | "whatif"
  | "governance";

const EVENT_TYPE_BADGE: Record<
  ChangelogEventType,
  { label: string; bg: string; text: string; border: string }
> = {
  version_commit: {
    label: "Model Commit",
    bg: "bg-indigo-50",
    text: "text-indigo-800",
    border: "border-indigo-200",
  },
  copilot_patch: {
    label: "AI Copilot Apply",
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-200",
  },
  copilot_undo: {
    label: "AI Copilot Undo",
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200",
  },
  manual_edit: {
    label: "Analyst Edit",
    bg: "bg-sky-50",
    text: "text-sky-800",
    border: "border-sky-200",
  },
  what_if_approval: {
    label: "What-If Calibration",
    bg: "bg-violet-50",
    text: "text-violet-800",
    border: "border-violet-200",
  },
  version_accept: {
    label: "SEBI Sign-off",
    bg: "bg-emerald-100",
    text: "text-emerald-900",
    border: "border-emerald-300",
  },
  version_reject: {
    label: "Version Rejected",
    bg: "bg-rose-50",
    text: "text-rose-800",
    border: "border-rose-200",
  },
  rollback: {
    label: "Audit Rollback",
    bg: "bg-orange-50",
    text: "text-orange-800",
    border: "border-orange-200",
  },
  signoff: {
    label: "Compliance Sign-off",
    bg: "bg-emerald-100",
    text: "text-emerald-900",
    border: "border-emerald-300",
  },
};

function getEventIcon(eventType?: ChangelogEventType) {
  switch (eventType) {
    case "copilot_patch":
      return <Sparkles className="w-3 h-3" />;
    case "copilot_undo":
    case "rollback":
    case "version_reject":
      return <RotateCcw className="w-3 h-3" />;
    case "manual_edit":
      return <Pencil className="w-3 h-3" />;
    case "version_accept":
    case "signoff":
      return <ShieldCheck className="w-3 h-3" />;
    default:
      return <GitCommit className="w-3 h-3" />;
  }
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseSheetAndCoord(cellId: string, fallbackSheet: string): { sheet: string; coord: string } {
  const bang = cellId.indexOf("!");
  if (bang > 0) {
    return {
      sheet: cellId.slice(0, bang),
      coord: cellId.slice(bang + 1).trim().toUpperCase(),
    };
  }
  return {
    sheet: fallbackSheet || "Assumptions",
    coord: cellId.trim().toUpperCase(),
  };
}

export function ChangeLogTimeline({ ticker, onJumpToCell }: ChangeLogTimelineProps) {
  const [events, setEvents] = useState<ChangeEventItem[]>(() => getWorkspaceChangelog(ticker));
  const [expandedEventId, setExpandedEventId] = useState<string>("");
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [evidencePackModal, setEvidencePackModal] = useState<string | null>(null);
  const [showChainDiagnostics, setShowChainDiagnostics] = useState(false);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [sheetFilter, setSheetFilter] = useState<string>("all");

  // Side-by-side Revision Compare Mode
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [compareOlderId, setCompareOlderId] = useState<string>("");
  const [compareNewerId, setCompareNewerId] = useState<string>("");

  // Rollback confirm & Supervisory Note draft per event
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);
  const [noteDraftById, setNoteDraftById] = useState<Record<string, string>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    const list = getWorkspaceChangelog(ticker);
    setEvents(list);
    if (list[0]?.id) {
      setExpandedEventId(list[0].id);
      setCompareNewerId(list[0].id);
      setCompareOlderId(list[list.length - 1]?.id || list[0].id);
    }

    let cancelled = false;
    syncWorkspaceChangelogFromServer(ticker).then((merged) => {
      if (cancelled || merged.length === 0) return;
      setEvents(merged);
      setExpandedEventId((prev) => prev || merged[0]?.id || "");
      setCompareNewerId((prev) => prev || merged[0]?.id || "");
      setCompareOlderId((prev) => prev || merged[merged.length - 1]?.id || "");
    });

    return () => {
      cancelled = true;
    };
  }, [ticker]);

  useEffect(() => {
    const handleWorkspaceUpdate = (e: Event) => {
      const custom = e as CustomEvent<{ ticker?: string }>;
      if (!custom.detail?.ticker || custom.detail.ticker.toUpperCase() === ticker.toUpperCase()) {
        const updated = getWorkspaceChangelog(ticker);
        setEvents(updated);
        if (updated[0]?.id) {
          setExpandedEventId(updated[0].id);
          setCompareNewerId(updated[0].id);
          setCompareOlderId((prev) =>
            updated.some((ev) => ev.id === prev) ? prev : updated[updated.length - 1]?.id || ""
          );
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

  const chainVerification = useMemo(() => verifyChangelogChain(events, ticker), [events, ticker]);

  const availableSheets = useMemo(() => {
    const set = new Set<string>();
    events.forEach((ev) => ev.changes?.forEach((c) => c.sheet && set.add(c.sheet)));
    return Array.from(set);
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      const evType = ev.eventType || (ev.trigger.type === "filing" ? "version_commit" : "manual_edit");
      if (categoryFilter === "commits" && evType !== "version_commit") return false;
      if (categoryFilter === "ai" && evType !== "copilot_patch" && evType !== "copilot_undo") {
        return false;
      }
      if (categoryFilter === "manual" && evType !== "manual_edit") return false;
      if (
        categoryFilter === "whatif" &&
        evType !== "what_if_approval" &&
        ev.trigger.type !== "filing"
      ) {
        return false;
      }
      if (
        categoryFilter === "governance" &&
        evType !== "version_accept" &&
        evType !== "version_reject" &&
        evType !== "rollback" &&
        evType !== "signoff"
      ) {
        return false;
      }

      if (
        sheetFilter !== "all" &&
        !ev.changes?.some((c) => c.sheet.toLowerCase() === sheetFilter.toLowerCase())
      ) {
        return false;
      }

      if (q) {
        const hay = [
          ev.title,
          ev.versionTag,
          ev.actor.name,
          ev.actor.role,
          ev.actor.sebiRegNo || "",
          ev.trigger.source,
          ev.trigger.filingRef || "",
          ev.recordHash,
          ...(ev.notes || []).map((n) => `${n.author} ${n.note}`),
          ...(ev.changes || []).flatMap((c) => [
            c.cellId,
            c.metric,
            c.sheet,
            c.oldValue,
            c.newValue,
            c.reason,
            c.citation || "",
          ]),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [events, categoryFilter, sheetFilter, searchQuery]);

  const compareRows = useMemo(() => {
    if (!isCompareOpen || !compareOlderId || !compareNewerId) return [];
    return diffChangelogRevisions(events, compareOlderId, compareNewerId);
  }, [isCompareOpen, events, compareOlderId, compareNewerId]);

  const stats = useMemo(() => {
    const aiCount = events.filter(
      (e) => e.eventType === "copilot_patch" || e.eventType === "copilot_undo" || e.trigger.type === "ai_copilot"
    ).length;
    const manualCount = events.filter((e) => e.eventType === "manual_edit").length;
    const commitCount = events.filter(
      (e) => !e.eventType || e.eventType === "version_commit" || e.trigger.type === "filing"
    ).length;
    const tpEvents = [...events].reverse().filter((e) => e.valuationImpact?.newTP);
    const earliestTP = tpEvents[0]?.valuationImpact?.priorTP || tpEvents[0]?.valuationImpact?.newTP;
    const latestTP = tpEvents[tpEvents.length - 1]?.valuationImpact?.newTP;
    const latestDelta = tpEvents[tpEvents.length - 1]?.valuationImpact?.deltaPct;

    return { aiCount, manualCount, commitCount, earliestTP, latestTP, latestDelta };
  }, [events]);

  const showBanner = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 5000);
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedHash(id);
    setTimeout(() => setCopiedHash(null), 2000);
  };

  const handleExportCsv = () => {
    const csv = formatChangelogCsv(ticker, filteredEvents);
    downloadTextFile(`${ticker}_Model_Audit_Changelog.csv`, csv, "text/csv;charset=utf-8;");
    showBanner(`Exported ${filteredEvents.length} audit events to CSV.`);
  };

  const handleExportJsonProof = () => {
    const payload = JSON.stringify(
      {
        ticker,
        exportedAt: new Date().toISOString(),
        complianceStandard: "SEBI (Research Analysts) Regulations Audit Ledger",
        chainVerification,
        events: filteredEvents,
      },
      null,
      2
    );
    downloadTextFile(
      `${ticker}_SHA256_Audit_Proof.json`,
      payload,
      "application/json;charset=utf-8;"
    );
    showBanner("Downloaded SHA-256 cryptographic proof bundle.");
  };

  const handleConfirmRollback = (ev: ChangeEventItem) => {
    const rollbackEv = rollbackWorkspaceToEvent(ticker, ev.id);
    setConfirmRollbackId(null);
    if (rollbackEv) {
      showBanner(`Rolled back ${ev.versionTag} and appended SHA-256 audit entry ${rollbackEv.recordHash.slice(0, 10)}…`);
    }
  };

  const handleAddNote = (evId: string) => {
    const text = (noteDraftById[evId] || "").trim();
    if (!text) return;
    const created = annotateWorkspaceChangelogEvent(ticker, evId, { note: text });
    if (created) {
      setNoteDraftById((prev) => ({ ...prev, [evId]: "" }));
      showBanner("Supervisory compliance note recorded.");
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#FAF8F5] p-5 space-y-5">
      {toastMsg && (
        <div className="bg-[#1A1917] text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-md flex items-center justify-between animate-fadeIn">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            {toastMsg}
          </span>
          <button onClick={() => setToastMsg(null)} className="text-white/60 hover:text-white cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* ─── Header Banner & Compliance Actions ─────────────────────────────── */}
      <div className="bg-white border border-[#E3DFD5] rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#8C877D] uppercase tracking-wider">
                Audit &amp; Compliance Ledger
              </span>
              <button
                type="button"
                data-testid="changelog-chain-badge"
                onClick={() => setShowChainDiagnostics((v) => !v)}
                className={`flex items-center gap-1.5 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border cursor-pointer transition-all ${
                  chainVerification.isValid
                    ? "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200/70"
                    : "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200/70"
                }`}
                title="Click to inspect cryptographic SHA-256 chain verification diagnostics"
              >
                {chainVerification.isValid ? (
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                ) : (
                  <ShieldAlert className="w-3 h-3 text-rose-600" />
                )}
                <span>
                  {chainVerification.isValid
                    ? `Verified SHA-256 Chain · ${chainVerification.verifiedCount}/${chainVerification.totalCount} Blocks`
                    : `Chain Warning · ${chainVerification.brokenLinks.length} Broken Link(s)`}
                </span>
              </button>
            </div>
            <h2 className="text-base font-extrabold text-[#1A1917] tracking-tight">
              Immutable Model Update &amp; Change Log History — {ticker}
            </h2>
            <p className="text-xs text-[#7A7569]">
              Append-only 5W audit stream uniting Model Commits, AI Copilot Diff-Cards, Direct Excel Edits, What-If Calibrations &amp; Rollbacks.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsCompareOpen((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                isCompareOpen
                  ? "bg-[#1A1917] text-white border-[#1A1917]"
                  : "bg-[#FAF8F5] text-[#1A1917] border-[#DDD9CE] hover:border-[#1A1917]"
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Compare Revisions</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-[#1A1917] border border-[#DDD9CE] hover:border-[#1A1917] transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#7A7569]" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportJsonProof}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 transition-all cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
              <span>SHA-256 Proof JSON</span>
            </button>
          </div>
        </div>

        {/* Chain Verification Diagnostics Panel */}
        {showChainDiagnostics && (
          <div className="bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl p-3.5 text-[11px] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#1A1917]">
                Cryptographic Provenance Proof ({chainVerification.hashAlgorithm})
              </span>
              <span className="font-mono text-[10px] text-[#5A554E]">
                HEAD: {chainVerification.headHash.slice(0, 20)}… · GENESIS: {chainVerification.genesisHash.slice(0, 12)}…
              </span>
            </div>
            {chainVerification.brokenLinks.length > 0 ? (
              <ul className="space-y-1 text-rose-700 font-mono text-[10px]">
                {chainVerification.brokenLinks.map((b, i) => (
                  <li key={i}>
                    • [{b.versionTag}] {b.reason}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-emerald-700 font-medium">
                All {chainVerification.totalCount} chronological revision blocks pass SHA-256 parent-child hash linkage and payload integrity verification.
              </p>
            )}
          </div>
        )}

        {/* Executive KPI & Valuation Attribution Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE6DD] p-3">
            <div className="text-[10px] font-bold text-[#8C877D] uppercase">Total Revisions</div>
            <div className="text-lg font-extrabold text-[#1A1917] mt-0.5">{events.length}</div>
            <div className="text-[10px] text-[#7A7569] mt-0.5">
              {stats.commitCount} commits · {stats.aiCount} AI · {stats.manualCount} manual
            </div>
          </div>

          <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE6DD] p-3">
            <div className="text-[10px] font-bold text-[#8C877D] uppercase">Target Price Bridge</div>
            <div className="text-sm font-mono font-extrabold text-[#1A1917] mt-1 flex items-center gap-1.5">
              {stats.latestTP ? (
                <>
                  <span className="text-[#7A7569] font-normal">{stats.earliestTP}</span>
                  <span>→</span>
                  <span className="text-indigo-800">{stats.latestTP}</span>
                  {stats.latestDelta && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                      {stats.latestDelta}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs font-sans text-[#7A7569]">Cell-level delta log active</span>
              )}
            </div>
            <div className="text-[10px] text-[#7A7569] mt-0.5">Tracked across version milestones</div>
          </div>

          <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE6DD] p-3">
            <div className="text-[10px] font-bold text-[#8C877D] uppercase">Worksheets Audited</div>
            <div className="text-lg font-extrabold text-[#1A1917] mt-0.5">{availableSheets.length}</div>
            <div className="text-[10px] text-[#7A7569] truncate mt-0.5">
              {availableSheets.join(", ") || "Workbook"}
            </div>
          </div>

          <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE6DD] p-3">
            <div className="text-[10px] font-bold text-[#8C877D] uppercase">Latest Head Block</div>
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="text-xs font-mono font-bold text-[#1A1917] truncate">
                {events[0]?.recordHash.slice(0, 14) || "—"}…
              </span>
              {events[0] && (
                <button
                  type="button"
                  onClick={() => handleCopy(events[0].recordHash, "head-hash")}
                  className="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-[#E3DFD5] hover:border-[#1A1917] cursor-pointer"
                >
                  {copiedHash === "head-hash" ? "Copied" : "Copy"}
                </button>
              )}
            </div>
            <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">
              {events[0]?.versionTag || "v1.0"} · FIPS 180-4 SHA-256
            </div>
          </div>
        </div>
      </div>

      {/* ─── Side-by-Side Revision Diff Matrix ───────────────────────────────── */}
      {isCompareOpen && events.length >= 1 && (
        <div
          data-testid="changelog-compare-panel"
          className="bg-white border-2 border-[#1A1917] rounded-2xl p-5 shadow-sm space-y-4 animate-fadeIn"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-indigo-700" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1A1917]">
                Side-by-Side Revision Diff Matrix
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#7A7569]">Baseline:</span>
                <select
                  aria-label="Compare baseline revision"
                  value={compareOlderId}
                  onChange={(e) => setCompareOlderId(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-[#DDD9CE] bg-[#FAF8F5] text-xs font-semibold text-[#1A1917]"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.versionTag} — {ev.title.slice(0, 36)}
                    </option>
                  ))}
                </select>
              </label>
              <span className="text-[#8C877D]">→</span>
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#7A7569]">Target:</span>
                <select
                  aria-label="Compare target revision"
                  value={compareNewerId}
                  onChange={(e) => setCompareNewerId(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-[#DDD9CE] bg-[#FAF8F5] text-xs font-semibold text-[#1A1917]"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.versionTag} — {ev.title.slice(0, 36)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {compareRows.length === 0 ? (
            <div className="text-xs text-[#7A7569] bg-[#FAF8F5] border border-dashed border-[#DDD9CE] rounded-xl p-4 text-center">
              Select two distinct revisions above to inspect cumulative cell &amp; formula deltas between them.
            </div>
          ) : (
            <div className="border border-[#E3DFD5] rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F4F1EA] border-b border-[#E3DFD5] text-[10px] font-bold text-[#8C877D] uppercase">
                    <th className="px-3 py-2 text-left">Cell Ref</th>
                    <th className="px-3 py-2 text-left">Driver Metric</th>
                    <th className="px-3 py-2 text-right font-mono">Baseline</th>
                    <th className="px-3 py-2 text-right font-mono">Target</th>
                    <th className="px-3 py-2 text-right font-mono">Net Δ</th>
                    <th className="px-3 py-2 text-left">Latest Rationale</th>
                  </tr>
                </thead>
                <tbody>
                  {compareRows.map((row) => {
                    const { sheet, coord } = parseSheetAndCoord(row.cellId, row.sheet);
                    return (
                      <tr key={row.cellId} className="border-b border-[#FAF8F5] last:border-0 hover:bg-[#FAF8F5]">
                        <td className="px-3 py-2 font-mono text-[11px]">
                          <button
                            type="button"
                            onClick={() => onJumpToCell?.(sheet, coord)}
                            className="font-bold text-indigo-700 hover:underline cursor-pointer"
                          >
                            {row.cellId}
                          </button>
                        </td>
                        <td className="px-3 py-2 font-semibold text-[#1A1917]">{row.metric}</td>
                        <td className="px-3 py-2 text-right font-mono text-[#7A7569]">
                          <div>{row.olderValue}</div>
                          {row.olderFormula && (
                            <div className="text-[10px] text-[#9A958B]">{row.olderFormula}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-[#1A1917]">
                          <div>{row.newerValue}</div>
                          {row.newerFormula && (
                            <div className="text-[10px] text-indigo-700">{row.newerFormula}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          <span className={row.isNegative ? "text-rose-600" : "text-emerald-600"}>
                            {row.delta}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-[#5A554E] max-w-xs truncate">
                          {row.latestReason}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── Filter & Search Toolbar ─────────────────────────────────────────── */}
      <div className="bg-white border border-[#E3DFD5] rounded-2xl p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Filter className="w-3.5 h-3.5 text-[#8C877D] mr-1" />
          {(
            [
              { id: "all", label: "All Events" },
              { id: "commits", label: "Model Commits" },
              { id: "ai", label: "AI Copilot" },
              { id: "manual", label: "Manual Edits" },
              { id: "whatif", label: "Filings & What-If" },
              { id: "governance", label: "Sign-off & Rollbacks" },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setCategoryFilter(chip.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                categoryFilter === chip.id
                  ? "bg-[#1A1917] text-white"
                  : "bg-[#FAF8F5] text-[#5A554E] hover:bg-[#EFECE6]"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#8C877D] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by cell (C2), metric, hash, filing..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF8F5] border border-[#DDD9CE] rounded-xl focus:outline-none focus:border-[#1A1917]"
            />
          </div>
          <div className="flex items-center gap-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#8C877D]" />
            <select
              aria-label="Filter by worksheet"
              value={sheetFilter}
              onChange={(e) => setSheetFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-[#FAF8F5] border border-[#DDD9CE] rounded-xl text-[#1A1917]"
            >
              <option value="all">All Sheets</option>
              {availableSheets.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ─── Timeline Feed ──────────────────────────────────────────────────── */}
      {filteredEvents.length === 0 ? (
        <div className="bg-white border border-dashed border-[#DDD9CE] rounded-2xl p-8 text-center space-y-2">
          <Layers className="w-6 h-6 text-[#8C877D] mx-auto" />
          <div className="text-xs font-bold text-[#1A1917]">No matching audit events</div>
          <p className="text-[11px] text-[#7A7569]">
            Adjust your filter or search query, or edit a workbook cell / apply an AI Copilot diff-card to create a new revision.
          </p>
        </div>
      ) : (
        <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-[#E3DFD5]">
          {filteredEvents.map((ev, index) => {
            const isExpanded = expandedEventId === ev.id;
            const evType: ChangelogEventType = ev.eventType || "version_commit";
            const badge = EVENT_TYPE_BADGE[evType] || EVENT_TYPE_BADGE.version_commit;
            const nodeVerifyState = chainVerification.nodeStatus[ev.id] || "verified";
            const isRollback = evType === "rollback" || evType === "copilot_undo";
            const canRollback =
              !isRollback && Array.isArray(ev.changes) && ev.changes.length > 0;

            return (
              <div key={ev.id} data-testid={`changelog-event-${ev.id}`} className="relative group">
                {/* Timeline Node Bullet */}
                <div
                  className={`absolute -left-6 top-4 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                    index === 0
                      ? "bg-[#1A1917] border-white text-amber-400 shadow-sm ring-2 ring-amber-200"
                      : evType === "copilot_patch"
                        ? "bg-emerald-50 border-emerald-600 text-emerald-700"
                        : evType === "manual_edit"
                          ? "bg-sky-50 border-sky-600 text-sky-700"
                          : "bg-white border-[#8C877D] text-[#8C877D]"
                  }`}
                >
                  {getEventIcon(evType)}
                </div>

                {/* Event Card */}
                <div className="bg-white border border-[#E3DFD5] rounded-2xl overflow-hidden shadow-xs hover:border-[#1A1917] transition-all">
                  {/* Header Row */}
                  <div
                    onClick={() => setExpandedEventId(isExpanded ? "" : ev.id)}
                    className="px-5 py-4 border-b border-[#F0EDE6] flex items-start justify-between gap-4 cursor-pointer hover:bg-[#FAF8F5] transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-mono font-bold">
                          {ev.versionTag}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.bg} ${badge.text} ${badge.border}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-xs font-bold text-[#1A1917]">{ev.title}</span>
                        <span className="text-[10px] text-[#8C877D]">· {ev.date}</span>
                      </div>

                      <div className="flex items-center gap-3 flex-wrap text-[11px] text-[#7A7569]">
                        <span className="flex items-center gap-1 font-medium">
                          <FileText className="w-3 h-3 text-[#8C877D]" />
                          {ev.trigger.source}
                        </span>
                        <span>·</span>
                        <span className="flex items-center gap-1 font-medium">
                          <UserCheck className="w-3 h-3 text-[#8C877D]" />
                          {ev.actor.name} ({ev.actor.sebiRegNo || ev.actor.role})
                        </span>
                        {ev.changes?.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-mono text-[10px] text-[#5A554E]">
                              {ev.changes.length} cell{ev.changes.length > 1 ? "s" : ""} modified
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {ev.valuationImpact && (
                        <div className="text-right">
                          <div className="text-[10px] text-[#8C877D] uppercase font-bold">Target Price</div>
                          <div className="text-xs font-mono font-extrabold text-[#1A1917] flex items-center justify-end gap-1">
                            <span className="line-through text-[#8C877D] font-normal">
                              {ev.valuationImpact.priorTP}
                            </span>
                            <span>→</span>
                            <span className="text-indigo-900">{ev.valuationImpact.newTP}</span>
                            <span className="text-[10px] text-emerald-600 font-bold">
                              ({ev.valuationImpact.deltaPct})
                            </span>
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
                    <div className="p-5 space-y-4 bg-[#FAF8F5]/50">
                      {/* Cryptographic Hash Provenance & Governance Actions Bar */}
                      <div className="bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-[10px] font-mono">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded font-sans font-bold ${
                              nodeVerifyState === "broken"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {nodeVerifyState === "broken" ? "Chain Mismatch" : "SHA-256 Linked"}
                          </span>
                          <span className="text-[#8C877D]">Parent:</span>
                          <span className="text-[#5A554E]">{ev.previousHash.slice(0, 12)}…</span>
                          <span className="text-[#8C877D]">→ Hash:</span>
                          <span className="text-[#1A1917] font-bold truncate max-w-[210px]">
                            {ev.recordHash}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopy(ev.recordHash, ev.id);
                            }}
                            className="flex items-center gap-1 text-[10px] font-sans font-bold px-2.5 py-1 rounded-lg bg-white border border-[#E3DFD5] hover:border-[#1A1917] text-[#4A453E] cursor-pointer"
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
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEvidencePackModal(ev.evidencePackMarkdown || null);
                              }}
                              className="flex items-center gap-1 text-[10px] font-sans font-bold px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                            >
                              <FileText className="w-3 h-3 text-indigo-600" />
                              <span>Evidence Pack</span>
                            </button>
                          )}

                          {canRollback && (
                            confirmRollbackId === ev.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleConfirmRollback(ev);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[10px] font-sans font-bold cursor-pointer"
                                >
                                  Confirm Restore
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmRollbackId(null);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-white border border-[#DDD9CE] text-[10px] font-sans font-semibold text-[#5A554E] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmRollbackId(ev.id);
                                }}
                                className="flex items-center gap-1 text-[10px] font-sans font-bold px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-200 hover:bg-orange-100 text-orange-800 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Rollback Change</span>
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {/* Changes Table */}
                      {ev.changes && ev.changes.length > 0 && (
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
                              {ev.changes.map((ch, idx) => {
                                const { sheet, coord } = parseSheetAndCoord(ch.cellId, ch.sheet);
                                return (
                                  <tr
                                    key={ch.cellId + idx}
                                    className="border-b border-[#FAF8F5] last:border-0 hover:bg-[#FAF8F5] transition-colors"
                                  >
                                    <td className="px-4 py-2.5 font-mono text-[11px]">
                                      {onJumpToCell ? (
                                        <button
                                          type="button"
                                          onClick={() => onJumpToCell(sheet, coord)}
                                          className="inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline cursor-pointer"
                                          title={`Jump to ${sheet}!${coord} in Excel Workbook`}
                                        >
                                          <span>{ch.cellId}</span>
                                          <ExternalLink className="w-2.5 h-2.5" />
                                        </button>
                                      ) : (
                                        <span className="font-bold text-indigo-700">{ch.cellId}</span>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5 font-semibold text-[#1A1917]">{ch.metric}</td>
                                    <td className="px-4 py-2.5 text-right font-mono text-[#8C877D]">
                                      <div className="line-through">{ch.oldValue}</div>
                                      {ch.oldFormula && (
                                        <div className="text-[10px] text-[#A29D93]">{ch.oldFormula}</div>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5 text-right font-mono font-bold text-[#1A1917]">
                                      <div>{ch.newValue}</div>
                                      {ch.newFormula && (
                                        <div className="text-[10px] text-indigo-700 font-normal">
                                          {ch.newFormula}
                                        </div>
                                      )}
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
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Supervisory Review Notes & Inline Annotation */}
                      <div className="bg-white border border-[#E3DFD5] rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A7569] flex items-center gap-1.5">
                            <MessageSquarePlus className="w-3.5 h-3.5 text-indigo-600" />
                            Supervisory &amp; Compliance Review Notes ({ev.notes?.length || 0})
                          </span>
                        </div>

                        {ev.notes && ev.notes.length > 0 && (
                          <div className="space-y-1.5">
                            {ev.notes.map((n) => (
                              <div
                                key={n.id}
                                className="text-[11px] bg-[#FAF8F5] border border-[#EAE6DD] rounded-lg px-3 py-2 flex items-start justify-between gap-2"
                              >
                                <div>
                                  <span className="font-bold text-[#1A1917]">{n.author}</span>
                                  <span className="text-[#8C877D]"> ({n.sebiRegNo || n.role}): </span>
                                  <span className="text-[#3A3632]">{n.note}</span>
                                </div>
                                <span className="text-[10px] font-mono text-[#8C877D] shrink-0">
                                  {new Date(n.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={noteDraftById[ev.id] || ""}
                            onChange={(e) =>
                              setNoteDraftById((prev) => ({ ...prev, [ev.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddNote(ev.id);
                              }
                            }}
                            placeholder="Attach supervisory review or SEBI compliance note..."
                            className="flex-1 px-3 py-1.5 text-xs bg-[#FAF8F5] border border-[#DDD9CE] rounded-lg focus:outline-none focus:border-[#1A1917]"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddNote(ev.id)}
                            className="px-3 py-1.5 rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Add Note
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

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
