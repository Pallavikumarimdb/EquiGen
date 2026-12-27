"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  LayoutGrid,
  BarChart3,
  ChevronRight,
  ChevronDown,
  FolderPlus,
  FileSpreadsheet,
  Upload,
  RotateCcw,
  FileText,
  ArrowUpRight,
  Trash2,
  Check,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  SlidersHorizontal,
  Pencil,
} from "lucide-react";
import {
  WorkspaceFileSidebar,
  type FileTreeNode,
  type NodeKind,
} from "../workspace/WorkspaceFileSidebar";
import { WorkbookDiffViewer } from "../workspace/WorkbookDiffViewer";
import { ChangeLogTimeline } from "../workspace/ChangeLogTimeline";
import { WorkspaceDocumentViewer } from "../workspace/WorkspaceDocumentViewer";
import { WorkspaceCopilotDrawer } from "../workspace/WorkspaceCopilotDrawer";
import { WorkspaceCustomizeModal } from "../workspace/WorkspaceCustomizeModal";
import { ModelWorkspaceView } from "../models/ModelWorkspaceView";
import {
  getWorkspaceFileTree,
  getWorkspaceConfig,
  saveWorkspaceConfig,
  resetWorkspaceConfig,
  getWorkspaceTreeCustomization,
  saveWorkspaceTreeCustomization,
  resetWorkspaceTreeCustomization,
  moveWorkspaceNode,
  deleteWorkspaceNodeWithHistory,
  restoreWorkspaceNode,
  recordWorkspaceTreeMutation,
  getWorkspaceNotes,
  createWorkspaceNote,
  updateWorkspaceNote,
  deleteWorkspaceNote,
  getWorkspaceChangelog,
  syncWorkspaceVersionsFromServer,
  syncWorkspaceChangelogFromServer,
  SECTOR_TEMPLATE_DEFINITIONS,
  type WorkspaceConfig,
  type WorkspaceNote,
} from "@/lib/workspace/workspaceManager";
import { updateLiveWorkspaceTelemetry } from "@/lib/workspace/liveWorkspaceTelemetry";
import { getCompanyProfile } from "@/lib/companies/companyRegistry";
import { EquityResearchData } from "@/types";

// ─── Sample data ──────────────────────────────────────────────────────────────

interface CompanyTabDef {
  ticker: string;
  name: string;
  colorClass: string;
  badge?: string;
}

const COLOR_CYCLE = [
  "bg-amber-500",
  "bg-blue-500",
  "bg-indigo-500",
  "bg-emerald-500",
  "bg-rose-500",
  "bg-purple-500",
  "bg-teal-500",
];

function getTickerColor(ticker: string): string {
  let hash = 0;
  for (let i = 0; i < ticker.length; i++) hash = (hash << 5) - hash + ticker.charCodeAt(i);
  return COLOR_CYCLE[Math.abs(hash) % COLOR_CYCLE.length];
}

// ─── Sub-tab types ────────────────────────────────────────────────────────────

type SubTab = "workbook" | "proposals" | "changelog" | "notes" | "viewer";

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: "workbook", label: "Workbook" },
  { id: "proposals", label: "Model Changes" },
  { id: "changelog", label: "Change Log" },
  { id: "notes", label: "Notes" },
];

function parseVersionFromNodeId(nodeId: string | null): string {
  if (!nodeId) return "diff";
  const match = nodeId.match(/-v(\d+)/i);
  if (match) return `v${match[1]}`;
  if (nodeId.includes("-sheet-") || nodeId.includes("-upload-") || nodeId.includes("-drop-")) {
    return "custom";
  }
  return "diff";
}

function parseSheetFromNodeId(nodeId: string | null): string | undefined {
  if (!nodeId) return undefined;
  const customSheetMatch = nodeId.match(/-sheet-(.+)$/);
  if (customSheetMatch) return customSheetMatch[1];
  if (nodeId.endsWith("-pl")) return "P&L";
  if (nodeId.endsWith("-bs")) return "Balance Sheet";
  if (nodeId.endsWith("-cf")) return "Cash Flow";
  if (nodeId.endsWith("-ass")) return "Assumptions";
  return undefined;
}

// ─── Workbook sub-tab (Split Diff Viewer) ─────────────────────────────────────

function WorkbookTab({
  ticker,
  activeNodeId,
  selectedVersion,
  selectedCellRef,
  defaultWorkbookMode,
  workbookReloadKey,
  onAskAgent,
  onAskCopilot,
  isFocusMode,
  onToggleFocusMode,
  isCopilotOpen,
  onToggleCopilot,
}: {
  ticker: string;
  activeNodeId: string | null;
  selectedVersion?: string;
  selectedCellRef?: string;
  defaultWorkbookMode?: "grid" | "diff";
  workbookReloadKey?: number;
  onAskAgent?: (query: string) => void;
  onAskCopilot?: (query: string) => void;
  isFocusMode?: boolean;
  onToggleFocusMode?: (next?: boolean) => void;
  isCopilotOpen?: boolean;
  onToggleCopilot?: () => void;
}) {
  const selectedSheet = parseSheetFromNodeId(activeNodeId);
  const version = selectedVersion || parseVersionFromNodeId(activeNodeId);
  return (
    <WorkbookDiffViewer
      key={`${ticker}_${workbookReloadKey ?? 0}_${version}`}
      ticker={ticker}
      selectedSheet={selectedSheet}
      selectedVersion={version}
      selectedCellRef={selectedCellRef}
      defaultWorkbookMode={defaultWorkbookMode}
      onAskAgent={onAskAgent}
      onAskCopilot={onAskCopilot}
      isFocusMode={isFocusMode}
      onToggleFocusMode={onToggleFocusMode}
      isCopilotOpen={isCopilotOpen}
      onToggleCopilot={onToggleCopilot}
    />
  );
}

// ─── Change Log sub-tab (SEBI RA Hash-Chained Timeline) ────────────────────────

function ChangeLogTab({
  ticker,
  onJumpToCell,
}: {
  ticker: string;
  onJumpToCell?: (sheet: string, coord: string) => void;
}) {
  return <ChangeLogTimeline ticker={ticker} onJumpToCell={onJumpToCell} />;
}

// ─── Notes sub-tab (Persistent Researcher Scratchpad) ─────────────────────────

function NotesTab({
  ticker,
  availableQuickTags,
}: {
  ticker: string;
  availableQuickTags: string[];
}) {
  const [notes, setNotes] = useState<WorkspaceNote[]>(() => getWorkspaceNotes(ticker));
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");

  useEffect(() => {
    const syncNotes = () => setNotes(getWorkspaceNotes(ticker));
    syncNotes();
    window.addEventListener("equigen:workspace-updated", syncNotes);
    return () => window.removeEventListener("equigen:workspace-updated", syncNotes);
  }, [ticker]);

  const allTags = Array.from(new Set([...availableQuickTags, ...notes.flatMap((n) => n.tags)]));

  const handleAddNote = () => {
    if (!newContent.trim()) return;
    createWorkspaceNote(ticker, newTitle, newContent);
    setNotes(getWorkspaceNotes(ticker));
    setNewTitle("");
    setNewContent("");
  };

  const handleSaveEdit = (noteId: string) => {
    if (!editContent.trim()) return;
    updateWorkspaceNote(ticker, noteId, {
      title: editTitle,
      content: editContent,
    });
    setNotes(getWorkspaceNotes(ticker));
    setEditingId(null);
  };

  const handleDeleteNote = (id: string) => {
    deleteWorkspaceNote(ticker, id);
    setNotes(getWorkspaceNotes(ticker));
  };

  const filteredNotes = selectedTagFilter
    ? notes.filter((n) => n.tags.includes(selectedTagFilter))
    : notes;

  return (
    <div className="flex-1 flex flex-col p-5 gap-4 overflow-y-auto">
      {/* Tag filter bar */}
      {allTags.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider mr-1">
            Tags:
          </span>
          <button
            onClick={() => setSelectedTagFilter(null)}
            className={`text-[9px] font-bold px-2 py-0.5 rounded-md border transition-all cursor-pointer ${selectedTagFilter === null
                ? "bg-[#1A1917] text-white border-[#1A1917]"
                : "bg-white text-[#7A7569] border-[#E3DFD5] hover:border-[#1A1917]"
              }`}
          >
            All Notes ({notes.length})
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              onClick={() => setSelectedTagFilter(selectedTagFilter === tag ? null : tag)}
              className={`text-[9px] font-bold px-2 py-0.5 rounded-md border transition-all cursor-pointer ${selectedTagFilter === tag
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:border-indigo-400"
                }`}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      {/* Existing Notes List */}
      <div className="space-y-3">
        {filteredNotes.map((n) => {
          const isEditingThis = editingId === n.id;
          return (
            <div key={n.id} className="bg-white border border-[#E3DFD5] rounded-2xl p-4 shadow-xs hover:border-[#1A1917] transition-all group">
              {isEditingThis ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full text-xs font-extrabold text-[#1A1917] bg-[#FAF8F5] px-2.5 py-1.5 rounded-lg border border-[#E3DFD5] focus:outline-none focus:border-[#1A1917]"
                  />
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    rows={3}
                    className="w-full text-xs text-[#3A3632] bg-[#FAF8F5] px-2.5 py-1.5 rounded-lg border border-[#E3DFD5] focus:outline-none focus:border-[#1A1917]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-[#7A7569] hover:text-[#1A1917] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(n.id)}
                      className="px-3 py-1 bg-[#1A1917] text-white text-[11px] font-bold rounded-lg cursor-pointer flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-extrabold text-[#1A1917]">{n.title}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-[#8C877D]">{n.date}</span>
                      <button
                        onClick={() => {
                          setEditingId(n.id);
                          setEditTitle(n.title);
                          setEditContent(n.content);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-[#8C877D] hover:text-[#1A1917] transition-opacity p-0.5 rounded cursor-pointer"
                        title="Edit Note"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleDeleteNote(n.id)}
                        className="opacity-0 group-hover:opacity-100 text-[#8C877D] hover:text-rose-600 transition-opacity p-0.5 rounded cursor-pointer"
                        title="Delete Note"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-[#3A3632] leading-relaxed whitespace-pre-wrap">{n.content}</p>
                  <div className="flex gap-1.5 mt-2.5 flex-wrap">
                    {n.tags.map((t) => (
                      <span
                        key={t}
                        className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* New note input card */}
      <div className="bg-white border border-dashed border-[#D0CBC0] rounded-2xl p-4 flex flex-col gap-2.5 shadow-2xs">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={`Note Title (e.g. Q2 Concall Takeaways, Channel Check, Thesis Re-calibration)...`}
          className="text-xs font-bold text-[#1A1917] placeholder-[#B5B0A6] bg-transparent focus:outline-none"
        />
        <textarea
          id={`notes-input-${ticker.toLowerCase()}`}
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          rows={3}
          className="w-full resize-none text-xs text-[#1A1917] placeholder-[#B5B0A6] bg-transparent focus:outline-none leading-relaxed"
          placeholder={`Add your thesis note for ${ticker}... (supports markdown, @Assumptions!B5 references, #tags)`}
        />
        <div className="flex items-center justify-between pt-1 border-t border-[#F0EDE6] gap-2 flex-wrap">
          <div className="flex gap-1.5 flex-wrap">
            {availableQuickTags.map((t) => (
              <button
                key={t}
                onClick={() => setNewContent((prev) => (prev ? `${prev} ${t}` : t))}
                className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#F4F1EA] text-[#7A7569] border border-[#E3DFD5] hover:border-[#1A1917] transition-all cursor-pointer"
              >
                {t}
              </button>
            ))}
          </div>
          <button
            onClick={handleAddNote}
            className="px-3.5 py-1.5 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-[11px] font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1"
          >
            <Check className="w-3 h-3" />
            <span>Save Note</span>
          </button>
        </div>
      </div>
    </div>
  );
}



// ─── Company workspace (sidebar + sub-tabs) ───────────────────────────────────

function CompanyWorkspace({
  ticker,
  name,
  isFocusMode,
  onToggleFocusMode,
  onAskAgent,
  onNavigateToCopilot,
  onOpenReportTab: _onOpenReportTab,
  reportData,
  onUpdateReportData,
}: {
  ticker: string;
  name: string;
  isFocusMode: boolean;
  onToggleFocusMode: (next?: boolean) => void;
  onAskAgent?: (prompt?: string) => void;
  onNavigateToCopilot?: (prompt?: string) => void;
  onOpenReportTab?: () => void;
  reportData?: EquityResearchData | null;
  onUpdateReportData?: (updated: EquityResearchData) => void;
}) {
  const [workspaceConfig, setWorkspaceConfig] = useState<WorkspaceConfig>(() =>
    getWorkspaceConfig(ticker)
  );
  const [treeCustomization, setTreeCustomization] = useState(() =>
    getWorkspaceTreeCustomization(ticker)
  );
  const [activeSubTab, setActiveSubTab] = useState<SubTab>(
    () => getWorkspaceConfig(ticker).defaultSubTab
  );
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<string>("diff");
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(
    () => getWorkspaceConfig(ticker).defaultSidebarOpen
  );
  const [sidebarWidth, setSidebarWidth] = useState<number>(260);
  const resizingSidebarRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [workbookReloadKey, setWorkbookReloadKey] = useState(0);
  const changelogCount = useMemo(() => {
    void workbookReloadKey;
    return getWorkspaceChangelog(ticker).length;
  }, [ticker, workbookReloadKey]);
  const companyProfile = useMemo(() => getCompanyProfile(ticker, name), [ticker, name]);
  const [liveDbProposalsCount, setLiveDbProposalsCount] = useState<number>(0);
  const proposalsCount = (companyProfile.keyDrivers?.length ?? 0) + liveDbProposalsCount;
  const lastWorkspaceSigRef = useRef<string>("");

  // Sync live workspace versions & proposals from PostgreSQL (picks up MCP / external edits in real time)
  useEffect(() => {
    if (!ticker) return;
    let cancelled = false;
    const syncWorkspaceFromDb = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const res = await fetch(`/api/workspace/${encodeURIComponent(ticker)}`);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const dbProposals = Array.isArray(data?.proposals) ? data.proposals : [];
        const pendingDb = dbProposals.filter((p: { status?: string }) => p.status === "pending").length;
        setLiveDbProposalsCount(pendingDb);

        const versions = Array.isArray(data?.versions) ? data.versions : [];
        const sig = `${versions.length}:${data?.workspace?.currentVersion || ""}:${dbProposals.length}:${pendingDb}`;
        if (lastWorkspaceSigRef.current && lastWorkspaceSigRef.current !== sig) {
          setWorkbookReloadKey((k) => k + 1);
          window.dispatchEvent(new CustomEvent("equigen:workspace-updated", { detail: { ticker } }));
        }
        lastWorkspaceSigRef.current = sig;
      } catch {
        // Ignore transient network errors
      }
    };
    syncWorkspaceFromDb();
    const timer = setInterval(syncWorkspaceFromDb, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [ticker]);
  const [activeDocument, setActiveDocument] = useState<{
    id: string;
    name: string;
    kind: "filing" | "doc";
    initialEditMode?: boolean;
  } | null>(null);
  const [selectedCellTarget, setSelectedCellTarget] = useState<{ cellRef: string; sheet?: string } | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizingSidebarRef.current) return;
      const { startX, startWidth } = resizingSidebarRef.current;
      const next = Math.max(210, Math.min(440, Math.round(startWidth + (e.clientX - startX))));
      setSidebarWidth(next);
    };
    const onUp = () => {
      resizingSidebarRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  // Embedded Copilot Drawer state
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [copilotPrompt, setCopilotPrompt] = useState<string | null>(null);

  // Keep live workspace telemetry synced with sub-tab changes (workbook / document / changelog / notes)
  useEffect(() => {
    const telemetryTab =
      activeSubTab === "viewer"
        ? "document"
        : activeSubTab === "proposals"
          ? "workbook"
          : activeSubTab;
    updateLiveWorkspaceTelemetry(ticker, {
      activeSubTab: telemetryTab,
    });
  }, [ticker, activeSubTab]);

  // Global hotkey: ⌘J / Ctrl+J toggles the Copilot drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setIsCopilotOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Listen for copilot open events dispatched from external triggers or HeaderNav
  useEffect(() => {
    const handleOpenCopilot = (e: Event) => {
      const custom = e as CustomEvent<{ prompt?: string }>;
      if (custom.detail?.prompt) {
        setCopilotPrompt(custom.detail.prompt);
      }
      setIsCopilotOpen(true);
    };
    window.addEventListener("equigen:open-copilot", handleOpenCopilot);
    return () => window.removeEventListener("equigen:open-copilot", handleOpenCopilot);
  }, []);

  const handleAskCopilot = useCallback((query?: string) => {
    if (query) setCopilotPrompt(query);
    setIsCopilotOpen(true);
  }, []);

  useEffect(() => {
    const syncAll = () => {
      setWorkspaceConfig(getWorkspaceConfig(ticker));
      setTreeCustomization(getWorkspaceTreeCustomization(ticker));
      setWorkbookReloadKey((k) => k + 1);
    };

    // Reconcile model versions and changelogs from persistent server
    syncWorkspaceVersionsFromServer(ticker).then(() => {
      syncAll();
    }).catch(() => {});
    syncWorkspaceChangelogFromServer(ticker).catch(() => {});

    const handleWorkspaceUpdate = (e: Event) => {
      const custom = e as CustomEvent<{ ticker?: string }>;
      if (!custom.detail?.ticker || custom.detail.ticker.toUpperCase() === ticker.toUpperCase()) {
        syncAll();
      }
    };
    window.addEventListener("equigen:workspace-updated", handleWorkspaceUpdate);
    window.addEventListener("storage", syncAll);
    return () => {
      window.removeEventListener("equigen:workspace-updated", handleWorkspaceUpdate);
      window.removeEventListener("storage", syncAll);
    };
  }, [ticker]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tree: FileTreeNode[] = useMemo(() => getWorkspaceFileTree(ticker), [
    ticker,
    workbookReloadKey,
    workspaceConfig,
    treeCustomization,
  ]);

  const hasAnyWorkbook = useMemo(() => {
    let found = false;
    const checkNodes = (nodes: FileTreeNode[]) => {
      for (const n of nodes) {
        if (n.kind === "workbook") {
          found = true;
          return;
        }
        if (n.children && n.children.length > 0) {
          checkNodes(n.children);
        }
      }
    };
    checkNodes(tree);
    return found;
  }, [tree]);

  const handleRestoreStarterModel = () => {
    const current = getWorkspaceTreeCustomization(ticker);
    const cleanedDeleted = current.deletedNodeIds.filter((id) => !id.startsWith(`${ticker}-v`));
    saveWorkspaceTreeCustomization(ticker, { deletedNodeIds: cleanedDeleted });
    setTreeCustomization(getWorkspaceTreeCustomization(ticker));
    setWorkbookReloadKey((k) => k + 1);
  };

  const handleSelectNode = (node: FileTreeNode) => {
    setActiveNodeId(node.id);
    if (node.kind === "sheet" || node.kind === "workbook") {
      setActiveSubTab("workbook");
      if (node.version) {
        setSelectedVersion(node.version);
      } else {
        const vMatch = node.id.match(/-v(\d+)/i);
        setSelectedVersion(vMatch ? `v${vMatch[1]}` : "custom");
      }
    } else if (node.kind === "filing" || node.kind === "doc") {
      setActiveDocument({ id: node.id, name: node.name, kind: node.kind });
      setActiveSubTab("viewer");
    } else if (node.kind === "note") {
      setActiveSubTab("notes");
    }
  };

  const handleCreateFolder = (folderName: string) => {
    const newFolderNode: FileTreeNode = {
      id: `${ticker}-custom-folder-${Date.now()}`,
      name: folderName,
      kind: "folder",
      isCustom: true,
      children: [],
    };
    const current = getWorkspaceTreeCustomization(ticker);
    const next = saveWorkspaceTreeCustomization(ticker, {
      customFolders: [...current.customFolders, newFolderNode],
    });
    setTreeCustomization(next);
    recordWorkspaceTreeMutation(
      ticker,
      `Created folder '${folderName}'`,
      folderName,
      "New folder created in Workspace Explorer.",
    );
  };

  const handleRenameNode = (nodeId: string, newName: string) => {
    const cleanName = newName.trim();
    if (!cleanName) return;

    // If renaming a note, also update the Note title itself
    const notes = getWorkspaceNotes(ticker);
    if (notes.some((n) => n.id === nodeId)) {
      updateWorkspaceNote(ticker, nodeId, { title: cleanName });
    }

    const current = getWorkspaceTreeCustomization(ticker);
    const next = saveWorkspaceTreeCustomization(ticker, {
      renamedNodes: { ...current.renamedNodes, [nodeId]: cleanName },
    });
    setTreeCustomization(next);
    recordWorkspaceTreeMutation(
      ticker,
      `Renamed item to '${cleanName}'`,
      cleanName,
      "Node renamed in Workspace Explorer.",
    );

    if (activeDocument && activeDocument.id === nodeId) {
      setActiveDocument((prev) => (prev ? { ...prev, name: cleanName } : null));
    }
  };

  const handleDeleteNode = (nodeId: string) => {
    const notes = getWorkspaceNotes(ticker);
    if (notes.some((n) => n.id === nodeId)) {
      deleteWorkspaceNote(ticker, nodeId);
    }

    const next = deleteWorkspaceNodeWithHistory(ticker, nodeId);
    setTreeCustomization(next);

    if (activeNodeId === nodeId) {
      setActiveNodeId(null);
    }
    if (activeDocument && activeDocument.id === nodeId) {
      setActiveDocument(null);
      setActiveSubTab("workbook");
    }
  };

  const handleRestoreNode = (snapshotId: string) => {
    const next = restoreWorkspaceNode(ticker, snapshotId);
    setTreeCustomization(next);
  };

  const handleMoveNode = (sourceNodeId: string, targetFolderId: string) => {
    const next = moveWorkspaceNode(ticker, sourceNodeId, targetFolderId);
    setTreeCustomization(next);
  };

  const ingestUploadedNonExcelContent = async (nodeId: string, file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (["txt", "md", "csv", "json"].includes(ext)) {
      try {
        const text = await file.text();
        const current = getWorkspaceTreeCustomization(ticker);
        const next = saveWorkspaceTreeCustomization(ticker, {
          customDocContents: {
            ...current.customDocContents,
            [nodeId]: text.slice(0, 50000),
          },
        });
        setTreeCustomization(next);
      } catch (_e) { }
    } else if (ext === "docx") {
      try {
        const { extractTextFromDocxArrayBuffer } = await import("../workspace/docxHelpers");
        const extracted = await extractTextFromDocxArrayBuffer(await file.arrayBuffer());
        if (extracted.trim()) {
          const current = getWorkspaceTreeCustomization(ticker);
          const next = saveWorkspaceTreeCustomization(ticker, {
            customDocContents: {
              ...current.customDocContents,
              [nodeId]: extracted.slice(0, 50000),
            },
          });
          setTreeCustomization(next);
        }
      } catch (_e) { }
    }
  };

  const handleSaveDocumentContent = (documentId: string, updatedContent: string) => {
    const current = getWorkspaceTreeCustomization(ticker);
    const next = saveWorkspaceTreeCustomization(ticker, {
      customDocContents: {
        ...current.customDocContents,
        [documentId]: updatedContent.slice(0, 50000),
      },
    });
    setTreeCustomization(next);
  };

  const handleCreateDoc = async (docName: string) => {
    const newId = `${ticker}-doc-${Date.now()}`;
    const { getDefaultDocumentMarkdown } = await import("../workspace/docxHelpers");
    const starterMarkdown = getDefaultDocumentMarkdown(ticker, docName);
    const newDocNode: FileTreeNode = {
      id: newId,
      name: docName,
      kind: "doc",
      isCustom: true,
      added: true,
    };

    const current = getWorkspaceTreeCustomization(ticker);
    const next = saveWorkspaceTreeCustomization(ticker, {
      customFiles: [...current.customFiles, newDocNode],
      customDocContents: {
        ...current.customDocContents,
        [newId]: starterMarkdown,
      },
    });
    setTreeCustomization(next);
    setActiveNodeId(newId);
    setActiveDocument({ id: newId, name: docName, kind: "doc", initialEditMode: true });
    setActiveSubTab("viewer");
  };

  const handleDropExternalFiles = async (targetFolderId: string, files: FileList | File[]) => {
    const fileArr = Array.from(files);
    for (let i = 0; i < fileArr.length; i++) {
      const file = fileArr[i];
      const ext = file.name.split(".").pop()?.toLowerCase();
      const newId = `${ticker}-drop-${Date.now()}-${i}`;

      const kind: NodeKind =
        ext === "xlsx" || ext === "xls"
          ? "workbook"
          : ext === "pdf"
            ? "filing"
            : "doc";

      const newNode: FileTreeNode = {
        id: newId,
        name: file.name,
        kind,
        isCustom: true,
        added: true,
      };

      const current = getWorkspaceTreeCustomization(ticker);
      const next = saveWorkspaceTreeCustomization(ticker, {
        customFiles: [...current.customFiles, newNode],
        movedNodeMap: { ...current.movedNodeMap, [newId]: targetFolderId },
      });
      setTreeCustomization(next);

      if (kind === "workbook") {
        try {
          const { persistUploadedExcelToWorkspace } = await import("../workspace/excelParser");
          await persistUploadedExcelToWorkspace(ticker, file);
          setWorkbookReloadKey((k) => k + 1);
          setActiveNodeId(newId);
          setSelectedVersion("custom");
          setActiveSubTab("workbook");
        } catch (err) {
          console.error("Failed to parse dropped excel:", err);
        }
      } else {
        await ingestUploadedNonExcelContent(newId, file);
      }
    }
  };

  const handleReplaceFile = async (nodeId: string, file: File) => {
    const current = getWorkspaceTreeCustomization(ticker);
    const next = saveWorkspaceTreeCustomization(ticker, {
      replacedNodes: {
        ...current.replacedNodes,
        [nodeId]: {
          name: file.name,
          isTemplate: false,
          modified: true,
        },
      },
    });
    setTreeCustomization(next);

    if (file.name.endsWith(".xlsx") || file.name.endsWith(".xls")) {
      try {
        const { persistUploadedExcelToWorkspace } = await import("../workspace/excelParser");
        await persistUploadedExcelToWorkspace(ticker, file);
        setWorkbookReloadKey((k) => k + 1);
      } catch (err) {
        console.error("Failed to parse custom uploaded excel:", err);
      }
    } else {
      await ingestUploadedNonExcelContent(nodeId, file);
    }
  };

  const handleSidebarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase();
    const newId = `${ticker}-upload-${Date.now()}`;
    const kind: NodeKind =
      ext === "xlsx" || ext === "xls"
        ? "workbook"
        : ext === "pdf"
          ? "filing"
          : "doc";

    const newNode: FileTreeNode = {
      id: newId,
      name: file.name,
      kind,
      isCustom: true,
      added: true,
    };

    const current = getWorkspaceTreeCustomization(ticker);
    const next = saveWorkspaceTreeCustomization(ticker, {
      customFiles: [...current.customFiles, newNode],
    });
    setTreeCustomization(next);

    if (kind === "workbook") {
      try {
        const { persistUploadedExcelToWorkspace } = await import("../workspace/excelParser");
        await persistUploadedExcelToWorkspace(ticker, file);
        setWorkbookReloadKey((k) => k + 1);
        setActiveNodeId(newId);
        setSelectedVersion("custom");
        setActiveSubTab("workbook");
      } catch (err) {
        console.error("Failed to parse uploaded excel:", err);
      }
    } else {
      await ingestUploadedNonExcelContent(newId, file);
      setActiveDocument({ id: newId, name: file.name, kind });
      setActiveSubTab("viewer");
    }

    if (uploadInputRef.current) uploadInputRef.current.value = "";
  };

  const handleSaveWorkspaceConfig = (updates: Partial<WorkspaceConfig>) => {
    const saved = saveWorkspaceConfig(ticker, updates);
    setWorkspaceConfig(saved);
    if (
      (activeSubTab === "changelog" && !saved.visibleTabs.changelog) ||
      (activeSubTab === "notes" && !saved.visibleTabs.notes)
    ) {
      setActiveSubTab("workbook");
    }
    setWorkbookReloadKey((k) => k + 1);
  };

  const handleResetWorkspaceDefaults = () => {
    const defaults = resetWorkspaceConfig(ticker);
    const freshTree = resetWorkspaceTreeCustomization(ticker);
    setWorkspaceConfig(defaults);
    setTreeCustomization(freshTree);
    setIsSidebarOpen(defaults.defaultSidebarOpen);
    setActiveSubTab(defaults.defaultSubTab);
    setWorkbookReloadKey((k) => k + 1);
  };

  const visibleSubTabs = SUB_TABS.filter((tab) => {
    if (tab.id === "changelog") return workspaceConfig.visibleTabs.changelog;
    if (tab.id === "notes") return workspaceConfig.visibleTabs.notes;
    return true;
  });

  const activeTemplateMeta =
    SECTOR_TEMPLATE_DEFINITIONS[workspaceConfig.sectorTemplate] ||
    SECTOR_TEMPLATE_DEFINITIONS["3_statement_dcf"];

  const currencyLabel =
    workspaceConfig.currencyUnit === "INR_Lakhs"
      ? "₹ Lakhs"
      : workspaceConfig.currencyUnit === "USD_Mn"
        ? "$ Mn"
        : "₹ Cr";

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Hidden file input for header / sidebar upload */}
      <input
        type="file"
        ref={uploadInputRef}
        onChange={handleSidebarUpload}
        accept=".xlsx,.xls,.pdf,.docx,.doc,.txt,.md,.csv,.json"
        className="hidden"
      />

      {/* Left: file explorer (Collapsible + Resizable, hidden in Focus Mode) */}
      {isSidebarOpen && !isFocusMode && (
        <>
          <WorkspaceFileSidebar
            ticker={ticker}
            companyName={name}
            tree={tree}
            activeNodeId={activeNodeId}
            widthPx={sidebarWidth}
            onSelectNode={handleSelectNode}
            onCompareVersions={() => {
              setActiveNodeId(null);
              setSelectedVersion("compare");
              setActiveSubTab("workbook");
            }}
            onAddNote={() => setActiveSubTab("notes")}
            onUploadFile={() => uploadInputRef.current?.click()}
            onCreateDoc={handleCreateDoc}
            onCreateFolder={handleCreateFolder}
            onReplaceFile={handleReplaceFile}
            onRenameNode={handleRenameNode}
            onDeleteNode={handleDeleteNode}
            onMoveNode={handleMoveNode}
            onDropExternalFiles={handleDropExternalFiles}
            deletedSnapshots={treeCustomization.deletedSnapshots || []}
            onRestoreNode={handleRestoreNode}
          />
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              resizingSidebarRef.current = { startX: e.clientX, startWidth: sidebarWidth };
            }}
            onDoubleClick={() => setSidebarWidth(260)}
            title="Drag to resize Explorer sidebar · Double-click to reset width"
            className="w-1 shrink-0 cursor-col-resize bg-[#2E2B27] hover:bg-indigo-500 transition-colors"
          />
        </>
      )}

      {/* Right: sub-tab content */}
      <div className="flex-1 flex flex-col overflow-hidden bg-[#FAF8F5]">
        {/* Sub-tab bar with Sidebar Toggle (hidden in Excel Focus Mode) */}
        {!isFocusMode && (
          <div className="shrink-0 flex items-center justify-between px-3 pt-1 pb-0 border-b border-[#E3DFD5] bg-white gap-2 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                className="mr-2 p-1 rounded-lg text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA] transition-all cursor-pointer flex items-center gap-1 text-[11px] font-semibold"
                title={isSidebarOpen ? "Collapse sidebar (expand workspace)" : "Show sidebar"}
              >
                {isSidebarOpen ? (
                  <PanelLeftClose className="w-4 h-4 text-[#7A7569]" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4 text-indigo-600" />
                )}
              </button>

              {visibleSubTabs.map((tab) => (
                <button
                  key={tab.id}
                  id={`workspace-subtab-${ticker.toLowerCase()}-${tab.id}`}
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-t-lg border-b-2 transition-all cursor-pointer whitespace-nowrap ${activeSubTab === tab.id
                      ? "border-[#1A1917] text-[#1A1917] bg-[#FAF8F5]"
                      : "border-transparent text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA]"
                    }`}
                >
                  {tab.label}
                  {tab.id === "proposals" && proposalsCount > 0 && (
                    <span className="ml-0.5 inline-flex items-center gap-1 rounded-full bg-blue-100 px-1.5 py-0.25 text-[9px] font-bold text-blue-800 border border-blue-200/80">
                      {proposalsCount}
                    </span>
                  )}
                  {tab.id === "changelog" && changelogCount > 0 && (
                    <span className="ml-0.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.25 text-[9px] font-bold text-amber-800 border border-amber-200/80">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                      {changelogCount}
                    </span>
                  )}
                </button>
              ))}

              {/* Active Document Viewer Tab (shown when a PDF, DOCX, MD, or TXT is opened) */}
              {activeDocument && (
                <button
                  id={`workspace-subtab-${ticker.toLowerCase()}-doc`}
                  onClick={() => setActiveSubTab("viewer")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-t-lg border-b-2 transition-all cursor-pointer whitespace-nowrap ${activeSubTab === "viewer"
                      ? "border-indigo-600 text-indigo-950 bg-[#FAF8F5] font-bold"
                      : "border-transparent text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA]"
                    }`}
                >
                  <FileText className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="truncate max-w-[140px]">{activeDocument.name}</span>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveDocument(null);
                      if (activeSubTab === "viewer") setActiveSubTab("workbook");
                    }}
                    className="ml-1 text-[#8C877D] hover:text-black font-bold text-xs"
                    title="Close Document"
                  >
                    ×
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 pr-1 shrink-0 pb-1">
              <button
                type="button"
                onClick={() => setIsCustomizeOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[#E3DFD5] bg-[#FAF8F5] hover:bg-[#EFECE6] hover:border-[#1A1917] text-[#1A1917] transition-all cursor-pointer whitespace-nowrap"
                title={`Customize model template (${activeTemplateMeta.shortLabel}), units (${currencyLabel}), folders, and layout`}
              >
                <SlidersHorizontal className="w-3 h-3 text-indigo-600" />
                <span className="hidden md:inline">{activeTemplateMeta.shortLabel}</span>
                <span className="text-[10px] font-mono text-[#7A7569] hidden lg:inline">
                  · {currencyLabel}
                </span>
              </button>

              <button
                id={`workspace-copilot-toggle-${ticker.toLowerCase()}`}
                onClick={() => setIsCopilotOpen(!isCopilotOpen)}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer whitespace-nowrap ${isCopilotOpen
                    ? "bg-[#1A1917] text-white border-[#1A1917] shadow-xs"
                    : "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 shadow-2xs"
                  }`}
                title="Toggle AI Research Copilot (⌘J)"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>Copilot</span>
                <kbd className={`text-[10px] font-mono px-1 py-0.2 rounded border ${isCopilotOpen ? "bg-zinc-800 text-zinc-300 border-zinc-700" : "bg-white text-amber-900 border-amber-300"}`}>
                  ⌘J
                </kbd>
              </button>
              <div className="text-[11px] text-[#8C877D] font-mono hidden xl:block whitespace-nowrap">
                {ticker} · {activeSubTab.toUpperCase()}
              </div>
            </div>
          </div>
        )}

        {/* Tab content */}
        <div className="flex-1 flex overflow-hidden">
          {activeSubTab === "workbook" && (
            hasAnyWorkbook ? (
              <WorkbookTab
                ticker={ticker}
                activeNodeId={activeNodeId}
                selectedVersion={selectedVersion}
                selectedCellRef={selectedCellTarget?.cellRef}
                defaultWorkbookMode={workspaceConfig.defaultWorkbookMode}
                workbookReloadKey={workbookReloadKey}
                isFocusMode={isFocusMode}
                onToggleFocusMode={onToggleFocusMode}
                isCopilotOpen={isCopilotOpen}
                onToggleCopilot={() => setIsCopilotOpen((prev) => !prev)}
                onAskAgent={(query) => {
                  handleAskCopilot(query);
                  if (onAskAgent) onAskAgent(query);
                }}
                onAskCopilot={(query) => {
                  handleAskCopilot(query);
                  if (onNavigateToCopilot) onNavigateToCopilot(query);
                }}
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[#FAF8F5] text-center animate-fadeIn">
                <div className="w-14 h-14 rounded-2xl bg-white border border-[#E3DFD5] shadow-xs flex items-center justify-center text-[#8C877D] mb-4">
                  <FileSpreadsheet className="w-7 h-7 text-[#8C877D]" />
                </div>
                <h3 className="text-base font-extrabold text-[#1A1917] mb-1.5">No Financial Model in Workspace</h3>
                <p className="text-xs text-[#7A7569] max-w-sm mb-6 leading-relaxed">
                  You have deleted all financial model workbooks for {name}. Upload a proprietary Excel model (.xlsx) or restore the starter model template.
                </p>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => uploadInputRef.current?.click()}
                    className="flex items-center gap-2 px-4 py-2.5 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-400" />
                    Upload Excel (.xlsx)
                  </button>
                  <button
                    onClick={handleRestoreStarterModel}
                    className="flex items-center gap-2 px-4 py-2.5 bg-white border border-[#E3DFD5] hover:border-[#1A1917] text-[#1A1917] text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#7A7569]" />
                    Restore Starter Model
                  </button>
                </div>
              </div>
            )
          )}
          {activeSubTab === "proposals" && (
            <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden">
              <ModelWorkspaceView
                initialTicker={ticker}
                initialCompanyName={name}
                embedded={true}
              />
            </div>
          )}
          {activeSubTab === "viewer" && activeDocument && (
            <WorkspaceDocumentViewer
              ticker={ticker}
              documentId={activeDocument.id}
              documentName={activeDocument.name}
              customContent={treeCustomization.customDocContents[activeDocument.id]}
              initialEditMode={activeDocument.initialEditMode}
              onSaveContent={handleSaveDocumentContent}
              onClose={() => {
                setActiveDocument(null);
                setActiveSubTab("workbook");
              }}
              onNavigateToCell={(cellRef, sheet) => {
                setSelectedCellTarget({ cellRef, sheet });
                setActiveSubTab("workbook");
              }}
            />
          )}
          {activeSubTab === "changelog" && (
            <ChangeLogTab
              ticker={ticker}
              onJumpToCell={(sheet, coord) => {
                setSelectedCellTarget({ cellRef: coord, sheet });
                setActiveSubTab("workbook");
                setTimeout(() => {
                  window.dispatchEvent(
                    new CustomEvent("equigen:focus-workspace-cell", {
                      detail: { ticker, sheet, coord },
                    })
                  );
                }, 60);
              }}
            />
          )}
          {activeSubTab === "notes" && (
            <NotesTab ticker={ticker} availableQuickTags={workspaceConfig.researchTags} />
          )}
        </div>
      </div>

      {/* Embedded AI Copilot Right Drawer */}
      <WorkspaceCopilotDrawer
        ticker={ticker}
        companyName={name}
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        activeSheet={parseSheetFromNodeId(activeNodeId)}
        activeCellRef={selectedCellTarget?.cellRef}
        pendingPrompt={copilotPrompt}
        onClearPendingPrompt={() => setCopilotPrompt(null)}
        reportData={reportData}
        onUpdateReportData={onUpdateReportData}
      />

      {/* Workspace Customization Modal */}
      <WorkspaceCustomizeModal
        isOpen={isCustomizeOpen}
        ticker={ticker}
        companyName={name}
        config={workspaceConfig}
        existingFolderNames={tree.filter((n) => n.kind === "folder").map((n) => n.name)}
        onClose={() => setIsCustomizeOpen(false)}
        onSaveConfig={handleSaveWorkspaceConfig}
        onCreateFolder={handleCreateFolder}
        onResetWorkspaceDefaults={handleResetWorkspaceDefaults}
      />
    </div>
  );
}

// ─── Top-level WorkspaceView ──────────────────────────────────────────────────

export interface WorkspaceCoverageItem {
  id: string;
  companyName: string;
  reportData?: {
    company?: {
      ticker?: string;
      name?: string;
    };
  } | null;
  status?: string;
}

interface WorkspaceViewProps {
  onOpenNewResearch?: () => void;
  onAskAgent?: (prompt?: string) => void;
  onNavigateToCopilot?: (prompt?: string) => void;
  onOpenReportTab?: () => void;
  onSelectCompany?: (ticker: string, companyName: string) => void;
  onOpenScreener?: () => void;
  initialTicker?: string;
  initialCompanyName?: string;
  coverageHistory?: WorkspaceCoverageItem[];
  reportData?: EquityResearchData | null;
  onUpdateReportData?: (updated: EquityResearchData) => void;
}

export function WorkspaceView({
  onOpenNewResearch,
  onAskAgent,
  onNavigateToCopilot,
  onOpenReportTab,
  onSelectCompany,
  onOpenScreener,
  initialTicker,
  initialCompanyName,
  coverageHistory,
  reportData,
  onUpdateReportData,
}: WorkspaceViewProps) {
  const [activeTabTicker, setActiveTabTicker] = useState<string | null>(initialTicker || null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);

  const handleToggleFocusMode = useCallback((next?: boolean) => {
    setIsFocusMode((prev) => (typeof next === "boolean" ? next : !prev));
  }, []);

  // Derive real coverage tabs dynamically from the Coverage Universe
  const coverageTabs: CompanyTabDef[] = useMemo(() => {
    if (!coverageHistory || coverageHistory.length === 0) return [];
    const seen = new Set<string>();
    const list: CompanyTabDef[] = [];

    coverageHistory.forEach((item) => {
      let ticker = (item.reportData?.company?.ticker || "").trim().toUpperCase();
      if (!ticker || ticker === "TICKER") {
        const raw = (item.companyName || "").trim();
        const lower = raw.toLowerCase();
        if (lower.includes("nestle")) ticker = "NESTLEIND";
        else if (lower.includes("reliance")) ticker = "RELIANCE";
        else if (lower.includes("tata consultancy") || /\btcs\b/i.test(lower)) ticker = "TCS";
        else if (lower.includes("infosys") || /\binfy\b/i.test(lower)) ticker = "INFY";
        else if (lower.includes("bharti") || lower.includes("airtel")) ticker = "BHARTIARTL";
        else if (lower.includes("hdfc")) ticker = "HDFCBANK";
        else if (lower.includes("icici")) ticker = "ICICIBANK";
        else if (lower.includes("state bank") || /\bsbi\b/i.test(lower)) ticker = "SBIN";
        else if (lower.includes("larsen") || lower.includes("toubro")) ticker = "LT";
        else {
          ticker = raw
            .replace(/\b(limited|ltd|pvt|private|corporation|inc|corp|india)\b/gi, "")
            .replace(/[^a-zA-Z0-9]/g, "")
            .toUpperCase()
            .slice(0, 10) || "TICKER";
        }
      }
      if (!seen.has(ticker)) {
        seen.add(ticker);
        list.push({
          ticker,
          name: item.companyName || `${ticker} Ltd.`,
          colorClass: getTickerColor(ticker),
          badge: item.status === "running" ? "Running" : "Coverage",
        });
      }
    });

    return list;
  }, [coverageHistory]);

  const [openTabs, setOpenTabs] = useState<CompanyTabDef[]>(() => {
    if (initialTicker) {
      return [{
        ticker: initialTicker,
        name: initialCompanyName || `${initialTicker} Ltd.`,
        badge: "Active",
        colorClass: getTickerColor(initialTicker),
      }];
    }
    return [];
  });

  const prevInitialTickerRef = useRef<string | null>(initialTicker || null);
  const closedTickersRef = useRef<Set<string>>(new Set());

  // Listen for direct company selection events (e.g. from CoverageSidebar or search)
  useEffect(() => {
    const handleOpenWorkspaceCompany = (e: Event) => {
      const customEvent = e as CustomEvent<{ ticker: string; name?: string }>;
      const { ticker, name } = customEvent.detail || {};
      if (!ticker) return;
      closedTickersRef.current.delete(ticker);
      setOpenTabs((prev) => {
        // Clean out any stale tab that had this same company name under a wrong/mismatched ticker (e.g. LT for Nestle)
        const cleaned = name
          ? prev.filter((t) => t.ticker === ticker || (t.name && t.name.toLowerCase() !== name.toLowerCase()))
          : prev;
        const existing = cleaned.find((t) => t.ticker === ticker);
        if (existing) {
          if (name && existing.name !== name) {
            return cleaned.map((t) => (t.ticker === ticker ? { ...t, name } : t));
          }
          return cleaned;
        }
        const matchingCoverage = coverageTabs.find((t) => t.ticker === ticker);
        return [
          ...cleaned,
          matchingCoverage || {
            ticker,
            name: name || `${ticker} Ltd.`,
            badge: "Active",
            colorClass: getTickerColor(ticker),
          },
        ];
      });
      setActiveTabTicker(ticker);
      prevInitialTickerRef.current = ticker;
    };

    const handleCloseWorkspaceCompany = (e: Event) => {
      const detail = (e as CustomEvent<{ ticker?: string; name?: string }>).detail;
      const targetTicker = detail?.ticker;
      const targetName = detail?.name?.toLowerCase();
      if (!targetTicker && !targetName) return;

      if (targetTicker) {
        closedTickersRef.current.add(targetTicker);
      }

      setOpenTabs((prev) => {
        const remaining = prev.filter(
          (t) =>
            t.ticker !== targetTicker &&
            (!targetName || !t.name || t.name.toLowerCase() !== targetName)
        );
        setActiveTabTicker((curActive) => {
          if (curActive === targetTicker || (targetName && prev.find((p) => p.ticker === curActive)?.name?.toLowerCase() === targetName)) {
            return remaining[0]?.ticker || "";
          }
          return curActive;
        });
        return remaining;
      });
    };

    window.addEventListener("equigen:open-workspace-company", handleOpenWorkspaceCompany);
    window.addEventListener("equigen:close-workspace-company", handleCloseWorkspaceCompany);
    return () => {
      window.removeEventListener("equigen:open-workspace-company", handleOpenWorkspaceCompany);
      window.removeEventListener("equigen:close-workspace-company", handleCloseWorkspaceCompany);
    };
  }, [coverageTabs]);

  // Only open a tab automatically when initialTicker changes to a DIFFERENT company (e.g. user selected from sidebar)
  useEffect(() => {
    if (initialTicker && initialTicker !== prevInitialTickerRef.current) {
      prevInitialTickerRef.current = initialTicker;
      closedTickersRef.current.delete(initialTicker);

      setOpenTabs((prev) => {
        // Clean out any stale tab that had this same company name under a wrong/mismatched ticker
        const cleaned = initialCompanyName
          ? prev.filter((t) => t.ticker === initialTicker || (t.name && t.name.toLowerCase() !== initialCompanyName.toLowerCase()))
          : prev;
        const existing = cleaned.find((t) => t.ticker === initialTicker);
        if (existing) {
          if (initialCompanyName && existing.name !== initialCompanyName) {
            return cleaned.map((t) => (t.ticker === initialTicker ? { ...t, name: initialCompanyName } : t));
          }
          return cleaned;
        }
        const matchingCoverage = coverageTabs.find((t) => t.ticker === initialTicker);
        const newTab: CompanyTabDef = matchingCoverage || {
          ticker: initialTicker,
          name: initialCompanyName || `${initialTicker} Ltd.`,
          badge: "Active",
          colorClass: getTickerColor(initialTicker),
        };
        return [newTab, ...cleaned];
      });
      setActiveTabTicker(initialTicker);
    }
  }, [initialTicker, initialCompanyName, coverageTabs]);

  const openTab = (def: CompanyTabDef) => {
    closedTickersRef.current.delete(def.ticker);
    prevInitialTickerRef.current = def.ticker;
    if (!openTabs.find((t) => t.ticker === def.ticker)) {
      setOpenTabs((prev) => [...prev, def]);
    }
    setActiveTabTicker(def.ticker);
    onSelectCompany?.(def.ticker, def.name);
  };

  const closeTab = (ticker: string) => {
    closedTickersRef.current.add(ticker);
    if (prevInitialTickerRef.current === ticker) {
      prevInitialTickerRef.current = null;
    }
    const next = openTabs.filter((t) => t.ticker !== ticker);
    setOpenTabs(next);
    if (activeTabTicker === ticker) {
      const fallback = next.length > 0 ? next[next.length - 1] : null;
      setActiveTabTicker(fallback ? fallback.ticker : null);
      onSelectCompany?.(fallback ? fallback.ticker : "", fallback ? fallback.name : "");
    }
  };

  const unopenedCoverageTabs = coverageTabs.filter((ct) => !openTabs.some((ot) => ot.ticker === ct.ticker));
  const activeDef = openTabs.find((t) => t.ticker === activeTabTicker) ?? null;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden">
      {/* ── Company Tab Bar (hidden in Focus Mode) ─────────────────────────── */}
      {!isFocusMode && (
        <div className="shrink-0 flex items-center gap-1 px-3 pt-2 pb-0 border-b border-[#E3DFD5] bg-white overflow-x-auto">
          {openTabs.map((tab) => (
            <button
              key={tab.ticker}
              id={`workspace-tab-${tab.ticker.toLowerCase()}`}
              onClick={() => {
                setActiveTabTicker(tab.ticker);
                onSelectCompany?.(tab.ticker, tab.name);
              }}
              className={`group flex items-center gap-2 px-3.5 py-2 rounded-t-lg border border-b-0 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer select-none ${activeTabTicker === tab.ticker
                  ? "bg-[#FAF8F5] border-[#E3DFD5] text-[#1A1917] shadow-xs"
                  : "bg-transparent border-transparent text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA]"
                }`}
            >
              <span className={`w-2 h-2 rounded-full ${tab.colorClass}`} />
              {tab.ticker}
              {tab.badge && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                  {tab.badge}
                </span>
              )}
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => { e.stopPropagation(); closeTab(tab.ticker); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); closeTab(tab.ticker); } }}
                className="ml-0.5 opacity-0 group-hover:opacity-60 hover:!opacity-100 text-[#7A7569] transition-opacity"
                title={`Close ${tab.ticker}`}
              >
                ×
              </span>
            </button>
          ))}

          {/* If there are unopened coverage companies, offer an Open Model picker */}
          {unopenedCoverageTabs.length > 0 ? (
            <div className="relative">
              <button
                onClick={() => setIsPickerOpen(!isPickerOpen)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA] rounded-md transition-all cursor-pointer whitespace-nowrap"
                title="Open another model from your coverage universe"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#8C877D]" />
                <span>Open Model</span>
                <ChevronDown className="w-3 h-3 text-[#A8A296]" />
              </button>
              {isPickerOpen && (
                <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-[#E3DFD5] rounded-xl shadow-lg z-50 py-1.5 animate-fadeIn">
                  <div className="px-3 py-1 text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">
                    Coverage Universe
                  </div>
                  {unopenedCoverageTabs.map((ct) => (
                    <button
                      key={ct.ticker}
                      onClick={() => {
                        openTab(ct);
                        setIsPickerOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-[#FAF8F5] text-xs font-semibold text-[#1A1917] cursor-pointer"
                    >
                      <span className={`w-2 h-2 rounded-full ${ct.colorClass}`} />
                      <span className="font-bold">{ct.ticker}</span>
                      <span className="text-[11px] text-[#7A7569] truncate font-normal">{ct.name}</span>
                    </button>
                  ))}
                  {onOpenNewResearch && (
                    <div className="border-t border-[#E3DFD5] mt-1 pt-1">
                      <button
                        onClick={() => {
                          setIsPickerOpen(false);
                          onOpenNewResearch();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-[#FAF8F5] text-xs font-bold text-[#1A1917] cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        <span>Add New Coverage</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : onOpenNewResearch ? (
            <button
              onClick={onOpenNewResearch}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA] rounded-md transition-all cursor-pointer whitespace-nowrap"
              title="Add a new company to your coverage universe"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Add Coverage</span>
            </button>
          ) : null}
        </div>
      )}

      {/* ── Content ──────────────────────────────────────────────────────── */}
      {activeDef ? (
        <CompanyWorkspace
          key={activeDef.ticker}
          ticker={activeDef.ticker}
          name={activeDef.name}
          isFocusMode={isFocusMode}
          onToggleFocusMode={handleToggleFocusMode}
          onAskAgent={onAskAgent}
          onNavigateToCopilot={onNavigateToCopilot}
          onOpenReportTab={onOpenReportTab}
          reportData={reportData}
          onUpdateReportData={onUpdateReportData}
        />
      ) : (
        /* Empty state */
        <div className="flex-1 flex flex-col items-center justify-center gap-8 p-8">
          <div className="text-center space-y-2 max-w-lg">
            <div className="w-14 h-14 rounded-2xl bg-[#1A1917] text-amber-400 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <LayoutGrid className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-extrabold text-[#1A1917] tracking-tight">Model Workspace</h2>
            <p className="text-sm text-[#7A7569] leading-relaxed">
              Open a company from your coverage universe to view interactive 3-statement models, DCF valuations, and filings.
            </p>
          </div>

          <div className="w-full max-w-md space-y-2">
            <p className="text-[10px] font-bold text-[#8C877D] uppercase tracking-widest mb-3">
              Open from Coverage Universe
            </p>
            {coverageTabs.length > 0 ? (
              coverageTabs.map((tab) => (
                <button
                  key={tab.ticker}
                  id={`workspace-open-${tab.ticker.toLowerCase()}`}
                  onClick={() => openTab(tab)}
                  className="w-full flex items-center gap-3 px-4 py-3 bg-white border border-[#E3DFD5] rounded-xl hover:border-[#1A1917] hover:shadow-sm transition-all text-left cursor-pointer group"
                >
                  <span className="w-8 h-8 rounded-lg bg-[#F4F1EA] border border-[#E3DFD5] flex items-center justify-center">
                    <BarChart3 className="w-4 h-4 text-[#1A1917]" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-[#1A1917] flex items-center gap-2">
                      {tab.ticker}
                      {tab.badge && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                          {tab.badge}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#7A7569] truncate">{tab.name}</div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#B5B0A6] group-hover:text-[#1A1917] transition-colors" />
                </button>
              ))
            ) : (
              <div className="w-full max-w-md p-6 bg-white border border-[#E3DFD5] rounded-2xl text-center space-y-3 shadow-xs">
                <p className="text-xs text-[#7A7569] leading-relaxed">
                  Your coverage universe is currently empty. Use the top navigation or Stock Screener to discover equities and launch autonomous research.
                </p>
                {onOpenScreener && (
                  <button
                    onClick={onOpenScreener}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-amber-400" />
                    <span>Browse Stock Screener</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-white/60" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
