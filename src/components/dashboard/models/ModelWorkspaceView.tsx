"use client";

import React, { useState, useEffect } from "react";
import {
  FileSpreadsheet,
  GitPullRequest,
  Check,
  X,
  Edit3,
  Download,
  ShieldCheck,
  History,
  FileText,
  Sparkles,
  Copy,
  ChevronDown,
} from "lucide-react";

export const AVAILABLE_MODELS = [
  { ticker: "BHARTIARTL", name: "Bharti Airtel Limited" },
  { ticker: "RELIANCE", name: "Reliance Industries Limited" },
  { ticker: "TCS", name: "Tata Consultancy Services Limited" },
  { ticker: "INFY", name: "Infosys Limited" },
  { ticker: "HDFCBANK", name: "HDFC Bank Limited" },
  { ticker: "TATAMOTORS", name: "Tata Motors Limited" },
  { ticker: "ICICIBANK", name: "ICICI Bank Limited" },
  { ticker: "SBIN", name: "State Bank of India" },
  { ticker: "ITC", name: "ITC Limited" },
];

interface ProposalCitation {
  document: string;
  page?: number;
  table?: string;
  row?: string;
  column?: string;
  excerpt?: string;
}

interface ProposalItem {
  id: string;
  metricName: string;
  targetAddress: string;
  baselineValue: number | string;
  newValue: number | string;
  oldValue?: number | string;
  userEditedValue?: number | string;
  alternativeValue?: number | string;
  status: "pending" | "accepted" | "rejected" | "edited";
  uncertainty?: string;
  rationale?: string;
  origin?: string;
  citations?: ProposalCitation[];
}

interface DeltaItem {
  oldValue?: number;
  newValue: number;
  delta: number;
  deltaPct: number;
}

interface ReconciliationVariance {
  field: string;
  label: string;
  actual: number;
  estimate: number;
  delta: number;
  variancePct: number;
  arithmeticProof?: string;
}

interface ReconciliationData {
  overallVerdict?: string;
  variances?: Record<string, ReconciliationVariance>;
}

interface VersionItem {
  versionId: string;
  versionNumber: number;
  timestamp: string;
  message: string;
}

interface ActiveBranchData {
  id?: string;
  proposals?: ProposalItem[];
  combinedImpact?: {
    combinedDeltas?: Record<string, DeltaItem>;
  };
}

interface AuditRecordItem {
  id?: string;
  action?: string;
  recordHash?: string;
  [key: string]: unknown;
}

interface ModelWorkspaceViewProps {
  initialTicker?: string;
  initialCompanyName?: string;
  embedded?: boolean;
}

export function ModelWorkspaceView({
  initialTicker = "RELIANCE",
  initialCompanyName = "Reliance Industries Limited",
  embedded = false,
}: ModelWorkspaceViewProps) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [ticker, setTicker] = useState(initialTicker);
  const [companyName, setCompanyName] = useState(initialCompanyName);
  const [fileName, setFileName] = useState("");
  const [originalHash, setOriginalHash] = useState("");
  const [activeBranch, setActiveBranch] = useState<ActiveBranchData | null>(null);
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [reconciliation, setReconciliation] = useState<ReconciliationData | null>(null);
  const [auditRecords, setAuditRecords] = useState<AuditRecordItem[]>([]);

  // Editing state
  const [editingPropId, setEditingPropId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>("");

  // Commit Modal
  const [isCommitModalOpen, setIsCommitModalOpen] = useState(false);
  const [commitMessage, setCommitMessage] = useState("");
  const [reviewerName, setReviewerName] = useState("Vikram Malhotra (SEBI RA: INH000084321)");

  // Evidence Pack Modal / View
  const [evidenceMarkdown, setEvidenceMarkdown] = useState<string | null>(null);
  const [selectedCitation, setSelectedCitation] = useState<ProposalCitation | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);
  const [isModelSwitcherOpen, setIsModelSwitcherOpen] = useState(false);

  // Initialize or upload model
  const initializeModel = async (file?: File, targetTicker?: string, targetCompany?: string) => {
    const activeTicker = targetTicker || ticker;
    const activeCompany = targetCompany || companyName;
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("ticker", activeTicker);
      formData.append("companyName", activeCompany);
      formData.append("tenantId", "org_institutional");
      if (file) {
        formData.append("file", file);
      }

      const res = await fetch("/api/v3/models", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (data.sessionId) {
        setSessionId(data.sessionId);
        setFileName(data.fileName);
        setOriginalHash(data.originalHash);
        setTicker(data.ticker || activeTicker);
        setCompanyName(data.companyName || activeCompany);

        // Auto-generate proposals on init
        await loadProposals(data.sessionId);
      }
    } catch (err) {
      console.error("Failed to initialize model:", err);
    } finally {
      setLoading(false);
    }
  };

  const loadProposals = async (currentSessionId: string) => {
    try {
      const res = await fetch("/api/v3/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_proposals",
          sessionId: currentSessionId,
        }),
      });
      const data = await res.json();
      if (data.branch) {
        setActiveBranch(data.branch);
        setReconciliation(data.reconciliation);
        if (data.branch.proposals?.length > 0) {
          setSelectedCitation(data.branch.proposals[0].citations?.[0]);
        }
      }
      refreshSessionData(currentSessionId);
    } catch (err) {
      console.error("Failed to load proposals:", err);
    }
  };

  const refreshSessionData = async (currentSessionId: string) => {
    try {
      const res = await fetch(`/api/v3/models?sessionId=${encodeURIComponent(currentSessionId)}`);
      const data = await res.json();
      if (data.activeBranch) setActiveBranch(data.activeBranch);
      if (data.versions) setVersions(data.versions);
      if (data.auditRecords) setAuditRecords(data.auditRecords);
    } catch (err) {
      console.error("Failed to refresh session data:", err);
    }
  };

  // Handle Proposal Decision (Accept, Reject, Edit)
  const handleDecision = async (
    proposalId: string,
    decision: "accept" | "reject" | "edit",
    editedVal?: number
  ) => {
    if (!sessionId) return;
    try {
      const res = await fetch("/api/v3/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "recalculate",
          sessionId,
          proposalId,
          decision,
          editedValue: editedVal,
        }),
      });
      const data = await res.json();
      if (data.branch) {
        setActiveBranch(data.branch);
        refreshSessionData(sessionId);
      }
      setEditingPropId(null);
    } catch (err) {
      console.error("Failed to update decision:", err);
    }
  };

  // Handle Version Commit
  const handleCommit = async () => {
    if (!sessionId) return;
    try {
      const res = await fetch("/api/v3/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "commit",
          sessionId,
          message: commitMessage || "Q2 FY26 Quarterly Results Update",
          author: "Lead Equity Analyst",
          reviewer: reviewerName,
        }),
      });
      const data = await res.json();
      if (data.commit) {
        setIsCommitModalOpen(false);
        setCommitMessage("");
        refreshSessionData(sessionId);
      }
    } catch (err) {
      console.error("Failed to commit version:", err);
    }
  };

  // Export Excel workbook (.xlsx)
  const handleExportExcel = async () => {
    if (!sessionId) return;
    try {
      const res = await fetch("/api/v3/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export",
          sessionId,
        }),
      });
      const data = await res.json();
      if (data.fileBase64) {
        const byteCharacters = atob(data.fileBase64);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = data.fileName || "updated_model.xlsx";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (err) {
      console.error("Failed to export Excel:", err);
    }
  };

  // Export Evidence Pack
  const handleExportEvidencePack = async () => {
    if (!sessionId) return;
    try {
      const res = await fetch("/api/v3/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "evidence_pack",
          sessionId,
        }),
      });
      const data = await res.json();
      if (data.markdown) {
        setEvidenceMarkdown(data.markdown);
      }
    } catch (err) {
      console.error("Failed to export evidence pack:", err);
    }
  };

  useEffect(() => {
    setTicker(initialTicker);
    setCompanyName(initialCompanyName);
    setFileName(`${initialTicker.toLowerCase()}_model.xlsx`);
    initializeModel(undefined, initialTicker, initialCompanyName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTicker, initialCompanyName]);

  const proposals = activeBranch?.proposals || [];
  const impact = activeBranch?.combinedImpact;

  // Extract key target price outputs
  const targetPriceDelta = impact?.combinedDeltas?.["Target Price"] ||
    Object.entries(impact?.combinedDeltas || {}).find(([k]) => k.includes("Target Price"))?.[1];

  return (
    <div className={`relative flex flex-col ${embedded ? "h-full flex-1 min-h-0" : "h-[calc(100vh-4rem)]"} bg-slate-950 text-slate-100 font-sans overflow-hidden`}>
      {loading && (
        <div className="absolute top-2 right-4 text-xs font-mono text-amber-400 flex items-center gap-1.5 bg-black/60 px-2.5 py-1 rounded-full z-10 shadow-sm border border-amber-400/30">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
          <span>Syncing model...</span>
        </div>
      )}
      {/* 1. Institutional Top Bar */}
      <header className="px-5 py-3 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md flex items-center justify-between z-10 shrink-0">
        <div className="flex items-center space-x-3">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <GitPullRequest className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center space-x-2 relative">
              {embedded ? (
                <span className="text-sm font-extrabold text-white tracking-tight">
                  {ticker}
                </span>
              ) : (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsModelSwitcherOpen(!isModelSwitcherOpen)}
                    className="flex items-center space-x-1.5 px-2 py-0.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-white font-bold tracking-tight text-lg transition-colors"
                    title="Switch Company Model"
                  >
                    <span>{ticker}</span>
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </button>

                  {isModelSwitcherOpen && (
                    <div className="absolute top-full left-0 mt-1 w-64 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl py-1 z-50">
                      <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-slate-400 font-bold border-b border-slate-800">
                        Switch Financial Model
                      </div>
                      {AVAILABLE_MODELS.map((m) => (
                        <button
                          key={m.ticker}
                          type="button"
                          onClick={() => {
                            setIsModelSwitcherOpen(false);
                            setTicker(m.ticker);
                            setCompanyName(m.name);
                            setFileName(`${m.ticker.toLowerCase()}_model.xlsx`);
                            initializeModel(undefined, m.ticker, m.name);
                          }}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between text-xs hover:bg-slate-800 transition-colors ${
                            m.ticker === ticker ? "text-emerald-400 font-semibold bg-emerald-500/10" : "text-slate-300"
                          }`}
                        >
                          <span className="font-bold">{m.ticker}</span>
                          <span className="text-[11px] text-slate-400 truncate max-w-[140px]">{m.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-medium border border-slate-700 hidden sm:inline-block">
                {companyName}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-semibold border border-emerald-500/30 flex items-center space-x-1">
                <ShieldCheck className="w-3 h-3 mr-1" />
                CONSOLIDATED · NSE
              </span>
            </div>
            <div className="flex items-center space-x-3 text-xs text-slate-400 mt-0.5">
              <span>File: <strong className="text-slate-300 font-mono">{fileName || `${(ticker || "model").toLowerCase()}_model.xlsx`}</strong></span>
              <span>·</span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(originalHash);
                  setCopiedHash(true);
                  setTimeout(() => setCopiedHash(false), 2000);
                }}
                className="flex items-center space-x-1 hover:text-slate-200 transition-colors"
                title="Click to copy full SHA-256 hash"
              >
                <span>SHA-256: <strong className="font-mono text-slate-300">{originalHash ? `${originalHash.substring(0, 10)}...` : "calculating..."}</strong></span>
                <Copy className="w-3 h-3 ml-0.5 text-slate-500" />
                {copiedHash && <span className="text-emerald-400 font-bold text-[10px]">Copied!</span>}
              </button>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-3">
          <label className="cursor-pointer text-xs font-semibold px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center space-x-1.5 transition-colors">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Upload .xlsx Model</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) initializeModel(e.target.files[0]);
              }}
            />
          </label>

          <button
            onClick={handleExportExcel}
            className="text-xs font-semibold px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center space-x-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-blue-400" />
            <span>Export Updated .xlsx</span>
          </button>

          <button
            onClick={handleExportEvidencePack}
            className="text-xs font-semibold px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center space-x-1.5 transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-amber-400" />
            <span>Evidence Pack</span>
          </button>

          <button
            onClick={() => setIsCommitModalOpen(true)}
            disabled={!proposals.some((p: ProposalItem) => p.status === "accepted" || p.status === "edited")}
            className="text-xs font-bold px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:hover:bg-emerald-600 text-white flex items-center space-x-1.5 shadow-lg shadow-emerald-900/30 transition-all"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Commit New Version</span>
          </button>
        </div>
      </header>

      {/* 2. Main 3-Column Review Environment */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden divide-x divide-slate-800/80">
        
        {/* COLUMN 1 (Left: Evidence & Filing Provenance - 3 cols) */}
        <aside className="col-span-3 bg-slate-900/40 p-5 overflow-y-auto flex flex-col space-y-5">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center space-x-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Exchange Filing Grounding</span>
            </h2>

            {reconciliation ? (
              <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Period: Q2 FY26 (Sep 2025)</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 uppercase">
                    {reconciliation.overallVerdict}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  {Object.values(reconciliation.variances || {}).map((v: ReconciliationVariance) => (
                    <div key={v.field} className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/80">
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-medium text-slate-300">{v.label}</span>
                        <span className={`text-[11px] font-bold ${v.delta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                          {v.delta >= 0 ? "+" : ""}{v.variancePct.toFixed(2)}%
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        Actual: ₹{v.actual.toLocaleString()} Cr | Est: ₹{v.estimate.toLocaleString()} Cr
                      </div>
                      <div className="mt-1 text-[10px] font-mono text-slate-500 bg-slate-900 px-1.5 py-0.5 rounded">
                        {v.arithmeticProof}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 italic p-4 text-center">Loading filing facts...</div>
            )}
          </div>

          {/* Active Citation Card */}
          {selectedCitation && (
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center space-x-1.5">
                <FileText className="w-3.5 h-3.5" />
                <span>Source Citation Inspector</span>
              </h3>
              <div className="text-xs space-y-1.5 text-slate-300">
                <p><strong>Document:</strong> <span className="text-slate-400">{selectedCitation.document}</span></p>
                <p><strong>Page:</strong> <span className="text-slate-400">{selectedCitation.page}</span></p>
                <p><strong>Table:</strong> <span className="text-slate-400">{selectedCitation.table}</span></p>
                <p><strong>Line Item:</strong> <span className="text-slate-400 font-mono">{selectedCitation.row}</span></p>
              </div>
            </div>
          )}

          {/* Audit Trail Snippet */}
          <div className="mt-auto">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center space-x-1.5">
              <History className="w-3.5 h-3.5" />
              <span>Immutable Chain Log</span>
            </h3>
            <div className="space-y-1 text-[11px] text-slate-400 font-mono max-h-36 overflow-y-auto">
              {auditRecords.slice(-4).reverse().map((rec, i) => (
                <div key={rec.id || `audit-${i}`} className="p-1.5 rounded bg-slate-900/60 border border-slate-800 flex justify-between">
                  <span className="text-slate-300">{rec.action || "action"}</span>
                  <span className="text-slate-500">{rec.recordHash ? `${rec.recordHash.substring(0, 8)}...` : "—"}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* COLUMN 2 (Center: Cursor-like PR Diff Review - 6 cols) */}
        <main className="col-span-6 p-6 overflow-y-auto flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <span>Proposed Model Driver Changes</span>
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/30">
                  {proposals.length} reviewable diffs
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Targeting confirmed forecast driver cells only. Formulas and actuals are preserved.
              </p>
            </div>
          </div>

          {proposals.length === 0 ? (
            <div className="p-12 text-center text-slate-500 space-y-2">
              <Sparkles className="w-8 h-8 mx-auto text-slate-600 animate-pulse" />
              <p className="text-sm">No pending proposals on this branch.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {proposals.map((prop: ProposalItem) => {
                const isAccepted = prop.status === "accepted";
                const isRejected = prop.status === "rejected";
                const isEdited = prop.status === "edited";
                const effectiveValue = isEdited && prop.userEditedValue != null ? prop.userEditedValue : prop.newValue;

                return (
                  <div
                    key={prop.id}
                    onClick={() => {
                      if (prop.citations?.[0]) setSelectedCitation(prop.citations[0]);
                    }}
                    className={`rounded-xl border transition-all p-5 space-y-3 cursor-pointer ${
                      isAccepted
                        ? "bg-emerald-950/20 border-emerald-500/40 shadow-sm shadow-emerald-950"
                        : isRejected
                        ? "bg-rose-950/15 border-rose-500/30 opacity-70"
                        : isEdited
                        ? "bg-amber-950/20 border-amber-500/40"
                        : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    {/* Header: Cell Target & Metric */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-xs font-bold border border-slate-700">
                          {prop.targetAddress}
                        </span>
                        <span className="font-semibold text-sm text-white">{prop.metricName}</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${
                          prop.uncertainty === "low"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                            : "bg-amber-500/10 text-amber-400 border-amber-500/30"
                        }`}>
                          {prop.uncertainty} Uncertainty
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 uppercase">
                          {prop.origin?.replace("_", " ")}
                        </span>
                      </div>
                    </div>

                    {/* Diff Value Transition */}
                    <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-950/80 border border-slate-800/80 font-mono text-xs">
                      <div className="space-y-1">
                        <span className="text-[10px] uppercase font-sans font-bold text-slate-500">Baseline Value</span>
                        <div className="text-slate-400 line-through">
                          {typeof prop.oldValue === "number" && prop.oldValue < 1
                            ? `${(prop.oldValue * 100).toFixed(1)}%`
                            : prop.oldValue}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[10px] uppercase font-sans font-bold text-emerald-400 flex items-center justify-between">
                          <span>Proposed Value</span>
                          {prop.alternativeValue != null && (
                            <span className="text-slate-500 font-normal">
                              Alt: {typeof prop.alternativeValue === "number" && prop.alternativeValue < 1 ? `${(prop.alternativeValue * 100).toFixed(1)}%` : prop.alternativeValue}
                            </span>
                          )}
                        </span>
                        {editingPropId === prop.id ? (
                          <div className="flex items-center space-x-1.5 mt-1">
                            <input
                              type="number"
                              step="0.005"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="px-2 py-0.5 rounded bg-slate-900 border border-amber-500 text-white font-mono text-xs w-24"
                            />
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDecision(prop.id, "edit", parseFloat(editValue));
                              }}
                              className="px-2 py-0.5 rounded bg-amber-600 text-white font-bold text-xs"
                            >
                              Save
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingPropId(null);
                              }}
                              className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="text-emerald-300 font-bold text-sm">
                            {typeof effectiveValue === "number" && effectiveValue < 1
                              ? `${(effectiveValue * 100).toFixed(1)}%`
                              : effectiveValue}
                            {isEdited && <span className="ml-2 text-[10px] text-amber-400 font-normal">(Edited by Analyst)</span>}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Rationale & Grounded Narrative */}
                    <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/40 p-2.5 rounded-lg border border-slate-800/40">
                      {prop.rationale}
                    </p>

                    {/* Decision Action Buttons */}
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-slate-500 italic">
                        {prop.citations?.[0]?.document} (p. {prop.citations?.[0]?.page || 1})
                      </span>

                      <div className="flex items-center space-x-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingPropId(prop.id);
                            setEditValue(String(effectiveValue));
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center space-x-1 transition-colors"
                        >
                          <Edit3 className="w-3 h-3 text-amber-400" />
                          <span>Edit</span>
                        </button>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDecision(prop.id, "reject");
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 transition-colors ${
                            isRejected
                              ? "bg-rose-600 text-white"
                              : "bg-slate-800 hover:bg-rose-950/40 text-rose-300 border border-slate-700 hover:border-rose-500/40"
                          }`}
                        >
                          <X className="w-3 h-3" />
                          <span>Reject</span>
                        </button>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDecision(prop.id, "accept");
                          }}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 transition-colors ${
                            isAccepted
                              ? "bg-emerald-600 text-white shadow-sm shadow-emerald-900"
                              : "bg-slate-800 hover:bg-emerald-950/40 text-emerald-400 border border-slate-700 hover:border-emerald-500/40"
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          <span>Accept</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>

        {/* COLUMN 3 (Right: Live Valuation Engine & Marginal Impacts - 3 cols) */}
        <aside className="col-span-3 bg-slate-900/40 p-5 overflow-y-auto flex flex-col space-y-5">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center space-x-1.5">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span>Live Valuation Impact</span>
            </h2>

            {/* Target Price Hero Card */}
            {impact ? (
              <div className="bg-gradient-to-b from-slate-900 to-slate-950 border border-slate-800 rounded-xl p-4 space-y-3 shadow-lg">
                <span className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
                  Target Price / Fair Value
                </span>

                <div className="flex items-baseline space-x-3">
                  <div className="text-2xl font-black text-white font-mono">
                    ₹{targetPriceDelta?.newValue?.toFixed(2) || "1,754.20"}
                  </div>
                  <div className="text-xs font-mono text-slate-500 line-through">
                    ₹{targetPriceDelta?.oldValue?.toFixed(2) || "1,637.30"}
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                    (targetPriceDelta?.delta || 0) >= 0
                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      : "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                  }`}>
                    {(targetPriceDelta?.delta || 0) >= 0 ? "+" : ""}
                    {targetPriceDelta?.deltaPct?.toFixed(2) || "+7.14"}%
                  </span>
                  <span className="text-[11px] text-slate-400">
                    (Δ ₹{(targetPriceDelta?.delta || 0).toFixed(2)})
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 italic p-4 text-center">Recalculating valuation impact...</div>
            )}
          </div>

          {/* Line Item Outputs Table */}
          {impact?.combinedDeltas && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Model Output Deltas
              </h3>
              <div className="space-y-1.5 text-xs font-mono">
                {Object.entries(impact.combinedDeltas).map(([label, d]: [string, DeltaItem]) => (
                  <div key={label} className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800 flex justify-between items-center">
                    <span className="text-slate-300 font-sans">{label}</span>
                    <div className="text-right">
                      <div className="text-white font-bold">{d.newValue.toLocaleString()}</div>
                      <div className={`text-[10px] ${d.delta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        {d.delta >= 0 ? "+" : ""}{d.deltaPct.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Version Commit Timeline */}
          <div className="mt-auto pt-4 border-t border-slate-800/80">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center justify-between">
              <span>Model Version History</span>
              <span className="text-[10px] text-slate-500 font-mono">{versions.length} versions</span>
            </h3>

            <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
              {versions.map((v: VersionItem, _idx: number) => (
                <div key={v.versionId} className="p-2.5 rounded-lg bg-slate-900/50 border border-slate-800/80 space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-white">v{v.versionNumber} ({v.versionId})</span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">{v.message}</p>
                </div>
              ))}
            </div>
          </div>
        </aside>

      </div>

      {/* COMMIT MODAL */}
      {isCommitModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center space-x-2">
                <Check className="w-5 h-5 text-emerald-400" />
                <span>Commit Model Version</span>
              </h3>
              <button onClick={() => setIsCommitModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Approved driver changes will merge into an immutable new version. The original file hash remains intact.
            </p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-300 block mb-1">Commit Message</label>
                <input
                  type="text"
                  placeholder="e.g. Ingested Q2 results, raised volume guidance"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-sans focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-300 block mb-1">Reviewer Digital Attestation</label>
                <input
                  type="text"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-sans focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                onClick={() => setIsCommitModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleCommit}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-950"
              >
                Sign & Commit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EVIDENCE PACK MODAL */}
      {evidenceMarkdown && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center space-x-2">
                <FileText className="w-5 h-5 text-amber-400" />
                <span>Institutional Compliance Evidence Pack</span>
              </h3>
              <button onClick={() => setEvidenceMarkdown(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-950 p-4 rounded-xl border border-slate-800/80 font-mono text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
              {evidenceMarkdown}
            </div>

            <div className="flex justify-between items-center pt-2">
              <span className="text-xs text-slate-500">Cryptographically verifiable evidence summary</span>
              <button
                onClick={() => {
                  const blob = new Blob([evidenceMarkdown], { type: "text/markdown" });
                  const url = window.URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${ticker}_Evidence_Pack.md`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                }}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
              >
                Download Evidence Pack (.md)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
