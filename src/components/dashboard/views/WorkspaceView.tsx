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
import { getWorkspaceVersions } from "@/lib/workspace/workspaceManager";
import { getCompanyProfile } from "@/lib/companies/companyRegistry";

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

function getStarterTemplateId(ticker: string): string {
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(`equigen_starter_template_${ticker}`);
      if (saved) return saved;
    } catch (_e) {}
  }
  if (ticker === "HDFCBANK" || ticker === "ICICIBANK" || ticker === "SBIN") {
    return "banking_residual_income";
  }
  return "3_statement_dcf";
}

function buildTree(ticker: string): FileTreeNode[] {
  const versions = getWorkspaceVersions(ticker);
  const templateId = getStarterTemplateId(ticker);

  let modelName = `${ticker}_3Statement_DCF.xlsx`;
  let sheetChildren: FileTreeNode[] = [
    { id: `${ticker}-v1-pl`, name: "P&L", kind: "sheet" },
    { id: `${ticker}-v1-bs`, name: "Balance Sheet", kind: "sheet" },
    { id: `${ticker}-v1-cf`, name: "Cash Flow", kind: "sheet" },
    { id: `${ticker}-v1-ass`, name: "Assumptions", kind: "sheet" },
  ];

  if (templateId === "banking_residual_income") {
    modelName = `${ticker}_Banking_NBFC_Model.xlsx`;
    sheetChildren = [
      { id: `${ticker}-v1-pl`, name: "P&L (NII)", kind: "sheet" },
      { id: `${ticker}-v1-bs`, name: "Balance Sheet", kind: "sheet" },
      { id: `${ticker}-v1-cf`, name: "Asset Quality & Provisions", kind: "sheet" },
      { id: `${ticker}-v1-ass`, name: "Assumptions", kind: "sheet" },
    ];
  } else if (templateId === "fmcg_brand_model") {
    modelName = `${ticker}_FMCG_Brand_Model.xlsx`;
    sheetChildren = [
      { id: `${ticker}-v1-pl`, name: "P&L", kind: "sheet" },
      { id: `${ticker}-v1-bs`, name: "Volume vs Pricing", kind: "sheet" },
      { id: `${ticker}-v1-cf`, name: "Working Capital & OCF", kind: "sheet" },
      { id: `${ticker}-v1-ass`, name: "Assumptions", kind: "sheet" },
    ];
  }

  const modelChildren: FileTreeNode[] = [
    {
      id: `${ticker}-v1`,
      name: modelName,
      kind: "workbook",
      version: "v1",
      versionStatus: "baseline",
      isTemplate: templateId !== "custom_upload",
      children: sheetChildren,
    },
  ];

  // Add all subsequent versions (v2, v3, v4, etc.)
  versions
    .filter((v) => v.versionNumber > 1)
    .forEach((ver) => {
      const vTag = ver.versionTag.toLowerCase();
      modelChildren.push({
        id: `${ticker}-${vTag}`,
        name: ver.fileName || `${ticker}_Model_${vTag}.xlsx`,
        kind: "workbook",
        version: vTag,
        versionStatus: ver.status,
        modified: true,
        children: [
          { id: `${ticker}-${vTag}-pl`, name: "P&L", kind: "sheet", modified: true },
          { id: `${ticker}-${vTag}-bs`, name: "Balance Sheet", kind: "sheet" },
          { id: `${ticker}-${vTag}-cf`, name: "Cash Flow", kind: "sheet", modified: true },
          { id: `${ticker}-${vTag}-ass`, name: "Assumptions", kind: "sheet", modified: true },
        ],
      });
    });

  return [
    {
      id: `${ticker}-models`,
      name: "Models",
      kind: "folder",
      children: modelChildren,
    },
    {
      id: `${ticker}-filings`,
      name: "Filings",
      kind: "folder",
      children: [
        { id: `${ticker}-f1`, name: "Q2FY26_Results.pdf", kind: "filing", updatedAt: "2025-10-15" },
        { id: `${ticker}-f2`, name: "Annual_Report_FY25.pdf", kind: "filing", updatedAt: "2025-06-01" },
      ],
    },
    {
      id: `${ticker}-docs`,
      name: "Research Docs",
      kind: "folder",
      children: [
        { id: `${ticker}-d1`, name: `${ticker}_Thesis_Draft.docx`, kind: "doc" },
        { id: `${ticker}-d2`, name: "Evidence_Pack.pdf", kind: "filing" },
      ],
    },
    {
      id: `${ticker}-notes`,
      name: "Notes",
      kind: "folder",
      children: [
        { id: `${ticker}-n1`, name: "Q2 Concall Notes", kind: "note" },
        { id: `${ticker}-n2`, name: "Mgmt Meeting Oct'25", kind: "note" },
      ],
    },
  ];
}

// ─── Sub-tab types ────────────────────────────────────────────────────────────

type SubTab = "workbook" | "changelog" | "report" | "notes" | "viewer";

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: "workbook", label: "Workbook" },
  { id: "changelog", label: "Change Log" },
  { id: "report", label: "Living Report" },
  { id: "notes", label: "Notes" },
];

function parseVersionFromNodeId(nodeId: string | null): string {
  if (!nodeId) return "diff";
  const match = nodeId.match(/-v(\d+)/i);
  if (match) return `v${match[1]}`;
  return "diff";
}

function parseSheetFromNodeId(nodeId: string | null): string | undefined {
  if (!nodeId) return undefined;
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
  workbookReloadKey,
  onAskAgent,
  onAskCopilot,
}: {
  ticker: string;
  activeNodeId: string | null;
  selectedVersion?: string;
  selectedCellRef?: string;
  workbookReloadKey?: number;
  onAskAgent?: (query: string) => void;
  onAskCopilot?: (query: string) => void;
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
      onAskAgent={onAskAgent}
      onAskCopilot={onAskCopilot}
    />
  );
}

// ─── Change Log sub-tab (SEBI RA Hash-Chained Timeline) ────────────────────────

function ChangeLogTab({ ticker }: { ticker: string }) {
  return <ChangeLogTimeline ticker={ticker} />;
}

// ─── Notes sub-tab (Interactive Researcher Scratchpad) ─────────────────────────

interface NoteEntry {
  id: string;
  title: string;
  date: string;
  content: string;
  tags: string[];
}

function NotesTab({ ticker }: { ticker: string }) {
  const isInfy = ticker === "INFY";
  const [notes, setNotes] = useState<NoteEntry[]>(
    isInfy
      ? [
          {
            id: "n1",
            title: "Q2 Concall Notes",
            date: "Oct 15, 2025",
            content:
              "Management guided for cautious recovery in H2FY26. Attrition stable at 12.9%. Deal wins at $2.4B TCV for the quarter — sequential improvement. Large deal pipeline robust. Margin headwinds from wage hike cycle expected to ease by Q4FY26.",
            tags: ["#concall", "#q2fy26", "#margins"],
          },
          {
            id: "n2",
            title: "Mgmt Meeting Oct '25",
            date: "Oct 20, 2025",
            content:
              "CFO confident on medium-term margin trajectory. AI-led productivity gains being monetised from FY27E. Cloud migration wave still significant backlog. Refer to @Assumptions!B6 for calibrated margin assumption.",
            tags: ["#mgmt-meet", "#margins", "#ai"],
          },
        ]
      : [
          {
            id: "n-default",
            title: `${ticker} Initial Thesis Note`,
            date: "Oct 2025",
            content: `Core research thesis for ${ticker}. Focus on multi-quarter return on equity compounding and balance sheet resilience.`,
            tags: ["#thesis", "#fundamentals"],
          },
        ]
  );

  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);

  const allTags = Array.from(new Set(notes.flatMap((n) => n.tags)));

  const handleAddNote = () => {
    if (!newContent.trim()) return;
    const detectedTags = (newContent.match(/#[a-zA-Z0-9_-]+/g) || ["#thesis"]);
    const newEntry: NoteEntry = {
      id: `note_${Date.now()}`,
      title: newTitle.trim() || `${ticker} Research Note`,
      date: new Date().toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" }),
      content: newContent.trim(),
      tags: detectedTags,
    };
    setNotes((prev) => [newEntry, ...prev]);
    setNewTitle("");
    setNewContent("");
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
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
            className={`text-[9px] font-bold px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
              selectedTagFilter === null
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
              className={`text-[9px] font-bold px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
                selectedTagFilter === tag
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
        {filteredNotes.map((n) => (
          <div key={n.id} className="bg-white border border-[#E3DFD5] rounded-2xl p-4 shadow-xs hover:border-[#1A1917] transition-all group">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-extrabold text-[#1A1917]">{n.title}</span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#8C877D]">{n.date}</span>
                <button
                  onClick={() => handleDeleteNote(n.id)}
                  className="opacity-0 group-hover:opacity-100 text-[#8C877D] hover:text-rose-600 transition-opacity p-0.5 rounded"
                  title="Delete Note"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
            <p className="text-xs text-[#3A3632] leading-relaxed whitespace-pre-wrap">{n.content}</p>
            <div className="flex gap-1.5 mt-2.5">
              {n.tags.map((t) => (
                <span
                  key={t}
                  className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* New note input card */}
      <div className="bg-white border border-dashed border-[#D0CBC0] rounded-2xl p-4 flex flex-col gap-2.5 shadow-2xs">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={`Note Title (e.g. Q2 Concall Takeaways, Thesis Re-calibration)...`}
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
        <div className="flex items-center justify-between pt-1 border-t border-[#F0EDE6]">
          <div className="flex gap-1.5">
            {["#thesis", "#mgmt-meet", "#concall", "#margins"].map((t) => (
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

// ─── Report sub-tab (Living Institutional Research Note) ──────────────────────

function ReportTab({
  ticker,
  onOpenReportTab,
}: {
  ticker: string;
  onOpenReportTab?: () => void;
}) {
  const profile = getCompanyProfile(ticker);
  const fin = profile.financials;
  const upside =
    fin.baselinePrice > 0
      ? (((fin.targetPrice - fin.baselinePrice) / fin.baselinePrice) * 100).toFixed(1)
      : null;

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-[#FAF8F5]">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 bg-white border border-[#E3DFD5] rounded-2xl shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-black px-2 py-0.5 rounded bg-[#1A1917] text-amber-400 font-mono">
              {profile.ticker}
            </span>
            <span className="text-sm font-extrabold text-[#1A1917]">{profile.name}</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              SEBI Compliant
            </span>
          </div>
          <p className="text-xs text-[#7A7569]">
            {profile.sector} · {profile.industry} · BSE Scrip: {profile.bseScripCode} · CIN: {profile.cin}
          </p>
        </div>

        {onOpenReportTab && (
          <button
            onClick={onOpenReportTab}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer whitespace-nowrap self-start md:self-auto"
          >
            <span>Open Publication View</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-amber-400" />
          </button>
        )}
      </div>

      {/* Valuation Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white border border-[#E3DFD5] rounded-xl shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C877D] mb-1">
            Recommendation
          </div>
          <div className="text-lg font-black text-emerald-700">BUY</div>
          <div className="text-[10px] text-[#7A7569] mt-0.5">High Conviction Fundamental</div>
        </div>

        <div className="p-4 bg-white border border-[#E3DFD5] rounded-xl shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C877D] mb-1">
            Target Price
          </div>
          <div className="text-lg font-black text-[#1A1917]">₹{fin.targetPrice.toLocaleString("en-IN")}</div>
          <div className="text-[10px] text-emerald-600 font-bold mt-0.5">
            {upside ? `+${upside}% Implied Upside` : "Fundamental DCF"}
          </div>
        </div>

        <div className="p-4 bg-white border border-[#E3DFD5] rounded-xl shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C877D] mb-1">
            Current Market Price (CMP)
          </div>
          <div className="text-lg font-black text-[#1A1917]">₹{fin.baselinePrice.toLocaleString("en-IN")}</div>
          <div className="text-[10px] text-[#7A7569] mt-0.5">BSE / NSE Live Baseline</div>
        </div>

        <div className="p-4 bg-white border border-[#E3DFD5] rounded-xl shadow-2xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C877D] mb-1">
            Operating Margin
          </div>
          <div className="text-lg font-black text-indigo-700">{fin.operatingMarginPct}%</div>
          <div className="text-[10px] text-[#7A7569] mt-0.5">Period: {fin.period}</div>
        </div>
      </div>

      {/* Executive Concall Quotes & Management Guidance */}
      <div className="p-5 bg-white border border-[#E3DFD5] rounded-2xl shadow-xs space-y-3">
        <div className="text-xs font-black uppercase text-[#1A1917] tracking-wider flex items-center gap-2">
          <FileText className="w-4 h-4 text-amber-500" />
          <span>Management Commentary & Concall Guidance</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl space-y-1.5">
            <div className="text-[11px] font-bold text-[#1A1917]">
              {profile.ceoName} · <span className="text-[#7A7569] font-medium">{profile.ceoTitle}</span>
            </div>
            <p className="text-xs text-[#59554A] italic leading-relaxed">
              &ldquo;{profile.managementQuote.ceoQuote}&rdquo;
            </p>
          </div>
          <div className="p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl space-y-1.5">
            <div className="text-[11px] font-bold text-[#1A1917]">
              {profile.cfoName} · <span className="text-[#7A7569] font-medium">Chief Financial Officer</span>
            </div>
            <p className="text-xs text-[#59554A] italic leading-relaxed">
              &ldquo;{profile.managementQuote.cfoQuote}&rdquo;
            </p>
          </div>
        </div>
      </div>

      {/* Key Drivers & Forecast Bridge */}
      <div className="p-5 bg-white border border-[#E3DFD5] rounded-2xl shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-xs font-black uppercase text-[#1A1917] tracking-wider flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-600" />
            <span>Key Valuation Drivers & Assumptions Bridge</span>
          </div>
          <span className="text-[10px] text-[#8C877D] font-mono">Linked to Active Model</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3DFD5] text-[#8C877D] text-[10px] font-bold uppercase tracking-wider">
                <th className="py-2.5 px-3">Driver Metric</th>
                <th className="py-2.5 px-3">Workbook Cell</th>
                <th className="py-2.5 px-3">Sheet</th>
                <th className="py-2.5 px-3 text-right">Baseline Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFEA]">
              {profile.keyDrivers.map((driver) => (
                <tr key={driver.metric} className="hover:bg-[#FAF8F5] transition-colors">
                  <td className="py-2.5 px-3 font-semibold text-[#1A1917]">{driver.metric}</td>
                  <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">{driver.cellRef}</td>
                  <td className="py-2.5 px-3 text-[#7A7569]">{driver.sheet}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1A1917]">
                    {driver.baseline}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Company workspace (sidebar + sub-tabs) ───────────────────────────────────

function CompanyWorkspace({
  ticker,
  name,
  onAskAgent,
  onNavigateToCopilot,
  onOpenReportTab,
}: {
  ticker: string;
  name: string;
  onAskAgent?: (prompt?: string) => void;
  onNavigateToCopilot?: (prompt?: string) => void;
  onOpenReportTab?: () => void;
}) {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>("workbook");
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<string>("diff");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [workbookReloadKey, setWorkbookReloadKey] = useState(0);
  const [activeDocument, setActiveDocument] = useState<{
    id: string;
    name: string;
    kind: "filing" | "doc";
  } | null>(null);
  const [selectedCellTarget, setSelectedCellTarget] = useState<{ cellRef: string; sheet?: string } | null>(null);
  const [customFiles, setCustomFiles] = useState<FileTreeNode[]>([]);
  const [customFolders, setCustomFolders] = useState<FileTreeNode[]>([]);
  const [replacedNodes, setReplacedNodes] = useState<Record<string, { name: string; isTemplate: boolean; modified: boolean }>>({});
  const [deletedNodeIds, setDeletedNodeIds] = useState<Set<string>>(new Set());
  const [movedNodeMap, setMovedNodeMap] = useState<Record<string, string>>({});
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Embedded Copilot Drawer state
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [copilotPrompt, setCopilotPrompt] = useState<string | null>(null);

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

  const baseTree = useMemo(() => buildTree(ticker), [ticker, workbookReloadKey]);

  useEffect(() => {
    const handleWorkspaceUpdate = (e: Event) => {
      const custom = e as CustomEvent<{ ticker: string }>;
      if (!custom.detail || custom.detail.ticker.toUpperCase() === ticker.toUpperCase()) {
        setWorkbookReloadKey((k) => k + 1);
      }
    };
    window.addEventListener("equigen:workspace-updated", handleWorkspaceUpdate);
    window.addEventListener("storage", handleWorkspaceUpdate);
    return () => {
      window.removeEventListener("equigen:workspace-updated", handleWorkspaceUpdate);
      window.removeEventListener("storage", handleWorkspaceUpdate);
    };
  }, [ticker]);

  // Dynamically merge replacements, custom files, moves, and custom folders into file tree
  const tree = useMemo(() => {
    const mapNode = (node: FileTreeNode): FileTreeNode | null => {
      if (deletedNodeIds.has(node.id)) return null;

      let current = { ...node };
      if (replacedNodes[node.id]) {
        current = {
          ...current,
          name: replacedNodes[node.id].name,
          isTemplate: replacedNodes[node.id].isTemplate,
          modified: replacedNodes[node.id].modified,
        };
      }

      if (current.children) {
        current.children = current.children
          .map(mapNode)
          .filter((n): n is FileTreeNode => n !== null);
      }
      return current;
    };

    // 1. Process base tree with deletions & replacements
    const mappedBase = baseTree
      .map(mapNode)
      .filter((n): n is FileTreeNode => n !== null);

    // 2. Gather all non-folder file items from baseTree and customFiles
    const allFilesMap: Record<string, FileTreeNode> = {};
    const collectFiles = (nodes: FileTreeNode[]) => {
      nodes.forEach((n) => {
        if (n.kind !== "folder") {
          allFilesMap[n.id] = n;
        } else if (n.children) {
          collectFiles(n.children);
        }
      });
    };
    collectFiles(mappedBase);
    collectFiles(customFiles.filter((f) => !deletedNodeIds.has(f.id)));

    // 3. Prepare folders list
    const folderList: FileTreeNode[] = mappedBase.map((f) => ({
      ...f,
      children: (f.children || []).filter((child) => !movedNodeMap[child.id]),
    }));

    const visibleCustomFolders = customFolders
      .filter((f) => !deletedNodeIds.has(f.id))
      .map((cf) => ({
        ...cf,
        children: [...(cf.children || [])],
      }));

    const allFolders = [...folderList, ...visibleCustomFolders];

    // 4. Attach unmapped custom files to their natural folder
    customFiles
      .filter((f) => !deletedNodeIds.has(f.id) && !movedNodeMap[f.id])
      .forEach((cf) => {
        let dest = allFolders.find((folder) => {
          if (folder.id.endsWith("-filings") && cf.kind === "filing") return true;
          if (folder.id.endsWith("-docs") && cf.kind === "doc") return true;
          if (folder.id.endsWith("-models") && cf.kind === "workbook") return true;
          return false;
        });
        if (!dest && allFolders.length > 0) dest = allFolders[0];
        if (dest) {
          dest.children = dest.children || [];
          dest.children.push(cf);
        }
      });

    // 5. Place any moved nodes into their target folder
    Object.entries(movedNodeMap).forEach(([nodeId, targetFolderId]) => {
      const targetFolder = allFolders.find((f) => f.id === targetFolderId);
      const nodeToMove = allFilesMap[nodeId];
      if (targetFolder && nodeToMove && !deletedNodeIds.has(nodeId)) {
        targetFolder.children = targetFolder.children || [];
        if (!targetFolder.children.some((c) => c.id === nodeId)) {
          targetFolder.children.push(nodeToMove);
        }
      }
    });

    return allFolders;
  }, [baseTree, customFiles, customFolders, replacedNodes, deletedNodeIds, movedNodeMap]);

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
    setDeletedNodeIds((prev) => {
      const next = new Set(prev);
      baseTree.forEach((n) => {
        if (n.kind === "workbook") next.delete(n.id);
        n.children?.forEach((c) => {
          if (c.kind === "workbook") next.delete(c.id);
        });
      });
      return next;
    });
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
        setSelectedVersion(vMatch ? `v${vMatch[1]}` : "diff");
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
    setCustomFolders((prev) => [...prev, newFolderNode]);
  };

  const handleDeleteNode = (nodeId: string) => {
    setDeletedNodeIds((prev) => new Set([...prev, nodeId]));
    setCustomFiles((prev) => prev.filter((f) => f.id !== nodeId));
    setCustomFolders((prev) => prev.filter((f) => f.id !== nodeId));
    if (activeNodeId === nodeId) {
      setActiveNodeId(null);
    }
    if (activeDocument && activeDocument.id === nodeId) {
      setActiveDocument(null);
      setActiveSubTab("workbook");
    }
  };

  const handleMoveNode = (sourceNodeId: string, targetFolderId: string) => {
    setMovedNodeMap((prev) => ({
      ...prev,
      [sourceNodeId]: targetFolderId,
    }));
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
          : ext === "docx" || ext === "doc"
          ? "doc"
          : "filing";

      const newNode: FileTreeNode = {
        id: newId,
        name: file.name,
        kind,
        isCustom: true,
        added: true,
      };

      setCustomFiles((prev) => [...prev, newNode]);
      setMovedNodeMap((prev) => ({ ...prev, [newId]: targetFolderId }));
    }
  };

  const handleReplaceFile = async (nodeId: string, file: File) => {
    setReplacedNodes((prev) => ({
      ...prev,
      [nodeId]: {
        name: file.name,
        isTemplate: false,
        modified: true,
      },
    }));

    if (file.name.endsWith(".xlsx") || file.name.endsWith(".xls")) {
      try {
        const { parseExcelFileToSheets } = await import("../workspace/excelParser");
        const parsed = await parseExcelFileToSheets(file);
        if (typeof window !== "undefined") {
          localStorage.setItem(`equigen_excel_grid_${ticker}`, JSON.stringify(parsed));
          localStorage.setItem(`equigen_starter_template_${ticker}`, "custom_upload");
        }
        setWorkbookReloadKey((k) => k + 1);
      } catch (err) {
        console.error("Failed to parse custom uploaded excel:", err);
      }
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
        : ext === "docx" || ext === "doc"
        ? "doc"
        : "filing";

    const newNode: FileTreeNode = {
      id: newId,
      name: file.name,
      kind,
      isCustom: true,
      added: true,
    };

    setCustomFiles((prev) => [...prev, newNode]);

    if (kind === "workbook") {
      try {
        const { parseExcelFileToSheets } = await import("../workspace/excelParser");
        const parsed = await parseExcelFileToSheets(file);
        if (typeof window !== "undefined") {
          localStorage.setItem(`equigen_excel_grid_${ticker}`, JSON.stringify(parsed));
          localStorage.setItem(`equigen_starter_template_${ticker}`, "custom_upload");
        }
        setWorkbookReloadKey((k) => k + 1);
        setActiveNodeId(newId);
        setActiveSubTab("workbook");
      } catch (err) {
        console.error("Failed to parse uploaded excel:", err);
      }
    } else if (kind === "filing" || kind === "doc") {
      setActiveDocument({ id: newId, name: file.name, kind });
      setActiveSubTab("viewer");
    }

    if (uploadInputRef.current) uploadInputRef.current.value = "";
  };

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Hidden file input for header / sidebar upload */}
      <input
        type="file"
        ref={uploadInputRef}
        onChange={handleSidebarUpload}
        accept=".xlsx,.xls,.pdf,.docx,.doc"
        className="hidden"
      />

      {/* Left: file explorer (Collapsible) */}
      {isSidebarOpen && (
        <WorkspaceFileSidebar
          ticker={ticker}
          companyName={name}
          tree={tree}
          activeNodeId={activeNodeId}
          onSelectNode={handleSelectNode}
          onCompareVersions={() => {
            setActiveNodeId(null);
            setSelectedVersion("diff");
            setActiveSubTab("workbook");
          }}
          onAddNote={() => setActiveSubTab("notes")}
          onUploadFile={() => uploadInputRef.current?.click()}
          onCreateFolder={handleCreateFolder}
          onReplaceFile={handleReplaceFile}
          onDeleteNode={handleDeleteNode}
          onMoveNode={handleMoveNode}
          onDropExternalFiles={handleDropExternalFiles}
        />
      )}

      {/* Right: sub-tab content */}
      <div className="flex-1 flex flex-col overflow-hidden bg-[#FAF8F5]">
        {/* Sub-tab bar with Sidebar Toggle */}
        <div className="shrink-0 flex items-center justify-between px-3 pt-2 pb-0 border-b border-[#E3DFD5] bg-white">
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="mr-2 p-1.5 rounded-lg text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA] transition-all cursor-pointer flex items-center gap-1 text-[11px] font-semibold"
              title={isSidebarOpen ? "Collapse sidebar (expand workspace)" : "Show sidebar"}
            >
              {isSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4 text-[#7A7569]" />
              ) : (
                <PanelLeftOpen className="w-4 h-4 text-indigo-600" />
              )}
            </button>

            {SUB_TABS.map((tab) => (
              <button
                key={tab.id}
                id={`workspace-subtab-${ticker.toLowerCase()}-${tab.id}`}
                onClick={() => setActiveSubTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-t-lg border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeSubTab === tab.id
                    ? "border-[#1A1917] text-[#1A1917] bg-[#FAF8F5]"
                    : "border-transparent text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA]"
                }`}
              >
                {tab.label}
                {tab.id === "changelog" && ticker === "INFY" && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                )}
              </button>
            ))}

            {/* Active Document Viewer Tab (shown when a PDF or DOCX is opened) */}
            {activeDocument && (
              <button
                id={`workspace-subtab-${ticker.toLowerCase()}-doc`}
                onClick={() => setActiveSubTab("viewer")}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-t-lg border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeSubTab === "viewer"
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

          <div className="flex items-center gap-2 pr-2">
            <button
              id={`workspace-copilot-toggle-${ticker.toLowerCase()}`}
              onClick={() => setIsCopilotOpen(!isCopilotOpen)}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                isCopilotOpen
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
            <div className="text-[11px] text-[#8C877D] font-mono hidden sm:block">
              {ticker} · {activeSubTab.toUpperCase()}
            </div>
          </div>
        </div>

        {/* Tab content */}
        <div className="flex-1 flex overflow-hidden">
          {activeSubTab === "workbook" && (
            hasAnyWorkbook ? (
              <WorkbookTab
                ticker={ticker}
                activeNodeId={activeNodeId}
                selectedVersion={selectedVersion}
                selectedCellRef={selectedCellTarget?.cellRef}
                workbookReloadKey={workbookReloadKey}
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
          {activeSubTab === "viewer" && activeDocument && (
            <WorkspaceDocumentViewer
              ticker={ticker}
              documentId={activeDocument.id}
              documentName={activeDocument.name}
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
          {activeSubTab === "changelog" && <ChangeLogTab ticker={ticker} />}
          {activeSubTab === "report" && <ReportTab ticker={ticker} onOpenReportTab={onOpenReportTab} />}
          {activeSubTab === "notes" && <NotesTab ticker={ticker} />}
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
}

export function WorkspaceView({
  onOpenNewResearch: _onOpenNewResearch,
  onAskAgent,
  onNavigateToCopilot,
  onOpenReportTab,
  onSelectCompany,
  onOpenScreener,
  initialTicker,
  initialCompanyName,
  coverageHistory,
}: WorkspaceViewProps) {
  const [activeTabTicker, setActiveTabTicker] = useState<string | null>(initialTicker || null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  // Derive real coverage tabs dynamically from the Coverage Universe
  const coverageTabs: CompanyTabDef[] = useMemo(() => {
    if (!coverageHistory || coverageHistory.length === 0) return [];
    const seen = new Set<string>();
    const list: CompanyTabDef[] = [];

    coverageHistory.forEach((item) => {
      const rawTicker = (item.reportData?.company?.ticker || item.companyName || "").trim().toUpperCase();
      const ticker = rawTicker.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10) || "TICKER";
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

  // Only open a tab automatically when initialTicker changes to a DIFFERENT company (e.g. user selected from sidebar)
  useEffect(() => {
    if (initialTicker && initialTicker !== prevInitialTickerRef.current) {
      prevInitialTickerRef.current = initialTicker;
      closedTickersRef.current.delete(initialTicker);

      setOpenTabs((prev) => {
        const existing = prev.find((t) => t.ticker === initialTicker);
        if (existing) return prev;
        const matchingCoverage = coverageTabs.find((t) => t.ticker === initialTicker);
        const newTab: CompanyTabDef = matchingCoverage || {
          ticker: initialTicker,
          name: initialCompanyName || `${initialTicker} Ltd.`,
          badge: "Active",
          colorClass: getTickerColor(initialTicker),
        };
        return [newTab, ...prev];
      });
      setActiveTabTicker(initialTicker);
    }
  }, [initialTicker, initialCompanyName, coverageTabs]);

  const openTab = (def: CompanyTabDef) => {
    closedTickersRef.current.delete(def.ticker);
    if (!openTabs.find((t) => t.ticker === def.ticker)) {
      setOpenTabs((prev) => [...prev, def]);
    }
    setActiveTabTicker(def.ticker);
    onSelectCompany?.(def.ticker, def.name);
  };

  const closeTab = (ticker: string) => {
    closedTickersRef.current.add(ticker);
    const next = openTabs.filter((t) => t.ticker !== ticker);
    setOpenTabs(next);
    if (activeTabTicker === ticker) {
      const fallback = next.length > 0 ? next[next.length - 1] : null;
      setActiveTabTicker(fallback ? fallback.ticker : null);
      if (fallback) {
        onSelectCompany?.(fallback.ticker, fallback.name);
      }
    }
  };

  const unopenedCoverageTabs = coverageTabs.filter((ct) => !openTabs.some((ot) => ot.ticker === ct.ticker));
  const activeDef = openTabs.find((t) => t.ticker === activeTabTicker) ?? null;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden">
      {/* ── Company Tab Bar ────────────────────────────────────────────── */}
      <div className="shrink-0 flex items-center gap-1 px-3 pt-2 pb-0 border-b border-[#E3DFD5] bg-white overflow-x-auto">
        {openTabs.map((tab) => (
          <button
            key={tab.ticker}
            id={`workspace-tab-${tab.ticker.toLowerCase()}`}
            onClick={() => {
              setActiveTabTicker(tab.ticker);
              onSelectCompany?.(tab.ticker, tab.name);
            }}
            className={`group flex items-center gap-2 px-3.5 py-2 rounded-t-lg border border-b-0 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer select-none ${
              activeTabTicker === tab.ticker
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
        {unopenedCoverageTabs.length > 0 && (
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
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Content ──────────────────────────────────────────────────────── */}
      {activeDef ? (
        <CompanyWorkspace
          key={activeDef.ticker}
          ticker={activeDef.ticker}
          name={activeDef.name}
          onAskAgent={onAskAgent}
          onNavigateToCopilot={onNavigateToCopilot}
          onOpenReportTab={onOpenReportTab}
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
