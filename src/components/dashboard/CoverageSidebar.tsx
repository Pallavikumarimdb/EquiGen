"use client";

import React, { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import {
  FileText,
  Bot,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Building2,
  Settings,
  Square,
  Crown,
  Play,
  RotateCcw,
} from "lucide-react";
import { DashboardHistoryItem, HistoryFilterType, UserSessionProfile } from "./types";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import {
  getStoredComplianceMode,
  getValuationStance,
  PlatformComplianceMode,
} from "@/lib/compliance/compliance-mode";

interface CoverageSidebarProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  history: DashboardHistoryItem[];
  activeReportId: string | null;
  onSelectReport: (item: DashboardHistoryItem) => void;
  onDeleteReport: (e: React.MouseEvent, id: string) => void;
  onStopProcess?: (e: React.MouseEvent, id: string) => void;
  onResumeProcess?: (e: React.MouseEvent, id: string) => void;
  onReplayProcess?: (e: React.MouseEvent, id: string) => void;
  historyFilter?: HistoryFilterType;
  onFilterChange?: (filter: HistoryFilterType) => void;
  searchQuery: string;
  onOpenNewResearch: () => void;
  isLoading?: boolean;
  user?: UserSessionProfile | null;
}

export function CoverageSidebar({
  isOpen,
  onToggleOpen,
  history,
  activeReportId,
  onSelectReport,
  onDeleteReport,
  onStopProcess,
  onResumeProcess,
  onReplayProcess,
  historyFilter = "all",
  searchQuery,
  onOpenNewResearch,
  isLoading = false,
  user,
}: CoverageSidebarProps) {
  const [deleteTarget, setDeleteTarget] = useState<DashboardHistoryItem | null>(null);
  const [complianceMode, setComplianceMode] = useState<PlatformComplianceMode>("analytics");

  useEffect(() => {
    setComplianceMode(getStoredComplianceMode());
    const handleModeChange = (e: Event) => {
      const custom = e as CustomEvent<PlatformComplianceMode>;
      if (custom.detail) setComplianceMode(custom.detail);
    };
    window.addEventListener("equigen:compliance-mode-change", handleModeChange);
    return () => window.removeEventListener("equigen:compliance-mode-change", handleModeChange);
  }, []);

  const handleDeleteClick = useCallback((e: React.MouseEvent, item: DashboardHistoryItem) => {
    e.stopPropagation();
    setDeleteTarget(item);
  }, []);

  const handleConfirmDelete = useCallback(() => {
    if (deleteTarget) {
      onDeleteReport({ stopPropagation: () => {} } as React.MouseEvent, deleteTarget.id);
      setDeleteTarget(null);
    }
  }, [deleteTarget, onDeleteReport]);

  const handleCancelDelete = useCallback(() => {
    setDeleteTarget(null);
  }, []);

  // Filter history based on historyFilter and search query
  const filteredHistory = history.filter((item) => {
    if (historyFilter !== "all") {
      if (historyFilter === "autonomous" && item.sourceType === "manual") return false;
      if (historyFilter === "manual" && item.sourceType !== "manual") return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchComp = item.companyName.toLowerCase().includes(q);
      const matchTicker = (item.reportData?.company?.ticker || "").toLowerCase().includes(q);
      return matchComp || matchTicker;
    }
    return true;
  });

  return (
    <aside
      className={`h-full bg-[#EFECE6] border-r border-[#E2DFD6] flex flex-col shrink-0 transition-all duration-300 z-20 select-none ${
        isOpen ? "w-72" : "w-14"
      }`}
    >
      {/* Top Header: Coverage Universe Title & Collapse Toggle */}
      <div className="flex items-center justify-between px-3.5 py-3 border-b border-[#E2DFD6] shrink-0">
        {isOpen ? (
          <div>
            <span className="text-xs font-black uppercase tracking-wider text-[#1A1917]">Coverage Universe</span>
            <div className="text-[10px] text-[#7A7569] font-medium">{history.length} companies tracked</div>
          </div>
        ) : (
          <Building2 className="w-4 h-4 text-[#7A7569] mx-auto" />
        )}

        <button
          onClick={onToggleOpen}
          title={isOpen ? "Collapse Sidebar" : "Expand Sidebar"}
          className="p-1 rounded-lg hover:bg-[#E2DFD6] text-[#7A7569] hover:text-[#1A1917] transition-all ml-auto"
        >
          {isOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
      </div>

      {/* History Research List */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
        {isLoading ? (
          isOpen && (
            <div className="space-y-2 p-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="p-3 bg-[#F8F6F1] border border-[#E5E1D7] rounded-xl animate-pulse space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded-md bg-[#E2DFD6]" />
                    <div className="h-3 w-28 bg-[#E2DFD6] rounded" />
                  </div>
                  <div className="h-2 w-16 bg-[#E8E5DD] rounded" />
                </div>
              ))}
            </div>
          )
        ) : filteredHistory.length === 0 ? (
          isOpen && (
            <div className="p-4 text-center">
              <div className="w-10 h-10 rounded-xl bg-[#E4E0D6] text-[#7A7569] flex items-center justify-center mx-auto mb-2">
                <Building2 className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-[#1A1917]">No research notes found</p>
              <p className="text-[10px] text-[#7A7569] mt-1 mb-3">
                {searchQuery ? "Try a different search query" : "Launch an autonomous AI research note."}
              </p>
              <button
                onClick={onOpenNewResearch}
                className="w-full py-2 bg-[#1A1917] hover:bg-[#2E2B24] text-white text-[11px] font-bold rounded-xl shadow-xs"
              >
                + New Research
              </button>
            </div>
          )
        ) : (
          filteredHistory.map((item) => {
            const cleanActiveId = activeReportId ? activeReportId.replace(/^rep_/, "") : null;
            const cleanItemId = item.id.replace(/^rep_/, "");
            const isSelected = activeReportId === item.id || (cleanActiveId !== null && cleanActiveId === cleanItemId);
            const rating = item.reportData?.recommendation?.rating;
            const targetPrice = item.reportData?.recommendation?.targetPrice;
            const ticker = item.reportData?.company?.ticker;
            const isRunning = item.status === "running" || item.status === "pending";
            const isPaused = item.status === "paused";
            const isCancelled = item.status === "cancelled";
            const isFailed = item.status === "failed";
            const canResumeOrReplay = isPaused || isCancelled || isFailed;
            const isApproved = item.status === "approved" || item.status === "published";
            const stance = getValuationStance(rating, complianceMode, isApproved);
            const tpPrefix = complianceMode === "institutional" && isApproved ? "TP" : "FV";

            if (!isOpen) {
              // Collapsed Mini Icon Rail
              return (
                <div key={item.id} className="relative group/mini flex justify-center">
                  <button
                    onClick={() => onSelectReport(item)}
                    title={`${item.companyName} (${ticker || "TICKER"})${isRunning ? " [RUNNING - Click to view]" : isCancelled ? " [STOPPED]" : ""}`}
                    className={`w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-all relative ${
                      isSelected
                        ? "bg-[#1A1917] text-white font-bold shadow-sm"
                        : "text-[#59554A] hover:bg-[#E4E0D6]"
                    }`}
                  >
                    <Bot className="w-4 h-4" />
                    {isRunning && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                    )}
                  </button>
                  {isRunning && onStopProcess && (
                    <button
                      type="button"
                      onClick={(e) => onStopProcess(e, item.id)}
                      title="Stop Agent Process"
                      className="absolute -top-1 -right-1 hidden group-hover/mini:flex w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white items-center justify-center shadow-md z-30 transition-transform hover:scale-110"
                    >
                      <Square className="w-2 h-2 fill-white" />
                    </button>
                  )}
                </div>
              );
            }

            return (
              <div
                key={item.id}
                onClick={() => onSelectReport(item)}
                className={`group relative p-2.5 rounded-xl cursor-pointer border transition-all ${
                  isSelected
                    ? "bg-white border-[#1A1917] shadow-sm text-[#1A1917]"
                    : "bg-[#F8F6F1] border-[#E5E1D7] hover:bg-white hover:border-[#D5D0C3] text-[#3A372E]"
                }`}
              >
                <div className="flex items-start justify-between gap-1 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="p-1 rounded-md bg-amber-100 text-amber-800 shrink-0">
                      <Bot className="w-3 h-3" />
                    </span>
                    <span className="text-xs font-bold truncate leading-tight">
                      {item.companyName.replace(/^Initiation of coverage on\s*/i, "")}
                    </span>
                    {item.fileName && item.fileName !== "Autonomous Research" && (
                      <span title={`Enriched with ${item.fileName}`} className="text-[#8C877D] shrink-0">
                        <FileText className="w-3 h-3" />
                      </span>
                    )}
                  </div>

                  {isRunning ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 animate-pulse flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                        RUNNING
                      </span>
                      {onStopProcess && (
                        <button
                          type="button"
                          onClick={(e) => onStopProcess(e, item.id)}
                          title="Interrupt and stop this running process"
                          className="px-1.5 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 hover:text-rose-900 border border-rose-200 text-[9px] font-bold flex items-center gap-1 transition-all shadow-2xs hover:scale-105 active:scale-95 cursor-pointer"
                        >
                          <Square className="w-2 h-2 fill-rose-600 text-rose-600" />
                          <span>Stop</span>
                        </button>
                      )}
                    </div>
                  ) : canResumeOrReplay ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border shrink-0 ${
                          isFailed
                            ? "bg-red-100 text-red-800 border-red-200"
                            : isPaused
                            ? "bg-amber-100 text-amber-800 border-amber-200"
                            : "bg-zinc-200 text-zinc-700 border-zinc-300"
                        }`}
                      >
                        {isFailed ? "FAILED" : isPaused ? "PAUSED" : "STOPPED"}
                      </span>
                      {onResumeProcess && (
                        <button
                          type="button"
                          onClick={(e) => onResumeProcess(e, item.id)}
                          title="Resume from last checkpoint"
                          className="p-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-all cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 fill-emerald-600" />
                        </button>
                      )}
                      {onReplayProcess && (
                        <button
                          type="button"
                          onClick={(e) => onReplayProcess(e, item.id)}
                          title="Replay from start"
                          className="p-1 rounded-md bg-white hover:bg-[#EFECE6] text-[#59554A] hover:text-[#1A1917] border border-[#D5D0C3] transition-all cursor-pointer"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  ) : rating ? (
                    <span
                      title={stance.description}
                      className={`text-[9px] font-black px-1.5 py-0.2 rounded-md uppercase tracking-wider shrink-0 ${
                        stance.colorScheme === "emerald"
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                          : stance.colorScheme === "rose"
                          ? "bg-rose-100 text-rose-800 border border-rose-200"
                          : "bg-amber-100 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {stance.badgeText}
                    </span>
                  ) : item.status === "completed" || item.status === "published" || item.status === "approved" ? (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                      COMPLETED
                    </span>
                  ) : item.status === "pending_review" || item.status === "under_review" ? (
                    <span
                      title="Research complete — valuation not assessed or pending analyst review"
                      className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 shrink-0"
                    >
                      NEEDS REVIEW
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center justify-between text-[10px] text-[#7A7569] font-medium mt-1.5">
                  <div className="flex items-center gap-1.5">
                    {ticker && <span className="font-mono text-[9px] bg-[#ECE8DF] px-1 rounded">{ticker}</span>}
                    {targetPrice != null ? <span>{tpPrefix}: ₹{targetPrice}</span> : null}
                  </div>

                  <div className="flex items-center gap-2">
                    <span>
                      {new Date(item.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                    <button
                      onClick={(e) => handleDeleteClick(e, item)}
                      title="Delete Report"
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-rose-100 hover:text-rose-600 transition-all text-[#9C978B]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Actions */}
      {isOpen ? (
        <div className="p-2.5 border-t border-[#E2DFD6] shrink-0 bg-[#E8E5DF] space-y-1.5">
          {/* Plan & Subscription Badge */}
          <Link
            href="/billing"
            className="w-full flex items-center justify-between px-3 py-2 bg-white hover:bg-[#FAF8F5] border border-[#DDD9CE] hover:border-[#C5C0B4] rounded-xl text-xs font-semibold text-[#1A1917] transition-all shadow-2xs group cursor-pointer"
            title={`${user?.plan?.name ?? "Freemium"} plan — view usage & change plan`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                <Crown className={`w-3.5 h-3.5 ${user?.plan?.id && user.plan.id !== "free" ? "text-amber-600" : "text-[#7A7569]"}`} />
              </div>
              <div className="truncate text-left">
                <div className="text-[11px] font-black leading-tight text-[#1A1917] truncate">
                  {user?.plan?.name ?? "Freemium"} Plan
                </div>
                <div className="text-[9px] font-medium text-[#7A7569] leading-none mt-0.5">
                  Usage &amp; Billing
                </div>
              </div>
            </div>
            <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-[#F4F1EA] text-[#6E695E] border border-[#DDD9CE] uppercase shrink-0 group-hover:bg-[#1A1917] group-hover:text-white transition-all">
              {user?.plan?.id && user.plan.id !== "free" ? "ACTIVE" : "FREE"}
            </span>
          </Link>

          {/* Settings & API Keys */}
          <Link
            href="/settings"
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-[#6E695E] hover:text-[#1A1917] hover:bg-[#DFDBD2] rounded-xl transition-all"
            title="User Settings, Profile & LLM API Keys (BYOK)"
          >
            <div className="flex items-center gap-2">
              <Settings className="w-3.5 h-3.5 text-[#7A7569]" />
              <span>Settings &amp; API Keys</span>
            </div>
            <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-white border border-[#DDD9CE] text-[#59554A] uppercase">
              BYOK
            </span>
          </Link>
        </div>
      ) : (
        <div className="p-2 border-t border-[#E2DFD6] shrink-0 bg-[#E8E5DF] flex flex-col items-center gap-2">
          <Link
            href="/billing"
            title={`${user?.plan?.name ?? "Freemium"} Plan — View Billing`}
            className="p-2 text-[#7A7569] hover:text-amber-600 hover:bg-[#DFDBD2] rounded-xl transition-all flex justify-center"
          >
            <Crown className="w-4 h-4 text-amber-600" />
          </Link>
          <Link
            href="/settings"
            title="User Settings, Profile & LLM API Keys"
            className="p-2 text-[#7A7569] hover:text-[#1A1917] hover:bg-[#DFDBD2] rounded-xl transition-all flex justify-center"
          >
            <Settings className="w-4 h-4" />
          </Link>
        </div>
      )}

      <DeleteConfirmDialog
        isOpen={deleteTarget !== null}
        companyName={deleteTarget?.companyName ?? ""}
        isRunning={deleteTarget?.status === "running" || deleteTarget?.status === "pending"}
        onConfirm={handleConfirmDelete}
        onCancel={handleCancelDelete}
      />
    </aside>
  );
}
