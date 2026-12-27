"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { HeaderNav } from "./dashboard/HeaderNav";
import { CoverageSidebar } from "./dashboard/CoverageSidebar";
import { NewResearchModal, type LaunchResearchParams } from "./dashboard/NewResearchModal";
import { SignoffModal } from "./dashboard/SignoffModal";
import { AlertToast } from "./dashboard/events/AlertToast";

const WorkspaceView = dynamic(
  () => import("./dashboard/views/WorkspaceView").then((m) => m.WorkspaceView),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center h-full bg-[#FAF8F5]">
        <div className="animate-pulse text-xs font-semibold text-[#8C877D]">Loading Workspace...</div>
      </div>
    ),
  }
);

const AgentChatView = dynamic(
  () => import("./dashboard/views/AgentChatView").then((m) => m.AgentChatView),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center h-full bg-white">
        <div className="animate-pulse text-xs font-semibold text-[#8C877D]">Loading Agent Chat...</div>
      </div>
    ),
  }
);

const UnifiedReportView = dynamic(
  () => import("./dashboard/views/UnifiedReportView").then((m) => m.UnifiedReportView),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center h-full bg-white">
        <div className="animate-pulse text-xs font-semibold text-[#8C877D]">Loading Report...</div>
      </div>
    ),
  }
);

const StockScreener = dynamic(
  () => import("./dashboard/StockScreener").then((m) => m.StockScreener),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center h-full bg-white">
        <div className="animate-pulse text-xs font-semibold text-[#8C877D]">Loading Screener...</div>
      </div>
    ),
  }
);

const EventFeedLanes = dynamic(
  () => import("./dashboard/events/EventFeedLanes").then((m) => m.EventFeedLanes),
  {
    ssr: false,
  }
);
import {
  DashboardHistoryItem,
  UserSessionProfile,
  DashboardToast,
  HistoryFilterType,
} from "./dashboard/types";
import { EquityResearchData } from "@/types";
import { normalizeEquityResearchData } from "@/lib/utils/report-normalizer";
import {
  Sparkles,
  Building2,
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";

interface DashboardProps {
  initialReportId?: string;
  initialViewMode?: "report" | "agent" | "screener" | "events" | "workspace";
}

export default function Dashboard({ initialReportId, initialViewMode = "workspace" }: DashboardProps) {
  const router = useRouter();

  // Navigation & Primary View Mode (Report vs Agent vs Screener vs Events vs Workspace)
  const [activeViewMode, setActiveViewMode] = useState<"report" | "agent" | "screener" | "events" | "workspace">(initialViewMode);
  const userSelectedViewRef = useRef(false);
  const hasHydratedHistoryRef = useRef(false);
  const completedPlanIdsRef = useRef<Set<string>>(new Set());
  const [agentStudioTab, setAgentStudioTab] = useState<"split" | "chat" | "excel" | "word" | "pipeline">("chat");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isNewResearchOpen, setIsNewResearchOpen] = useState(false);
  const [isSignoffOpen, setIsSignoffOpen] = useState(false);
  const [pendingAgentPrompt, setPendingAgentPrompt] = useState<string | null>(null);

  // Data & Session States
  const [user, setUser] = useState<UserSessionProfile | null>(null);
  const [history, setHistory] = useState<DashboardHistoryItem[]>([]);
  const historyRef = useRef<DashboardHistoryItem[]>([]);
  useEffect(() => {
    historyRef.current = history;
  }, [history]);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterType>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Active Research Data
  const [activeReportId, setActiveReportId] = useState<string | null>(initialReportId || null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<string>("");
  const [activeTicker, setActiveTicker] = useState<string>("");
  const [reportData, setReportData] = useState<EquityResearchData | null>(null);
  const [reportPdfBase64, setReportPdfBase64] = useState<string | null>(null);
  const [activeReportStatus, setActiveReportStatus] = useState<string>("draft");
  const [reviewerName, setReviewerName] = useState<string>("");
  const [sebiRegNo, setSebiRegNo] = useState<string>("");
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(true);

  // Status & Notifications
  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState<DashboardToast[]>([]);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isDownloadingExcel, setIsDownloadingExcel] = useState(false);
  const [isDownloadingDocx, setIsDownloadingDocx] = useState(false);

  // URL Synchronization Helper (shallow SPA update without triggering Next.js route remount)
  const syncUrl = useCallback((reportId: string | null, mode: "report" | "agent" | "screener" | "events" | "workspace") => {
    if (typeof window === "undefined") return;

    if (mode === "screener" || mode === "events" || mode === "workspace") {
      return;
    }

    if (!reportId) {
      if (window.location.pathname !== "/") {
        try {
          const state = { ...(window.history.state || {}), __NA: true };
          window.history.replaceState(state, "", "/");
        } catch {
          window.history.replaceState(null, "", "/");
        }
        router.replace("/");
      }
      return;
    }

    // Never sync transient client-side optimistic IDs to the browser URL bar
    if (reportId.startsWith("plan_") || reportId.startsWith("job_")) return;

    const cleanId = reportId.replace(/^rep_/, "");
    const newPath = mode === "agent" ? `/agent/${cleanId}` : `/research/${cleanId}`;
    if (window.location.pathname !== newPath) {
      try {
        const state = { ...(window.history.state || {}), __NA: true };
        window.history.replaceState(state, "", newPath);
      } catch {
        window.history.replaceState(null, "", newPath);
      }
    }
  }, [router]);

  // Helper to completely clear active report state and redirect back to root dashboard
  const resetToEmptyState = useCallback(() => {
    setActiveReportId(null);
    setActiveSessionId(null);
    setCompanyName("");
    setActiveTicker("");
    setReportData(null);
    setReportPdfBase64(null);
    setActiveReportStatus("draft");
    setActiveViewMode("workspace");
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem("equigen_active_report_id");
      }
    } catch {}
    if (typeof window !== "undefined" && window.location.pathname !== "/") {
      try {
        const state = { ...(window.history.state || {}), __NA: true };
        window.history.replaceState(state, "", "/");
      } catch {
        window.history.replaceState(null, "", "/");
      }
      router.replace("/");
    }
  }, [router]);

  // Toast Helper
  const showToast = (message: string, type: "success" | "error" | "info" = "info") => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };



  // Fetch Current User
  useEffect(() => {
    const fetchUser = async () => {
      try {
        const res = await fetch("/api/auth/me");
        if (res.ok) {
          const data = await res.json();
          setUser(data.plan ? { ...data.user, plan: data.plan } : data.user);
          if (data.user?.name) setReviewerName(data.user.name);
          if (data.user?.sebiRegNo) setSebiRegNo(data.user.sebiRegNo);
        } else if (res.status === 401) {
          router.push("/signin");
        }
      } catch (err) {
        console.warn("User session check:", err);
      }
    };
    fetchUser();
  }, [router]);

  // Fetch History and Plans
  const fetchHistory = async (isInitial = false) => {
    try {
      const historyRes = await fetch("/api/history").catch(() => null);
      const items: DashboardHistoryItem[] = [];

      if (historyRes && historyRes.ok) {
        const data = await historyRes.json();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data.forEach((item: any) => {
          const isAuto =
            item.sourceType === "autonomous" ||
            item.fileName === "Autonomous Research" ||
            (item.fileName ? item.fileName.toLowerCase().includes("autonomous") : false) ||
            item.id?.startsWith("plan_") ||
            item.companyName?.toLowerCase().startsWith("initiation of coverage") ||
            item.modelUsedForFinancials?.toLowerCase().includes("orchestrator") ||
            item.reportData?.sourceType === "autonomous";
          items.push({
            id: item.id,
            companyName: item.companyName,
            fileName: item.fileName,
            createdAt: item.createdAt,
            reportData: normalizeEquityResearchData(item.reportData),
            reportPdfBase64: item.pdfBase64,
            status: item.status || "draft",
            reviewerName: item.reviewerName,
            sebiRegNo: item.sebiRegNo,
            approvedAt: item.approvedAt,
            modelUsedForFinancials: item.modelUsedForFinancials,
            sourceType: isAuto ? "autonomous" : "manual",
          });
        });
      }

      // Helper to check whether an item has actual parsed report data vs a bare skeleton
      const isRichItem = (it: DashboardHistoryItem) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rd = it.reportData as any;
        if (!rd) return false;
        return Boolean(
          (Array.isArray(rd.sections) && rd.sections.length > 0) ||
          (typeof rd.executiveSummary === "string" && rd.executiveSummary.trim().length > 0) ||
          rd.companyData?.pe != null ||
          rd.recommendation?.targetPrice != null ||
          it.status === "completed" ||
          it.status === "pending_review" ||
          it.status === "published"
        );
      };

      // Deduplicate items by normalized ID, prioritizing real reports over skeleton placeholders
      const uniqueMap = new Map<string, DashboardHistoryItem>();

      for (const item of items) {
        const cleanId = item.id.replace(/^rep_/, "");
        const existing = uniqueMap.get(cleanId);
        if (!existing) {
          uniqueMap.set(cleanId, item);
        } else {
          // If existing is a bare skeleton but new candidate is a rich report, replace it
          if (!isRichItem(existing) && isRichItem(item)) {
            uniqueMap.set(cleanId, item);
          }
        }
      }

      const uniqueItems = Array.from(uniqueMap.values());

      // If coverage universe is completely empty (all reports were deleted or DB reset)
      if (uniqueItems.length === 0) {
        const prev = historyRef.current;
        // If there are running/pending tasks in local state, DO NOT wipe history or reset to empty
        const runningFromPrev = prev.filter(
          (p) => p.status === "running" || p.status === "pending" || p.status === "throttled"
        );
        if (runningFromPrev.length > 0) {
          setHistory(runningFromPrev);
          return;
        }
        // If active report is currently executing or launching, preserve state
        if (
          activeReportStatus === "running" ||
          activeReportStatus === "pending" ||
          activeReportStatus === "approved" ||
          activeReportStatus === "throttled" ||
          activeReportId?.startsWith("plan_") ||
          activeReportId?.startsWith("job_") ||
          loading
        ) {
          return;
        }
        // Only truly reset if user deleted everything and no active run is in flight
        setHistory([]);
        resetToEmptyState();
        return;
      }

      // When merging background updates into history, preserve any active/running jobs without creating ghost duplicates
      // and ALWAYS pin running/pending items to the top of the history list
      setHistory((prev) => {
        const runningFromPrev = prev.filter((p) => {
          const isRunning = p.status === "running" || p.status === "pending" || p.status === "throttled";
          if (!isRunning) return false;
          const cleanPId = p.id.replace(/^rep_/, "");
          const alreadyInUnique = uniqueItems.some((u) => {
            const cleanUId = u.id.replace(/^rep_/, "");
            return u.id === p.id || cleanUId === cleanPId || (p.id.startsWith("plan_") && u.sourceType === "autonomous" && u.companyName === p.companyName);
          });
          return !alreadyInUnique;
        });

        const merged = [...runningFromPrev, ...uniqueItems];
        const running = merged.filter((i) => i.status === "running" || i.status === "pending" || i.status === "throttled");
        const nonRunning = merged.filter((i) => !(i.status === "running" || i.status === "pending" || i.status === "throttled"));
        return [...running, ...nonRunning];
      });

      // If activeReportId is set and this is a background sync/refetch (or auth re-run after first hydration)
      if (activeReportId && (!isInitial || hasHydratedHistoryRef.current)) {
        const cleanActiveId = activeReportId.replace(/^rep_/, "");
        const existing = uniqueItems.find(
          (i) => i.id === activeReportId || i.id.replace(/^rep_/, "") === cleanActiveId || i.id === `rep_${cleanActiveId}`
        );
        if (existing) {
          const cleanExistingId = existing.id.replace(/^rep_/, "");
          if (cleanExistingId !== cleanActiveId) {
            setActiveReportId(cleanExistingId);
          }
          // Do not let "approved" or pending DB status downgrade active running state
          const isActivelyRunning = activeReportStatus === "running" || activeReportStatus === "pending";
          const existingIsRunning = existing.status === "running" || existing.status === "pending" || existing.status === "approved" || existing.status === "throttled";
          const alreadyMarkedComplete = completedPlanIdsRef.current.has(cleanExistingId);
          if (alreadyMarkedComplete && existingIsRunning) {
            setActiveReportStatus("completed");
          } else if (isActivelyRunning && existingIsRunning) {
            setActiveReportStatus("running");
          } else {
            setActiveReportStatus(existing.status || "published");
          }

          if (existing.reportData && (isRichItem(existing) || !reportData || !isRichItem({ reportData } as DashboardHistoryItem))) {
            setReportData(existing.reportData);
          } else if (!existing.reportData && existingIsRunning) {
            setReportData(null);
          }
          if (existing.companyName) {
            setCompanyName(existing.companyName);
            const resolved = resolveConsistentTickerAndCompany(existing.reportData?.company?.ticker, existing.companyName);
            setActiveTicker(resolved.ticker);
          }
          if (existing.reportPdfBase64) {
            setReportPdfBase64(existing.reportPdfBase64);
          }
          return;
        }

        // If active report is currently executing, pending, or in loading state, NEVER fall back to another company
        const isCurrentlyBusy =
          activeReportStatus === "running" ||
          activeReportStatus === "pending" ||
          activeReportStatus === "approved" ||
          activeReportStatus === "throttled" ||
          activeReportId.startsWith("plan_") ||
          activeReportId.startsWith("job_") ||
          loading;

        if (isCurrentlyBusy) {
          // If activeReportId was an extraction job and a generated report for it is now present
          if (activeReportId.startsWith("job_")) {
            const generatedReport = uniqueItems.find(
              (i) =>
                !i.id.startsWith("job_") &&
                !i.id.startsWith("plan_") &&
                (i.reportData as unknown as Record<string, unknown> | null)?.jobId === activeReportId
            );
            if (generatedReport) {
              setActiveReportId(generatedReport.id);
              setActiveReportStatus(generatedReport.status || "draft");
              if (generatedReport.reportData) setReportData(generatedReport.reportData);
              if (generatedReport.companyName) setCompanyName(generatedReport.companyName);
              if (generatedReport.reportPdfBase64) setReportPdfBase64(generatedReport.reportPdfBase64);
              return;
            }
          }

          // If activeReportId was a temporary client plan ID and server has the real plan/report
          if (activeReportId.startsWith("plan_")) {
            const matchedPlanOrReport = uniqueItems.find(
              (i) =>
                !i.id.startsWith("plan_") &&
                (i.companyName?.trim().toLowerCase() === companyName.trim().toLowerCase() ||
                  (activeTicker && i.reportData?.company?.ticker?.trim().toUpperCase() === activeTicker.trim().toUpperCase()))
            );
            if (matchedPlanOrReport) {
              const cleanMatchedId = matchedPlanOrReport.id.replace(/^rep_/, "");
              setActiveReportId(cleanMatchedId);
              setActiveReportStatus(matchedPlanOrReport.status || "running");
              if (matchedPlanOrReport.reportData) setReportData(matchedPlanOrReport.reportData);
              if (matchedPlanOrReport.companyName) setCompanyName(matchedPlanOrReport.companyName);
              if (matchedPlanOrReport.reportPdfBase64) setReportPdfBase64(matchedPlanOrReport.reportPdfBase64);
              return;
            }
          }
          // Keep active view on the currently executing swarm run
          return;
        }

        // Active report was explicitly deleted or no longer exists: fallback to first report or reset to empty
        if (uniqueItems.length > 0) {
          handleSelectReport(uniqueItems[0]);
        } else {
          resetToEmptyState();
        }
        return;
      }

      if (isInitial || !activeReportId) {
        // Auto-restore active report across page refresh (prioritize route prop > running > saved)
        let savedId: string | null = null;
        try {
          if (typeof window !== "undefined") {
            savedId = localStorage.getItem("equigen_active_report_id");
          }
        } catch { }

        const cleanInitialId = initialReportId ? initialReportId.replace(/^rep_/, "") : null;
        const initialItem = cleanInitialId
          ? uniqueItems.find((i) => i.id === initialReportId || i.id.replace(/^rep_/, "") === cleanInitialId || i.id === `rep_${cleanInitialId}`)
          : null;

        const runningItem = uniqueItems.find((i) => i.status === "running" || i.status === "pending");
        const savedItem = savedId ? uniqueItems.find((i) => i.id === savedId || i.id.replace(/^rep_/, "") === savedId.replace(/^rep_/, "")) : null;
        const targetItem = initialItem || runningItem || savedItem || (uniqueItems.length > 0 ? uniqueItems[0] : null);

        if (targetItem) {
          const targetMode = initialReportId
            ? initialViewMode
            : (targetItem.status === "running" || targetItem.status === "pending" ? "agent" : "workspace");
          const cleanTargetId = targetItem.id.replace(/^rep_/, "");
          setActiveReportId(cleanTargetId);
          setActiveSessionId(cleanTargetId);
          setCompanyName(targetItem.companyName);
          const resolved = resolveConsistentTickerAndCompany(targetItem.reportData?.company?.ticker, targetItem.companyName);
          setActiveTicker(resolved.ticker);
          setReportData(targetItem.reportData);
          setReportPdfBase64(targetItem.reportPdfBase64);
          setActiveReportStatus(targetItem.status || "draft");
          setReviewerName(targetItem.reviewerName || user?.name || "");
          setSebiRegNo(targetItem.sebiRegNo || user?.sebiRegNo || "");
          setApprovedAt(targetItem.approvedAt || null);
          hasHydratedHistoryRef.current = true;
          if (!userSelectedViewRef.current) {
            setActiveViewMode(targetMode);
            syncUrl(cleanTargetId, targetMode);
          }
        } else {
          const isCurrentlyBusy =
            activeReportStatus === "running" ||
            activeReportStatus === "pending" ||
            activeReportStatus === "approved" ||
            activeReportStatus === "throttled" ||
            (activeReportId && (activeReportId.startsWith("plan_") || activeReportId.startsWith("job_"))) ||
            loading;
          if (!isCurrentlyBusy) {
            resetToEmptyState();
          }
        }
      }
    } catch (err) {
      console.warn("Failed to load history:", err);
    } finally {
      if (isInitial) {
        setIsLoadingHistory(false);
      }
    }
  };

  useEffect(() => {
    fetchHistory(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Polling interval to auto-update status when any item is running or pending,
  // plus lightweight 15s sync in report/workspace views so MCP report edits appear live.
  useEffect(() => {
    const hasRunning = history.some((item) => item.status === "running" || item.status === "pending");
    if (!hasRunning && activeViewMode !== "report" && activeViewMode !== "workspace") return;

    const intervalMs = hasRunning ? 4000 : 15000;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fetchHistory(false);
    }, intervalMs);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, activeViewMode]);

  // Select Report
  const handleSelectReport = (item: DashboardHistoryItem) => {
    // Open Agent view for active/interrupted runs or when already in Agent mode; otherwise retain Report vs Workspace
    const isAgentLifecycleItem =
      item.status === "running" ||
      item.status === "pending" ||
      item.status === "paused" ||
      item.status === "cancelled" ||
      item.status === "failed";
    const targetMode =
      isAgentLifecycleItem || activeViewMode === "agent"
        ? "agent"
        : activeViewMode === "report"
        ? "report"
        : "workspace";
    const cleanId = item.id.replace(/^rep_/, "");
    setActiveReportId(cleanId);
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("equigen_active_report_id", cleanId);
      }
    } catch { }
    setActiveSessionId(cleanId);
    setCompanyName(item.companyName);
    const resolved = resolveConsistentTickerAndCompany(item.reportData?.company?.ticker, item.companyName);
    setActiveTicker(resolved.ticker);
    setReportData(item.reportData);
    setReportPdfBase64(item.reportPdfBase64);
    setActiveReportStatus(item.status || "draft");
    setReviewerName(item.reviewerName || user?.name || "");
    setSebiRegNo(item.sebiRegNo || user?.sebiRegNo || "");
    setApprovedAt(item.approvedAt || null);
    setActiveViewMode(targetMode);
    syncUrl(cleanId, targetMode);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("equigen:open-workspace-company", {
          detail: { ticker: resolved.ticker, name: item.companyName },
        })
      );
    }
  };

  // Delete Report
  const handleDeleteReport = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const cleanId = id.replace(/^rep_/, "");
    const repId = `rep_${cleanId}`;

    const currentHistory = historyRef.current;
    const deletedItem = currentHistory.find(
      (h) => h.id === id || h.id === cleanId || h.id === repId
    );
    const remainingAfterDelete = currentHistory.filter(
      (h) => h.id !== id && h.id !== cleanId && h.id !== repId
    );
    const isCurrentActive =
      activeReportId === id || activeReportId === cleanId || activeReportId === repId;

    setHistory(remainingAfterDelete);

    // Notify WorkspaceView to close any open tab for the deleted company
    if (typeof window !== "undefined" && deletedItem) {
      const deletedResolved = resolveConsistentTickerAndCompany(
        deletedItem.reportData?.company?.ticker,
        deletedItem.companyName
      );
      window.dispatchEvent(
        new CustomEvent("equigen:close-workspace-company", {
          detail: { ticker: deletedResolved.ticker, name: deletedItem.companyName },
        })
      );
    }

    try {
      const res = await fetch(`/api/history?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        throw new Error(`Delete failed (HTTP ${res.status})`);
      }

      if (remainingAfterDelete.length === 0) {
        // All reports deleted from the universe: cleanly reset state and redirect to root
        resetToEmptyState();
      } else if (isCurrentActive) {
        // Current report/agent was deleted: redirect to the next most recent company
        handleSelectReport(remainingAfterDelete[0]);
      }

      showToast("Deleted from coverage universe", "info");
      fetchHistory(false);
    } catch {
      showToast("Failed to delete report", "error");
      fetchHistory(false);
    }
  };

  // Stop / Interrupt Running Agent or Extraction Job
  const handleStopProcess = async (e?: React.MouseEvent, idToStop?: string) => {
    if (e) e.stopPropagation();
    const targetId = idToStop || activeReportId;
    if (!targetId) return;

    const cleanId = targetId.replace(/^rep_/, "");

    // Optimistically mark as cancelled in local history state immediately
    setHistory((prev) =>
      prev.map((h) =>
        h.id === targetId || h.id === cleanId || h.id === `rep_${cleanId}`
          ? { ...h, status: "cancelled" }
          : h
      )
    );

    if (activeReportId === targetId || activeReportId === cleanId) {
      setActiveReportStatus("cancelled");
    }

    try {
      showToast("Interrupting & stopping running agent...", "info");
      const res = await fetch("/api/agent/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: targetId }),
      });

      if (res.ok) {
        showToast("Agent process stopped successfully", "success");
      } else {
        // Fallback: steer cancel
        await fetch("/api/agent/steer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId: cleanId, eventType: "cancel" }),
        });
        showToast("Agent process stopped", "info");
      }
      fetchHistory(false);
    } catch (err) {
      console.error("Failed to stop process:", err);
      showToast("Failed to stop agent process", "error");
    }
  };

  // Resume (from last checkpoint) or Replay (from start) a stopped, paused, or crashed agent run
  const handleResumeOrReplay = async (
    e?: React.MouseEvent,
    idToRun?: string,
    mode: "resume" | "restart" = "resume"
  ) => {
    if (e) e.stopPropagation();
    const targetId = idToRun || activeReportId;
    if (!targetId) return;

    const cleanId = targetId.replace(/^rep_/, "");
    completedPlanIdsRef.current.delete(cleanId);

    const matchedItem = history.find(
      (h) => h.id === targetId || h.id.replace(/^rep_/, "") === cleanId
    );

    try {
      showToast(
        mode === "resume"
          ? "Resuming agent from last checkpoint..."
          : "Replaying agent run from start...",
        "info"
      );
      const res = await fetch("/api/agent/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: cleanId, mode }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `Failed to ${mode} agent (HTTP ${res.status})`);
      }

      // Only transition UI to "running" AFTER /api/agent/execute has updated the DB status
      // and cleared prior cancel/error state, so TrajectoryFeed doesn't read stale "cancelled" from /api/agent/stream.
      setHistory((prev) =>
        prev.map((h) =>
          h.id === targetId || h.id.replace(/^rep_/, "") === cleanId
            ? { ...h, status: "running" }
            : h
        )
      );

      if (matchedItem) {
        setActiveReportId(cleanId);
        setActiveSessionId(cleanId);
        setCompanyName(matchedItem.companyName);
        const resolved = resolveConsistentTickerAndCompany(
          matchedItem.reportData?.company?.ticker,
          matchedItem.companyName
        );
        setActiveTicker(resolved.ticker);
      }
      setActiveReportStatus("running");
      setActiveViewMode("agent");
      syncUrl(cleanId, "agent");

      showToast(
        mode === "resume" ? "Agent resumed from checkpoint" : "Agent replaying from start",
        "success"
      );
      fetchHistory(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to ${mode} agent`;
      console.error(`[Dashboard] handleResumeOrReplay(${mode}) error:`, err);
      setHistory((prev) =>
        prev.map((h) =>
          h.id === targetId || h.id.replace(/^rep_/, "") === cleanId
            ? { ...h, status: "failed" }
            : h
        )
      );
      setActiveReportStatus("failed");
      showToast(msg, "error");
    }
  };

  // Launch Unified Research Swarm (Autonomous AI Swarm + Optional PDF Filing Enrichment)
  const handleLaunchResearch = async ({
    companyName: compName,
    ticker: tickerInput,
    preferredExchange,
    depth = "standard",
    sourcePolicy = "filings_only",
    promptGoal: goalText,
    file,
    baseModelFile,
    starterTemplate,
  }: LaunchResearchParams) => {
    setIsNewResearchOpen(false);
    setLoading(true);

    const cleanInputTicker = (tickerInput || "").trim().toUpperCase();
    const derivedTicker = cleanInputTicker || compName.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 10) || "TICKER";
    const tempPlanId = `plan_${Math.random().toString(36).substring(2, 9)}_${Date.now()}`;
    const newSessionId = `session_${Date.now()}`;
    const reportFileName = file ? file.name : "Autonomous Research";

    // If user provided a base Excel model or selected a starter template, save to localStorage
    if (starterTemplate) {
      try {
        localStorage.setItem(`equigen_starter_template_${derivedTicker}`, starterTemplate);
      } catch (e) {
        console.warn("Could not save starter template preference", e);
      }
    }

    if (baseModelFile) {
      try {
        localStorage.setItem(`equigen_starter_template_${derivedTicker}`, "custom_upload");
        import("./dashboard/workspace/excelParser").then(async ({ parseExcelFileToSheets, parseExcelFileToWorkbookModel }) => {
          const parsed = await parseExcelFileToSheets(baseModelFile);
          if (parsed && Object.keys(parsed).length > 0) {
            localStorage.setItem(`equigen_workbook_${derivedTicker}`, JSON.stringify(parsed));
          }
          const gridModel = await parseExcelFileToWorkbookModel(baseModelFile);
          if (gridModel && Object.keys(gridModel).length > 0) {
            localStorage.setItem(`equigen_excel_grid_${derivedTicker}`, JSON.stringify(gridModel));
          }
        }).catch((err) => console.warn("Failed to parse base model in background", err));
      } catch (e) {
        console.warn("Could not store custom base model", e);
      }
    }

    // Check if any LLM provider key is configured before dispatching an autonomous agent run.
    // Without an LLM key, add the company directly to the Workspace financial model (no stuck 17% agent).
    let hasConfiguredLlmKey = true;
    try {
      const keysRes = await fetch("/api/settings/keys?all=1");
      if (keysRes.ok) {
        const keysData = await keysRes.json();
        const configured = keysData.configured || {};
        hasConfiguredLlmKey =
          Boolean(keysData.hasAnyLlm) ||
          ["groq", "openrouter", "openai", "anthropic", "gemini", "ollama"].some(
            (p) => Boolean(configured[p])
          );
      }
    } catch {
      // Ignore check failure and proceed normally
    }

    if (!hasConfiguredLlmKey) {
      const workspaceItemId = `ws_${derivedTicker.toLowerCase()}_${Date.now()}`;
      const workspaceItem: DashboardHistoryItem = {
        id: workspaceItemId,
        companyName: compName,
        fileName: reportFileName,
        createdAt: new Date().toISOString(),
        reportData: {
          company: { name: compName, ticker: derivedTicker, exchange: preferredExchange || "NSE" },
          sourceType: "manual",
          fileName: reportFileName,
          status: "draft",
        } as unknown as EquityResearchData,
        reportPdfBase64: null,
        status: "draft",
        sourceType: "manual",
      };

      setHistory((prev) => [workspaceItem, ...prev.filter((h) => h.id !== workspaceItemId)]);
      setActiveReportId(workspaceItemId);
      setActiveSessionId(`ws_${derivedTicker.toLowerCase()}`);
      setCompanyName(compName);
      setActiveTicker(derivedTicker);
      setReportData(null);
      setReportPdfBase64(null);
      setActiveReportStatus("draft");
      setActiveViewMode("workspace");
      syncUrl(workspaceItemId, "workspace");

      fetch(`/api/workspace/${encodeURIComponent(derivedTicker)}`).catch(() => {});
      showToast(
        `Added ${compName} to Workspace (no LLM key configured — opened financial model without running agent)`,
        "info"
      );
      return;
    }

    const prevActiveReportId = activeReportId;
    const prevActiveSessionId = activeSessionId;
    const prevCompanyName = companyName;
    const prevReportData = reportData;
    const prevReportPdfBase64 = reportPdfBase64;
    const prevActiveReportStatus = activeReportStatus;
    const prevActiveViewMode = activeViewMode;

    // 1. Immediately create optimistic item in sidebar (using file.name if attached)
    const optimisticPlanItem: DashboardHistoryItem = {
      id: tempPlanId,
      companyName: compName,
      fileName: reportFileName,
      createdAt: new Date().toISOString(),
      reportData: {
        company: { name: compName, ticker: derivedTicker, exchange: preferredExchange || "NSE" },
        sourceType: "autonomous",
        planId: tempPlanId,
        fileName: reportFileName,
        status: "running",
        sourcePolicy,
      } as unknown as EquityResearchData,
      reportPdfBase64: null,
      status: "running",
      sourceType: "autonomous",
    };

    // 2. Immediately switch active report & sidebar selection to this new run
    setHistory((prev) => [optimisticPlanItem, ...prev.filter((h) => h.id !== tempPlanId)]);
    setActiveReportId(tempPlanId);
    setActiveSessionId(newSessionId);
    setCompanyName(compName);
    setActiveTicker(derivedTicker);
    setReportData(null);
    setReportPdfBase64(null);
    setActiveReportStatus("running");
    setActiveViewMode("agent");

    if (baseModelFile) {
      showToast(`Initializing workspace with proprietary base model: ${baseModelFile.name}`, "info");
    } else if (file) {
      showToast(`Uploading ${file.name} & deploying multi-agent research swarm for ${compName}...`, "info");
    } else {
      showToast(`Deploying multi-agent research swarm for ${compName}...`, "info");
    }

    try {
      let uploadedDocPayload: { fileName: string; textSummary?: string; documentId?: string } | undefined = undefined;

      // If a filing PDF is provided, process it and pass text excerpt / documentId to swarm
      if (file) {
        let rawText = "";
        let documentId: string | null = null;
        const isLargeFile = file.size > 4 * 1024 * 1024;

        if (!isLargeFile) {
          try {
            const formData = new FormData();
            formData.append("file", file);
            const uploadRes = await fetch("/api/upload", {
              method: "POST",
              body: formData,
            });
            if (uploadRes.ok) {
              const uploadData = await uploadRes.json();
              rawText = uploadData.text || "";
              documentId = uploadData.targeting?.documentId ?? null;
            } else if (uploadRes.status === 402) {
              const quotaErr = await uploadRes.json().catch(() => ({}));
              throw new Error(quotaErr.message || "Monthly research limit reached. Deleting reports does not refund quota. Please upgrade in Settings & Billing.");
            }
          } catch (uploadErr) {
            if (uploadErr instanceof Error && uploadErr.message.includes("Monthly research limit")) {
              throw uploadErr;
            }
            // Fall through to client-side extraction
          }
        }

        if (!rawText) {
          try {
            const { extractText } = await import("unpdf");
            const arrayBuffer = await file.arrayBuffer();
            const extracted = await extractText(new Uint8Array(arrayBuffer), { mergePages: true });
            rawText = (extracted.text as string) || "";
          } catch (unpdfErr) {
            console.warn("[Dashboard] Client-side PDF extraction error:", unpdfErr);
          }
        }

        if (rawText) {
          uploadedDocPayload = {
            fileName: file.name,
            textSummary: rawText.slice(0, 15000), // Rich context chunk for LLM planning & synthesis
            documentId: documentId || undefined,
          };
        }
      }

      const fullGoal = goalText || `Initiation of coverage on ${compName}${cleanInputTicker ? ` (${cleanInputTicker})` : ""} — 5-year DCF, peer multiples, and SEBI compliance audit`;
      const res = await fetch("/api/agent/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalText: fullGoal,
          companyName: compName,
          ticker: cleanInputTicker || undefined,
          preferredExchange,
          depth,
          sourcePolicy,
          sessionId: newSessionId,
          uploadedDocument: uploadedDocPayload,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const plan = data.plan;
        if (plan && plan.id) {
          // Replace tempPlanId with real plan.id across history and active state
          setHistory((prev) => {
            const hasTemp = prev.some((item) => item.id === tempPlanId);
            if (hasTemp) {
              return prev.map((item) =>
                item.id === tempPlanId
                  ? {
                    ...item,
                    id: plan.id,
                    fileName: reportFileName,
                    reportData: {
                      ...(item.reportData as unknown as Record<string, unknown>),
                      planId: plan.id,
                      fileName: reportFileName,
                    } as unknown as EquityResearchData,
                  }
                  : item
              );
            }
            return [
              {
                id: plan.id,
                companyName: compName,
                fileName: reportFileName,
                createdAt: new Date().toISOString(),
                reportData: {
                  company: { name: compName, ticker: derivedTicker, exchange: preferredExchange || "NSE" },
                  sourceType: "autonomous",
                  planId: plan.id,
                  fileName: reportFileName,
                  status: "running",
                  sourcePolicy,
                } as unknown as EquityResearchData,
                reportPdfBase64: null,
                status: "running",
                sourceType: "autonomous",
              },
              ...prev.filter((item) => item.id !== plan.id),
            ];
          });
          setActiveReportId(plan.id);
          setActiveSessionId(plan.sessionId || `session_${plan.id}`);
          setActiveReportStatus("running");
          setActiveViewMode("agent");
          syncUrl(plan.id, "agent");

          // Auto approve research plan
          await fetch(`/api/agent/plan/${plan.id}/approve`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ actorId: "analyst" }),
          }).catch(() => { });

          // Trigger Master Orchestrator background execution
          const execRes = await fetch("/api/agent/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ planId: plan.id }),
          }).catch((err) => {
            console.warn("[Dashboard] Failed to trigger execution:", err);
            return null;
          });

          if (execRes && !execRes.ok) {
            const execErr = await execRes.json().catch(() => ({}));
            setHistory((prev) =>
              prev.map((item) => (item.id === plan.id ? { ...item, status: "failed" } : item))
            );
            setActiveReportStatus("failed");
            showToast(execErr.message || `Agent failed to start (HTTP ${execRes.status})`, "error");
          } else {
            showToast(`Autonomous swarm running for ${compName}`, "success");
          }
          fetchHistory(false);
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 402 || errData.code === "quota_exceeded") {
          throw new Error(errData.message || "Monthly research report limit reached (3/3 on Freemium plan). Deleting saved reports does not refund quota. Please upgrade in Settings & Billing.");
        }
        throw new Error(errData.message || "Failed to dispatch plan");
      }
    } catch (err) {
      console.error("[Dashboard] handleLaunchResearch error:", err);
      // Clean up the optimistic temporary plan item from history and rollback view state
      setHistory((prev) => prev.filter((h) => h.id !== tempPlanId));
      setActiveReportId(prevActiveReportId);
      setActiveSessionId(prevActiveSessionId);
      setCompanyName(prevCompanyName);
      setReportData(prevReportData);
      setReportPdfBase64(prevReportPdfBase64);
      setActiveReportStatus(prevActiveReportStatus);
      setActiveViewMode(prevActiveViewMode);

      let msg = err instanceof Error ? err.message : "Error dispatching swarm";
      if (msg.includes("NetworkError") || msg.includes("Failed to fetch")) {
        msg = "Network timeout while deploying research swarm. Please retry.";
      }
      showToast(msg, "error");
    } finally {
      setLoading(false);
    }
  };

  // Launch / Switch research from the embedded Stock Screener
  const handleLaunchResearchFromScreener = ({ name, ticker: selectedTicker }: { name: string; ticker: string }) => {
    const cleanTicker = (selectedTicker || "").trim().toUpperCase();
    const existing = history.find((h) => {
      const hTicker = (h.reportData?.company?.ticker || "").trim().toUpperCase();
      const hName = (h.companyName || "").trim().toLowerCase();
      return (cleanTicker && hTicker === cleanTicker) || hName === name.trim().toLowerCase();
    });

    if (existing) {
      handleSelectReport(existing);
      showToast(`Switched active workspace to ${existing.companyName}`, "info");
      return;
    }

    void handleLaunchResearch({
      companyName: name,
      ticker: selectedTicker,
      depth: "standard",
      sourcePolicy: "filings_only",
    });
  };

  // Live Report Update Handler (called by Copilot to update/fix/modify the report)
  const handleUpdateReportData = (updated: EquityResearchData) => {
    setReportData(updated);
    if (activeReportId) {
      const cleanActiveId = activeReportId.replace(/^rep_/, "");
      const matchedItem = historyRef.current.find(
        (item) =>
          item.id === activeReportId ||
          item.id === `rep_${cleanActiveId}` ||
          item.id.replace(/^rep_/, "") === cleanActiveId
      );
      const targetId = matchedItem?.id || `rep_${cleanActiveId}`;

      setHistory((prev) =>
        prev.map((item) => {
          const cleanItemId = item.id.replace(/^rep_/, "");
          return item.id === activeReportId || cleanItemId === cleanActiveId
            ? { ...item, reportData: updated }
            : item;
        })
      );

      // Persist the updated reportData to PostgreSQL so edits survive page refresh
      fetch("/api/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: targetId,
          companyName: matchedItem?.companyName || companyName || "Research Report",
          fileName: matchedItem?.fileName || "Autonomous Research",
          reportData: updated,
        }),
      }).catch((err) => console.warn("[Dashboard] Failed to persist reportData update:", err));
    }
    showToast(`Report for ${companyName} modified & updated live by AI Copilot!`, "success");
  };

  // Signoff Success Handler
  const handleSignoffSuccess = (rName: string, sReg: string) => {
    setActiveReportStatus("approved");
    setReviewerName(rName);
    setSebiRegNo(sReg);
    setApprovedAt(new Date().toISOString());
    showToast(`Report for ${companyName} certified and approved under SEBI RA Reg. 2014!`, "success");
    fetchHistory();
  };

  // PDF Download Trigger
  const handleDownloadPdf = async () => {
    if (!activeReportId) return;
    setIsDownloadingPdf(true);
    showToast("Compiling institutional PDF report...", "info");

    try {
      let blob: Blob | null = null;
      let filename = `${companyName.replace(/[^a-zA-Z0-9]/g, "_")}_Research_Report.pdf`;

      if (reportPdfBase64) {
        const bytes = Uint8Array.from(atob(reportPdfBase64), (c) => c.charCodeAt(0));
        blob = new Blob([bytes], { type: "application/pdf" });
      } else {
        const cleanId = activeReportId.replace(/^rep_/, "");
        const queryParams = new URLSearchParams({
          id: cleanId,
          ticker: reportData?.company?.ticker || "TICKER",
          companyName: companyName,
        });

        let res = await fetch(`/api/download?${queryParams.toString()}`);

        // If authenticity gate blocked download, check if user can override or if report is approved/published
        if (res.status === 409) {
          const errData = await res.json().catch(() => ({}));
          const canOverride =
            errData.canOverride ||
            user?.role === "reviewer" ||
            user?.role === "admin" ||
            user?.role === "research_analyst" ||
            activeReportStatus === "approved" ||
            activeReportStatus === "published";

          if (canOverride) {
            queryParams.set("overrideQuality", "true");
            queryParams.set(
              "overrideReason",
              `Institutional analyst inspection and export authorization for ${companyName}`
            );
            res = await fetch(`/api/download?${queryParams.toString()}`);
          } else {
            throw new Error(errData.message || "Authenticity gate blocked export. Reviewer override required.");
          }
        }

        // If not found in DB or download failed, fall back to compiling current client reportData
        if (!res.ok && reportData) {
          try {
            const compileRes = await fetch("/api/report", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(reportData),
            });
            if (compileRes.ok) {
              const compileData = await compileRes.json();
              if (compileData.pdfBase64) {
                const bytes = Uint8Array.from(atob(compileData.pdfBase64), (c) => c.charCodeAt(0));
                blob = new Blob([bytes], { type: "application/pdf" });
                setReportPdfBase64(compileData.pdfBase64);
              }
            }
          } catch {
            // best-effort fallback
          }
        }

        if (!blob) {
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.message || `PDF download failed (HTTP ${res.status}).`);
          }
          blob = await res.blob();
          const disposition = res.headers.get("content-disposition") || "";
          const match = disposition.match(/filename="?([^";]+)"?/i);
          if (match && match[1]) filename = match[1];
        }
      }

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      showToast("PDF report downloaded successfully!", "success");
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "PDF download failed. Please try again.";
      showToast(errMsg, "error");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // Excel Download Trigger
  const handleDownloadExcel = async () => {
    if (!activeReportId) return;
    setIsDownloadingExcel(true);
    showToast("Exporting 3-statement financial model to Excel...", "info");

    try {
      const cleanId = activeReportId.replace(/^rep_/, "");
      const queryParams = new URLSearchParams({ reportId: cleanId });

      let res = await fetch(`/api/excel/export?${queryParams.toString()}`);

      // If authenticity gate blocked export, check if user can override or if report is approved/published
      if (res.status === 409) {
        const errData = await res.json().catch(() => ({}));
        const canOverride =
          errData.canOverride ||
          user?.role === "reviewer" ||
          user?.role === "admin" ||
          user?.role === "research_analyst" ||
          activeReportStatus === "approved" ||
          activeReportStatus === "published";

        if (canOverride) {
          queryParams.set("overrideQuality", "true");
          queryParams.set(
            "overrideReason",
            `Institutional analyst inspection and export authorization for ${companyName}`
          );
          res = await fetch(`/api/excel/export?${queryParams.toString()}`);
        } else {
          throw new Error(errData.message || "Authenticity gate blocked export. Reviewer override required.");
        }
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || "Excel export failed.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${companyName.replace(/[^a-zA-Z0-9]/g, "_")}_3Statement_Model.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      showToast("Excel workbook exported successfully!", "success");
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Excel export failed.";
      showToast(errMsg, "error");
    } finally {
      setIsDownloadingExcel(false);
    }
  };

  // Word Document (.docx) Download Trigger
  const handleDownloadDocx = async () => {
    if (!activeReportId) return;
    setIsDownloadingDocx(true);
    showToast("Exporting research note to Word (.docx)...", "info");

    try {
      const cleanId = activeReportId.replace(/^rep_/, "");
      const queryParams = new URLSearchParams({ reportId: cleanId });

      let res = await fetch(`/api/docx/export?${queryParams.toString()}`);

      // If authenticity gate blocked export, check if user can override or if report is approved/published
      if (res.status === 409) {
        const errData = await res.json().catch(() => ({}));
        const canOverride =
          errData.canOverride ||
          user?.role === "reviewer" ||
          user?.role === "admin" ||
          user?.role === "research_analyst" ||
          activeReportStatus === "approved" ||
          activeReportStatus === "published";

        if (canOverride) {
          queryParams.set("overrideQuality", "true");
          queryParams.set(
            "overrideReason",
            `Institutional analyst inspection and export authorization for ${companyName}`
          );
          res = await fetch(`/api/docx/export?${queryParams.toString()}`);
        } else {
          throw new Error(errData.message || "Authenticity gate blocked export. Reviewer override required.");
        }
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || "Word export failed.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${companyName.replace(/[^a-zA-Z0-9]/g, "_")}_Research_Note.docx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      showToast("Word document (.docx) exported successfully!", "success");
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Word export failed.";
      showToast(errMsg, "error");
    } finally {
      setIsDownloadingDocx(false);
    }
  };

  // Sign out
  const handleSignOut = async () => {
    try {
      await fetch("/api/auth/signout", { method: "POST" });
      router.push("/signin");
      router.refresh();
    } catch {
      router.push("/signin");
    }
  };

  const ticker = activeTicker || reportData?.company?.ticker || undefined;

  const resolveConsistentTickerAndCompany = (rawTicker?: string, rawCompanyName?: string) => {
    const cleanTicker = (rawTicker || "").trim().toUpperCase();
    const cleanCompany = (rawCompanyName || "").trim();

    const TICKER_MAP: Record<string, { ticker: string; name: string }> = {
      RELIANCE: { ticker: "RELIANCE", name: "Reliance Industries Limited" },
      BHARTIARTL: { ticker: "BHARTIARTL", name: "Bharti Airtel Limited" },
      TCS: { ticker: "TCS", name: "Tata Consultancy Services Limited" },
      INFY: { ticker: "INFY", name: "Infosys Limited" },
      HDFCBANK: { ticker: "HDFCBANK", name: "HDFC Bank Limited" },
      ICICIBANK: { ticker: "ICICIBANK", name: "ICICI Bank Limited" },
      SBIN: { ticker: "SBIN", name: "State Bank of India" },
      ITC: { ticker: "ITC", name: "ITC Limited" },
      LT: { ticker: "LT", name: "Larsen & Toubro Limited" },
      POCL: { ticker: "POCL", name: "Pondy Oxides And Chemicals Limited" },
      ZOMATO: { ticker: "ZOMATO", name: "Zomato Limited" },
      TATAPOWER: { ticker: "TATAPOWER", name: "Tata Power Company Limited" },
      DMART: { ticker: "DMART", name: "Avenue Supermarts Limited (DMart)" },
      NESTLEIND: { ticker: "NESTLEIND", name: "Nestle India Limited" },
      TATAMOTORS: { ticker: "TATAMOTORS", name: "Tata Motors Limited" },
      TATASTEEL: { ticker: "TATASTEEL", name: "Tata Steel Limited" },
      KOTAKBANK: { ticker: "KOTAKBANK", name: "Kotak Mahindra Bank Limited" },
      BAJFINANCE: { ticker: "BAJFINANCE", name: "Bajaj Finance Limited" },
      HINDUNILVR: { ticker: "HINDUNILVR", name: "Hindustan Unilever Limited" },
      SUNPHARMA: { ticker: "SUNPHARMA", name: "Sun Pharmaceutical Industries Limited" },
      TITAN: { ticker: "TITAN", name: "Titan Company Limited" },
      ASIANPAINT: { ticker: "ASIANPAINT", name: "Asian Paints Limited" },
      WIPRO: { ticker: "WIPRO", name: "Wipro Limited" },
      ULTRACEMCO: { ticker: "ULTRACEMCO", name: "UltraTech Cement Limited" },
    };

    // 1. If cleanTicker is provided and valid, always honor it directly!
    // Never let fuzzy company-name searches overwrite an explicitly provided ticker.
    if (cleanTicker && cleanTicker !== "TICKER" && cleanTicker !== "UNDEFINED") {
      const mapped = TICKER_MAP[cleanTicker];
      return {
        ticker: mapped ? mapped.ticker : cleanTicker,
        companyName: cleanCompany || (mapped ? mapped.name : `${cleanTicker} Ltd.`),
      };
    }

    // 2. Only if cleanTicker was missing or generic, resolve from company name
    if (cleanCompany) {
      const lower = cleanCompany.toLowerCase();

      // Check full company names
      for (const entry of Object.values(TICKER_MAP)) {
        if (lower.includes(entry.name.toLowerCase())) {
          return {
            ticker: entry.ticker,
            companyName: cleanCompany.length > 3 ? cleanCompany : entry.name,
          };
        }
      }

      // Specific unambiguous company aliases (never do broad substring matching like lower.includes("lt"))
      if (lower.includes("nestle")) {
        return { ticker: "NESTLEIND", companyName: cleanCompany || "Nestle India Limited" };
      }
      if (lower.includes("reliance") || lower.includes("jio")) {
        return { ticker: "RELIANCE", companyName: cleanCompany || "Reliance Industries Limited" };
      }
      if (lower.includes("tata consultancy") || /\btcs\b/i.test(lower)) {
        return { ticker: "TCS", companyName: cleanCompany || "Tata Consultancy Services Limited" };
      }
      if (lower.includes("infosys") || /\binfy\b/i.test(lower)) {
        return { ticker: "INFY", companyName: cleanCompany || "Infosys Limited" };
      }
      if (lower.includes("bharti") || lower.includes("airtel")) {
        return { ticker: "BHARTIARTL", companyName: cleanCompany || "Bharti Airtel Limited" };
      }
      if (lower.includes("hdfc")) {
        return { ticker: "HDFCBANK", companyName: cleanCompany || "HDFC Bank Limited" };
      }
      if (lower.includes("icici")) {
        return { ticker: "ICICIBANK", companyName: cleanCompany || "ICICI Bank Limited" };
      }
      if (lower.includes("state bank") || /\bsbi\b/i.test(lower)) {
        return { ticker: "SBIN", companyName: cleanCompany || "State Bank of India" };
      }
      if (lower.includes("larsen") || lower.includes("toubro") || /\bl&t\b/i.test(lower)) {
        return { ticker: "LT", companyName: cleanCompany || "Larsen & Toubro Limited" };
      }
      if (lower.includes("pondy oxide") || /\bpocl\b/i.test(lower)) {
        return { ticker: "POCL", companyName: cleanCompany || "Pondy Oxides And Chemicals Limited" };
      }
      if (lower.includes("zomato")) {
        return { ticker: "ZOMATO", companyName: cleanCompany || "Zomato Limited" };
      }
      if (lower.includes("tata power")) {
        return { ticker: "TATAPOWER", companyName: cleanCompany || "Tata Power Company Limited" };
      }
      if (lower.includes("tata motors")) {
        return { ticker: "TATAMOTORS", companyName: cleanCompany || "Tata Motors Limited" };
      }
      if (lower.includes("tata steel")) {
        return { ticker: "TATASTEEL", companyName: cleanCompany || "Tata Steel Limited" };
      }
      if (lower.includes("dmart") || lower.includes("avenue supermarts")) {
        return { ticker: "DMART", companyName: cleanCompany || "Avenue Supermarts Limited (DMart)" };
      }
      if (lower.includes("itc limited") || /\bitc\b/i.test(lower)) {
        return { ticker: "ITC", companyName: cleanCompany || "ITC Limited" };
      }
      if (lower.includes("kotak")) {
        return { ticker: "KOTAKBANK", companyName: cleanCompany || "Kotak Mahindra Bank Limited" };
      }
      if (lower.includes("hindustan unilever") || /\bhul\b/i.test(lower)) {
        return { ticker: "HINDUNILVR", companyName: cleanCompany || "Hindustan Unilever Limited" };
      }
      if (lower.includes("sun pharma")) {
        return { ticker: "SUNPHARMA", companyName: cleanCompany || "Sun Pharmaceutical Industries Limited" };
      }
      if (lower.includes("ultratech")) {
        return { ticker: "ULTRACEMCO", companyName: cleanCompany || "UltraTech Cement Limited" };
      }

      // Fallback: extract clean acronym from cleanCompany without generic corporate suffixes
      const derived = cleanCompany
        .replace(/\b(limited|ltd|pvt|private|corporation|inc|corp|india)\b/gi, "")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toUpperCase()
        .slice(0, 10);
      return {
        ticker: derived || "TICKER",
        companyName: cleanCompany,
      };
    }

    // 3. Fallback to active history
    if (history.length > 0 && history[0].companyName) {
      const first = history[0];
      const hTicker = (first.reportData?.company?.ticker || "").trim().toUpperCase();
      if (hTicker && hTicker !== "TICKER") {
        return {
          ticker: hTicker,
          companyName: first.companyName || `${hTicker} Ltd.`,
        };
      }
      return resolveConsistentTickerAndCompany(first.reportData?.company?.ticker, first.companyName);
    }

    return {
      ticker: "",
      companyName: "",
    };
  };

  const { ticker: resolvedTicker, companyName: resolvedCompany } = resolveConsistentTickerAndCompany(
    activeTicker || reportData?.company?.ticker,
    reportData?.company?.name || companyName
  );

  const handleViewModeChange = (mode: "report" | "agent" | "screener" | "events" | "workspace") => {
    userSelectedViewRef.current = true;
    setActiveViewMode(mode);
    if (activeReportId) {
      syncUrl(activeReportId, mode);
    }
  };

  const handlePlanComplete = (completedJobId?: string) => {
    const cleanDone = (completedJobId || activeReportId || "").replace(/^rep_/, "");
    const firstTime = cleanDone ? !completedPlanIdsRef.current.has(cleanDone) : true;
    if (cleanDone) {
      completedPlanIdsRef.current.add(cleanDone);
    }

    setActiveReportStatus("completed");
    setHistory((prev) =>
      prev.map((item) => {
        const cleanItem = item.id.replace(/^rep_/, "");
        if (
          item.id === activeReportId ||
          (cleanDone && (cleanItem === cleanDone || item.id === completedJobId))
        ) {
          return { ...item, status: "completed" };
        }
        return item;
      })
    );
    fetchHistory(false);
    if (firstTime) {
      showToast("Autonomous research completed! Full research note is ready.", "success");
    }
  };

  const handleSwitchToReport = useCallback(() => {
    setActiveViewMode("report");
    if (activeReportId) {
      syncUrl(activeReportId.replace(/^rep_/, ""), "report");
    }
  }, [activeReportId, syncUrl]);

  return (
    <div className={`${process.env.NEXT_PUBLIC_EQUIGEN_RUNTIME === "desktop" ? "h-[calc(100dvh-2rem)]" : "h-[100dvh]"} w-full max-w-full min-w-0 flex flex-col bg-[#F6F4EE] text-[#1A1917] antialiased font-sans overflow-hidden`}>
      {/* ── Top Command Bar ─────────────────────────────────────────────── */}
      <HeaderNav
        activeViewMode={activeViewMode}
        onViewModeChange={handleViewModeChange}
        activeCompanyName={companyName}
        activeTicker={ticker}
        onOpenNewResearch={() => setIsNewResearchOpen(true)}
        user={user}
        onSignOut={handleSignOut}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        hasActiveReport={!!reportData}
        onOpenSignoff={() => setIsSignoffOpen(true)}
        activeReportStatus={activeReportStatus}
        onToggleCopilot={() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("equigen:open-copilot", { detail: {} }));
          }
        }}
      />

      {/* ── Main Workspace Body ─────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Left Collapsible Coverage Universe Sidebar */}
        <CoverageSidebar
          isOpen={isSidebarOpen}
          onToggleOpen={() => setIsSidebarOpen(!isSidebarOpen)}
          history={history}
          activeReportId={activeReportId}
          onSelectReport={handleSelectReport}
          onDeleteReport={handleDeleteReport}
          onStopProcess={handleStopProcess}
          onResumeProcess={(e, id) => handleResumeOrReplay(e, id, "resume")}
          onReplayProcess={(e, id) => handleResumeOrReplay(e, id, "restart")}
          historyFilter={historyFilter}
          onFilterChange={setHistoryFilter}
          searchQuery={searchQuery}
          onOpenNewResearch={() => setIsNewResearchOpen(true)}
          isLoading={isLoadingHistory}
          user={user}
        />

        {/* ── Primary Central Stage ─────────────────────────────────────── */}
        {isLoadingHistory && !reportData ? (
          <main className="flex-1 flex items-center justify-center h-full bg-[#FAF8F5]">
            <div className="text-center max-w-sm p-8 bg-white border border-[#E3DFD5] rounded-3xl shadow-sm animate-pulse space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#1A1917] text-amber-400 flex items-center justify-center mx-auto shadow-sm">
                <Sparkles className="w-6 h-6 animate-spin" />
              </div>
              <h3 className="text-sm font-extrabold text-[#1A1917]">Loading Coverage Universe...</h3>
              <p className="text-xs text-[#7A7569]">
                Connecting to institutional database & autonomous research streams.
              </p>
            </div>
          </main>
        ) : activeViewMode === "screener" ? (
          /* Global Dedicated Stock Screener */
          <main className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-white animate-fadeIn">
            <StockScreener
              onLaunchResearch={handleLaunchResearchFromScreener}
              onOpenInWorkspace={(comp) => {
                setCompanyName(comp.name);
                setActiveTicker(comp.ticker);
                setActiveViewMode("workspace");
              }}
            />
          </main>
        ) : activeViewMode === "events" ? (
          /* Live Disclosures & Corporate Filings Feed */
          <main className="flex-1 flex flex-col h-full min-w-0 overflow-y-auto p-4 sm:p-6 bg-[#FAF8F5] animate-fadeIn">
            <div className="max-w-7xl w-full mx-auto">
              <EventFeedLanes
                onUpdateModel={(ev) => {
                  setCompanyName(ev.companyName);
                  setActiveTicker(ev.ticker);
                  setActiveViewMode("workspace");
                }}
                onAskAgent={(ev) => {
                  setCompanyName(ev.ticker ? `${ev.ticker} Ltd.` : companyName);
                  setActiveTicker(ev.ticker);
                  setPendingAgentPrompt(`What does this announcement mean for our financial model and thesis: "${ev.headline}"?`);
                  setActiveViewMode("agent");
                }}
              />
            </div>
          </main>
        ) : activeViewMode === "workspace" ? (
          /* V3 Model Workspace — company tabs, file explorer, workbook diff */
          <main className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#FAF8F5] animate-fadeIn">
            <WorkspaceView
              initialTicker={resolvedTicker || undefined}
              initialCompanyName={resolvedCompany || undefined}
              coverageHistory={history}
              reportData={reportData}
              onUpdateReportData={handleUpdateReportData}
              onOpenNewResearch={() => setIsNewResearchOpen(true)}
              onSelectCompany={(tickerSelected, nameSelected) => {
                setActiveTicker(tickerSelected);
                setCompanyName(nameSelected);
                if (tickerSelected) {
                  const match = history.find((h) => {
                    const hTicker = (h.reportData?.company?.ticker || h.companyName || "").trim().toUpperCase();
                    return hTicker === tickerSelected.trim().toUpperCase();
                  });
                  if (match) {
                    const cleanId = match.id.replace(/^rep_/, "");
                    setActiveReportId(cleanId);
                    setReportData(match.reportData);
                    setReportPdfBase64(match.reportPdfBase64);
                    setActiveReportStatus(match.status || "draft");
                    try {
                      if (typeof window !== "undefined") {
                        localStorage.setItem("equigen_active_report_id", cleanId);
                      }
                    } catch { }
                    syncUrl(cleanId, "workspace");
                  }
                }
              }}
              onAskAgent={(prompt) => {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(
                    new CustomEvent("equigen:open-copilot", { detail: { prompt } })
                  );
                }
              }}
              onOpenReportTab={() => {
                setActiveViewMode("report");
              }}
              onOpenScreener={() => {
                setActiveViewMode("screener");
              }}
            />
          </main>
        ) : activeViewMode === "report" || (!activeReportId && !reportData && history.length === 0) ? (
          /* Unified Report View & Universe Empty State: Complete Equity Research Report Page */
          <main className="flex-1 flex flex-col h-full min-w-0 overflow-y-auto p-4 sm:p-6 transition-all duration-300">
            {reportData ? (
              <UnifiedReportView
                reportData={reportData}
                companyName={companyName}
                ticker={ticker}
                onOpenSignoff={() => setIsSignoffOpen(true)}
                onDownloadPdf={handleDownloadPdf}
                onDownloadExcel={handleDownloadExcel}
                onDownloadDocx={handleDownloadDocx}
                isDownloadingPdf={isDownloadingPdf}
                isDownloadingExcel={isDownloadingExcel}
                isDownloadingDocx={isDownloadingDocx}
                onOpenWorkspace={() => {
                  if (ticker) setActiveTicker(ticker);
                  setActiveViewMode("workspace");
                }}
                onOpenAgentStudio={(tab) => {
                  setAgentStudioTab(tab || "chat");
                  setActiveViewMode("agent");
                  syncUrl(activeReportId, "agent");
                }}
                onAskCopilotPrompt={(_prompt) => {
                  setAgentStudioTab("chat");
                  setActiveViewMode("agent");
                  syncUrl(activeReportId, "agent");
                }}
                reviewerName={reviewerName}
                sebiRegNo={sebiRegNo}
                approvedAt={approvedAt}
                status={activeReportStatus}
              />
            ) : (
              /* Empty State */
              <div className="flex-1 flex items-center justify-center h-full">
                <div className="text-center max-w-md p-8 bg-white border border-[#E3DFD5] rounded-3xl shadow-sm">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto mb-3">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-extrabold text-[#1A1917]">No Active Research Note</h3>
                  <p className="text-xs text-[#7A7569] mt-1.5 mb-5 leading-relaxed">
                    Select a company from your coverage universe on the left, or deploy the autonomous multi-agent swarm to analyze a new equity.
                  </p>
                  <button
                    onClick={() => setIsNewResearchOpen(true)}
                    className="px-5 py-2.5 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-xl shadow-xs transition-all"
                  >
                    <Sparkles className="w-3.5 h-3.5 inline mr-1.5 text-amber-400" />
                    Launch New Research
                  </button>
                </div>
              </div>
            )}
          </main>
        ) : (
          /* Copilot Agent View: Interactive Research Chat Page */
          <main className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-white animate-fadeIn">
            <AgentChatView
              key={activeSessionId || activeReportId?.replace(/^rep_/, "") || "agent_view_empty"}
              reportId={activeReportId}
              companyName={companyName || resolvedCompany}
              ticker={ticker || resolvedTicker || undefined}
              reportData={reportData}
              status={activeReportStatus}
              onUpdateReportData={handleUpdateReportData}
              onSwitchToReport={handleSwitchToReport}
              onPlanComplete={handlePlanComplete}
              onStopAgent={() => handleStopProcess(undefined, activeReportId || undefined)}
              onResumeAgent={() => handleResumeOrReplay(undefined, activeReportId || undefined, "resume")}
              onReplayAgent={() => handleResumeOrReplay(undefined, activeReportId || undefined, "restart")}
              initialStudioTab={agentStudioTab}
              onDownloadPdf={handleDownloadPdf}
              onDownloadExcel={handleDownloadExcel}
              onDownloadDocx={handleDownloadDocx}
              isDownloadingPdf={isDownloadingPdf}
              isDownloadingExcel={isDownloadingExcel}
              isDownloadingDocx={isDownloadingDocx}
              reviewerName={reviewerName}
              sebiRegNo={sebiRegNo}
              approvedAt={approvedAt}
              pendingPrompt={pendingAgentPrompt}
              onClearPendingPrompt={() => setPendingAgentPrompt(null)}
              onOpenWorkspace={(t) => {
                const target = t || ticker;
                if (target) setActiveTicker(target);
                setActiveViewMode("workspace");
              }}
            />
          </main>
        )}
      </div>

      {/* ── Modals & Dialogs ───────────────────────────────────────────── */}
      {/* 1. New Research Wizard Modal */}
      <NewResearchModal
        isOpen={isNewResearchOpen}
        onClose={() => setIsNewResearchOpen(false)}
        onLaunchResearch={handleLaunchResearch}
      />

      {/* 2. SEBI Compliance Sign-off Modal */}
      <SignoffModal
        isOpen={isSignoffOpen}
        onClose={() => setIsSignoffOpen(false)}
        reportId={activeReportId}
        companyName={companyName}
        defaultReviewerName={reviewerName}
        defaultSebiRegNo={sebiRegNo}
        onSignoffSuccess={handleSignoffSuccess}
      />

      {/* ── Real-Time Global Critical Alert Toast (SSE) ───────────────── */}
      <AlertToast />

      {/* ── Toast Notifications ────────────────────────────────────────── */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-medium animate-fadeIn ${toast.type === "success"
                ? "bg-emerald-950/90 text-emerald-200 border-emerald-500/40"
                : toast.type === "error"
                  ? "bg-rose-950/90 text-rose-200 border-rose-500/40"
                  : "bg-slate-900/90 text-slate-100 border-white/15"
              }`}
          >
            {toast.type === "success" && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
            {toast.type === "error" && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
            {toast.type === "info" && <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />}
            <span>{toast.message}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="ml-2 text-white/50 hover:text-white pointer-events-auto"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
