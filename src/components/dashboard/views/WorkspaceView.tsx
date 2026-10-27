"use client";

import React, { useState } from "react";
import {
  LayoutGrid,
  PlusCircle,
  Sparkles,
  BarChart3,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Activity,
  Clock,
  AlertTriangle,
  FileSpreadsheet,
  GitCommit,
  ArrowUpRight,
} from "lucide-react";
import {
  WorkspaceFileSidebar,
  type FileTreeNode,
} from "../workspace/WorkspaceFileSidebar";

// ─── Sample data ──────────────────────────────────────────────────────────────

interface CompanyTabDef {
  ticker: string;
  name: string;
  colorClass: string;
  badge?: string;
}

const SAMPLE_TABS: CompanyTabDef[] = [
  { ticker: "INFY", name: "Infosys Limited", colorClass: "bg-indigo-500", badge: "Q2 Update" },
  { ticker: "HDFCBANK", name: "HDFC Bank Limited", colorClass: "bg-emerald-500" },
  { ticker: "RELIANCE", name: "Reliance Industries Limited", colorClass: "bg-amber-500" },
];

function buildTree(ticker: string): FileTreeNode[] {
  const hasUpdate = ticker === "INFY";
  return [
    {
      id: `${ticker}-models`,
      name: "Models",
      kind: "folder",
      children: [
        {
          id: `${ticker}-v1`,
          name: `${ticker}_Model_v1.xlsx`,
          kind: "workbook",
          version: "v1",
          children: [
            { id: `${ticker}-v1-pl`, name: "P&L", kind: "sheet" },
            { id: `${ticker}-v1-bs`, name: "Balance Sheet", kind: "sheet" },
            { id: `${ticker}-v1-cf`, name: "Cash Flow", kind: "sheet" },
            { id: `${ticker}-v1-ass`, name: "Assumptions", kind: "sheet" },
          ],
        },
        ...(hasUpdate
          ? [
              {
                id: `${ticker}-v2`,
                name: `${ticker}_Model_v2.xlsx`,
                kind: "workbook" as const,
                version: "v2",
                modified: true,
                children: [
                  { id: `${ticker}-v2-pl`, name: "P&L", kind: "sheet" as const, modified: true },
                  { id: `${ticker}-v2-bs`, name: "Balance Sheet", kind: "sheet" as const },
                  { id: `${ticker}-v2-cf`, name: "Cash Flow", kind: "sheet" as const, modified: true },
                  { id: `${ticker}-v2-ass`, name: "Assumptions", kind: "sheet" as const, modified: true },
                ],
              },
            ]
          : []),
      ],
    },
    {
      id: `${ticker}-filings`,
      name: "Filings",
      kind: "folder",
      children: hasUpdate
        ? [
            { id: `${ticker}-f1`, name: "Q2FY26_Results.pdf", kind: "filing", updatedAt: "2025-10-15" },
            { id: `${ticker}-f2`, name: "Annual_Report_FY25.pdf", kind: "filing", updatedAt: "2025-06-01" },
          ]
        : [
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
      children: hasUpdate
        ? [
            { id: `${ticker}-n1`, name: "Q2 Concall Notes", kind: "note" },
            { id: `${ticker}-n2`, name: "Mgmt Meeting Oct'25", kind: "note" },
          ]
        : [
            { id: `${ticker}-n1`, name: "Initial Thesis Notes", kind: "note" },
          ],
    },
  ];
}

// ─── Sub-tab types ────────────────────────────────────────────────────────────

type SubTab = "overview" | "workbook" | "changelog" | "report" | "notes";

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "workbook", label: "Workbook" },
  { id: "changelog", label: "Change Log" },
  { id: "report", label: "Report" },
  { id: "notes", label: "Notes" },
];

// ─── Overview sub-tab ─────────────────────────────────────────────────────────

function OverviewTab({ ticker }: { ticker: string }) {
  const isInfy = ticker === "INFY";
  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5">
      {/* Valuation card */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: "CMP", value: isInfy ? "₹1,450" : "₹1,682", sub: "NSE", icon: Activity, color: "text-[#1A1917]" },
          { label: "Target Price", value: isInfy ? "₹1,680" : "₹2,050", sub: "+15.9%", icon: TrendingUp, color: "text-emerald-600" },
          { label: "Upside", value: isInfy ? "+15.9%" : "+21.9%", sub: "to TP", icon: ArrowUpRight, color: "text-emerald-600" },
          { label: "Rating", value: isInfy ? "BUY" : "BUY", sub: "SEBI RA View", icon: BarChart3, color: "text-indigo-600" },
        ].map(({ label, value, sub, icon: Icon, color }) => (
          <div key={label} className="bg-white border border-[#E3DFD5] rounded-2xl p-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">{label}</span>
              <Icon className={`w-3.5 h-3.5 ${color}`} />
            </div>
            <div className={`text-lg font-extrabold ${color} tracking-tight`}>{value}</div>
            <div className="text-[10px] text-[#8C877D]">{sub}</div>
          </div>
        ))}
      </div>

      {/* Key drivers table */}
      <div className="bg-white border border-[#E3DFD5] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#F0EDE6] flex items-center justify-between">
          <span className="text-xs font-extrabold text-[#1A1917]">Key Financial Drivers</span>
          <span className="text-[10px] text-[#8C877D]">₹ Crore</span>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#F0EDE6]">
              {["Metric", "FY24A", "FY25A", "FY26E", "FY27E"].map((h) => (
                <th key={h} className="px-4 py-2 text-left font-bold text-[#8C877D] text-[10px] uppercase tracking-wider">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(isInfy
              ? [
                  ["Revenue", "1,53,670", "1,61,000", "1,58,000", "1,74,200"],
                  ["EBITDA Margin", "24.8%", "26.5%", "26.1%", "27.0%"],
                  ["PAT", "22,110", "24,100", "23,400", "26,800"],
                  ["EPS", "52.4", "57.1", "55.5", "63.5"],
                ]
              : [
                  ["Net Interest Income", "85,380", "1,01,920", "1,17,200", "1,32,800"],
                  ["NIM", "3.40%", "3.55%", "3.62%", "3.68%"],
                  ["PAT", "44,110", "60,810", "70,200", "81,400"],
                  ["EPS", "57.8", "79.6", "91.8", "106.5"],
                ]
            ).map(([metric, ...vals]) => (
              <tr key={metric} className="border-b border-[#FAF8F5] hover:bg-[#FAF8F5] transition-colors">
                <td className="px-4 py-2.5 font-semibold text-[#1A1917]">{metric}</td>
                {vals.map((v, i) => (
                  <td
                    key={i}
                    className={`px-4 py-2.5 font-mono tabular-nums ${
                      i >= 2 ? "text-indigo-700 font-bold" : "text-[#3A3632]"
                    }`}
                  >
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Status row */}
      <div className="grid grid-cols-2 gap-3">
        {/* Last update */}
        <div className="bg-white border border-[#E3DFD5] rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-[#8C877D]" />
            <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">Last Model Update</span>
          </div>
          {isInfy ? (
            <>
              <div className="text-xs font-bold text-[#1A1917]">Oct 25, 2025 — Q2FY26 Results</div>
              <div className="text-[11px] text-[#7A7569]">3 cells changed · AI Proposed · Analyst Committed</div>
              <div className="flex items-center gap-1.5 mt-1">
                <TrendingDown className="w-3 h-3 text-rose-500" />
                <span className="text-[11px] text-rose-600 font-semibold">Revenue –4.0%, EBITDA –140bps</span>
              </div>
            </>
          ) : (
            <>
              <div className="text-xs font-bold text-[#1A1917]">Jun 12, 2025 — Q4FY25 Results</div>
              <div className="text-[11px] text-[#7A7569]">5 cells changed · Manual update</div>
            </>
          )}
        </div>

        {/* Latest event trigger */}
        <div className="bg-white border border-[#E3DFD5] rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">Latest Trigger</span>
          </div>
          {isInfy ? (
            <>
              <div className="text-xs font-bold text-[#1A1917]">Q2FY26 Results — BSE Filing</div>
              <div className="text-[11px] text-[#7A7569]">Filed Oct 15, 2025 · 10 days ago</div>
              <button className="mt-1 flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer">
                <FileSpreadsheet className="w-3 h-3" />
                Update Model from Filing
              </button>
            </>
          ) : (
            <>
              <div className="text-xs font-bold text-[#1A1917]">Q1FY26 Results — BSE Filing</div>
              <div className="text-[11px] text-[#7A7569]">Filed Jul 19, 2025 · 3 months ago</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Workbook sub-tab (stub — P3 will build the full diff viewer) ─────────────

function WorkbookTab({ ticker, activeNodeId }: { ticker: string; activeNodeId: string | null }) {
  return (
    <div className="flex-1 flex items-center justify-center bg-[#FAF8F5] p-6">
      <div className="text-center max-w-sm space-y-3 bg-white border border-[#E3DFD5] rounded-3xl p-8 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center mx-auto">
          <FileSpreadsheet className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-extrabold text-[#1A1917]">Workbook Diff Viewer</h3>
        <p className="text-xs text-[#7A7569] leading-relaxed">
          {activeNodeId
            ? `Showing: ${activeNodeId.split("-").slice(1).join(" › ")}`
            : `Select a sheet from the sidebar to open it in the workbook viewer.`}
          <br />
          <span className="text-violet-600 font-semibold">Side-by-side v1 ↔ v2 diff</span> with
          cell value + formula toggle — building in Phase 3.
        </p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <span className="text-[10px] bg-[#F4F1EA] border border-[#E3DFD5] px-2.5 py-1.5 rounded-lg text-[#7A7569] font-medium">
            {ticker}_Model_v1.xlsx
          </span>
          <span className="text-[#B5B0A6] text-xs">↔</span>
          <span className="text-[10px] bg-violet-50 border border-violet-200 px-2.5 py-1.5 rounded-lg text-violet-700 font-medium">
            {ticker}_Model_v2.xlsx
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Change Log sub-tab stub ──────────────────────────────────────────────────

function ChangeLogTab({ ticker }: { ticker: string }) {
  const isInfy = ticker === "INFY";
  const events = isInfy
    ? [
        {
          id: "cl1",
          date: "Oct 25, 2025",
          label: "Q2FY26 Results Update",
          trigger: "BSE Filing (Q2FY26 Results)",
          method: "AI Proposed → Analyst Reviewed → Committed",
          changes: [
            { cell: "Rev FY26E", from: "1,64,500", to: "1,58,000", delta: "–4.0%", reason: "Revenue miss vs street est." },
            { cell: "EBITDA Margin", from: "27.5%", to: "26.1%", delta: "–140bps", reason: "Op. deleverage on lower rev" },
            { cell: "PAT FY26E", from: "24,200", to: "23,400", delta: "–3.3%", reason: "Follows lower revenue" },
          ],
        },
        {
          id: "cl2",
          date: "Jul 15, 2025",
          label: "Q1FY26 Results Update",
          trigger: "Manual Upload (analyst)",
          method: "Manual",
          changes: [
            { cell: "Rev FY26E", from: "1,60,000", to: "1,64,500", delta: "+2.8%", reason: "Slight beat on IT services" },
          ],
        },
      ]
    : [];

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-4">
      {events.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
          <GitCommit className="w-8 h-8 text-[#B5B0A6]" />
          <p className="text-sm font-bold text-[#1A1917]">No Changes Yet</p>
          <p className="text-xs text-[#7A7569]">Model changes will appear here as an immutable, hash-chained audit trail.</p>
        </div>
      ) : (
        events.map((ev) => (
          <div key={ev.id} className="bg-white border border-[#E3DFD5] rounded-2xl overflow-hidden">
            {/* Event header */}
            <div className="px-4 py-3 border-b border-[#F0EDE6] flex items-start gap-3">
              <div className="w-2 h-2 rounded-full bg-indigo-500 mt-1 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-extrabold text-[#1A1917]">{ev.date} — {ev.label}</div>
                <div className="text-[10px] text-[#7A7569] mt-0.5">Trigger: {ev.trigger}</div>
                <div className="text-[10px] text-[#7A7569]">By: {ev.method}</div>
              </div>
            </div>

            {/* Changed cells table */}
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#FAF8F5]">
                  {["Cell", "Before", "After", "Δ", "Reason"].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ev.changes.map((ch) => (
                  <tr key={ch.cell} className="border-b border-[#FAF8F5] last:border-0 hover:bg-[#FAF8F5] transition-colors">
                    <td className="px-4 py-2.5 font-semibold text-[#1A1917]">{ch.cell}</td>
                    <td className="px-4 py-2.5 font-mono text-[#6B6560] tabular-nums">{ch.from}</td>
                    <td className="px-4 py-2.5 font-mono font-bold text-[#1A1917] tabular-nums">{ch.to}</td>
                    <td className={`px-4 py-2.5 font-mono font-bold tabular-nums ${ch.delta.startsWith("–") || ch.delta.startsWith("-") ? "text-rose-600" : "text-emerald-600"}`}>
                      {ch.delta}
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-[#7A7569]">{ch.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))
      )}
    </div>
  );
}

// ─── Notes sub-tab stub ───────────────────────────────────────────────────────

function NotesTab({ ticker }: { ticker: string }) {
  const isInfy = ticker === "INFY";
  return (
    <div className="flex-1 flex flex-col p-5 gap-4 overflow-y-auto">
      {isInfy && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E3DFD5] rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-extrabold text-[#1A1917]">Q2 Concall Notes</span>
              <span className="text-[10px] text-[#8C877D]">Oct 15, 2025</span>
            </div>
            <p className="text-xs text-[#3A3632] leading-relaxed">
              Management guided for cautious recovery in H2FY26. Attrition stable at 12.9%.
              Deal wins at $2.4B TCV for the quarter — sequential improvement. Large deal pipeline robust.
              Margin headwinds from wage hike cycle expected to ease by Q4FY26.
            </p>
            <div className="flex gap-1.5 mt-2.5">
              {["#concall", "#q2fy26", "#margins"].map((t) => (
                <span key={t} className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 border border-indigo-200">
                  {t}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E3DFD5] rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-extrabold text-[#1A1917]">Mgmt Meeting Oct '25</span>
              <span className="text-[10px] text-[#8C877D]">Oct 20, 2025</span>
            </div>
            <p className="text-xs text-[#3A3632] leading-relaxed">
              CFO confident on medium-term margin trajectory. AI-led productivity gains being
              monetised from FY27E. Cloud migration wave still significant backlog.
            </p>
          </div>
        </div>
      )}

      {/* New note input */}
      <div className="bg-white border border-dashed border-[#D0CBC0] rounded-2xl p-4 flex flex-col gap-2">
        <textarea
          id={`notes-input-${ticker.toLowerCase()}`}
          rows={4}
          className="w-full resize-none text-xs text-[#1A1917] placeholder-[#B5B0A6] bg-transparent focus:outline-none leading-relaxed"
          placeholder={`Add a note for ${ticker}... (supports markdown, @cell references, #tags)`}
        />
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5">
            {["#thesis", "#mgmt-meet", "#concall"].map((t) => (
              <button key={t} className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#F4F1EA] text-[#7A7569] border border-[#E3DFD5] hover:border-[#1A1917] transition-all cursor-pointer">
                {t}
              </button>
            ))}
          </div>
          <button className="px-3 py-1.5 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-[10px] font-bold rounded-lg transition-all cursor-pointer">
            Save Note
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Report sub-tab stub ──────────────────────────────────────────────────────

function ReportTab({ ticker }: { ticker: string }) {
  return (
    <div className="flex-1 flex items-center justify-center bg-[#FAF8F5] p-6">
      <div className="text-center max-w-sm space-y-3 bg-white border border-[#E3DFD5] rounded-3xl p-8 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center mx-auto">
          <BarChart3 className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-extrabold text-[#1A1917]">{ticker} Research Note</h3>
        <p className="text-xs text-[#7A7569] leading-relaxed">
          The living draft equity research report for {ticker} is available in the{" "}
          <strong>Report</strong> tab in the top nav. Switch to{" "}
          <span className="font-bold text-[#1A1917]">Report</span> to view and edit.
        </p>
      </div>
    </div>
  );
}

// ─── Company workspace (sidebar + sub-tabs) ───────────────────────────────────

function CompanyWorkspace({ ticker, name }: { ticker: string; name: string }) {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>("overview");
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const tree = buildTree(ticker);

  const handleSelectNode = (node: FileTreeNode) => {
    setActiveNodeId(node.id);
    // Clicking a sheet/workbook auto-navigates to workbook tab
    if (node.kind === "sheet" || node.kind === "workbook") {
      setActiveSubTab("workbook");
    } else if (node.kind === "note") {
      setActiveSubTab("notes");
    } else if (node.kind === "filing" || node.kind === "doc") {
      // stay on current tab
    }
  };

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Left: file explorer */}
      <WorkspaceFileSidebar
        ticker={ticker}
        companyName={name}
        tree={tree}
        activeNodeId={activeNodeId}
        onSelectNode={handleSelectNode}
        onAddNote={() => setActiveSubTab("notes")}
        onUploadFile={() => {}}
      />

      {/* Right: sub-tab content */}
      <div className="flex-1 flex flex-col overflow-hidden bg-[#FAF8F5]">
        {/* Sub-tab bar */}
        <div className="shrink-0 flex items-center gap-0.5 px-4 pt-3 pb-0 border-b border-[#E3DFD5] bg-white">
          {SUB_TABS.map((tab) => (
            <button
              key={tab.id}
              id={`workspace-subtab-${ticker.toLowerCase()}-${tab.id}`}
              onClick={() => setActiveSubTab(tab.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-all cursor-pointer whitespace-nowrap ${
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
        </div>

        {/* Tab content */}
        <div className="flex-1 flex overflow-hidden">
          {activeSubTab === "overview" && <OverviewTab ticker={ticker} />}
          {activeSubTab === "workbook" && <WorkbookTab ticker={ticker} activeNodeId={activeNodeId} />}
          {activeSubTab === "changelog" && <ChangeLogTab ticker={ticker} />}
          {activeSubTab === "report" && <ReportTab ticker={ticker} />}
          {activeSubTab === "notes" && <NotesTab ticker={ticker} />}
        </div>
      </div>
    </div>
  );
}

// ─── Top-level WorkspaceView ──────────────────────────────────────────────────

interface WorkspaceViewProps {
  onOpenNewResearch?: () => void;
}

export function WorkspaceView({ onOpenNewResearch }: WorkspaceViewProps) {
  const [activeTabTicker, setActiveTabTicker] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<CompanyTabDef[]>([SAMPLE_TABS[0]]);

  const openTab = (def: CompanyTabDef) => {
    if (!openTabs.find((t) => t.ticker === def.ticker)) {
      setOpenTabs((prev) => [...prev, def]);
    }
    setActiveTabTicker(def.ticker);
  };

  const closeTab = (ticker: string) => {
    const next = openTabs.filter((t) => t.ticker !== ticker);
    setOpenTabs(next);
    if (activeTabTicker === ticker) {
      setActiveTabTicker(next.length > 0 ? next[next.length - 1].ticker : null);
    }
  };

  const activeDef = openTabs.find((t) => t.ticker === activeTabTicker) ?? null;

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden">
      {/* ── Company Tab Bar ────────────────────────────────────────────── */}
      <div className="shrink-0 flex items-center gap-0.5 px-3 pt-2.5 pb-0 border-b border-[#E3DFD5] bg-white overflow-x-auto">
        {openTabs.map((tab) => (
          <button
            key={tab.ticker}
            id={`workspace-tab-${tab.ticker.toLowerCase()}`}
            onClick={() => setActiveTabTicker(tab.ticker)}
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

        {/* Add company */}
        <button
          id="workspace-add-company"
          onClick={onOpenNewResearch}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#8C877D] hover:text-[#1A1917] hover:bg-[#F4F1EA] rounded-t-lg transition-all cursor-pointer whitespace-nowrap"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          Add Company
        </button>
      </div>

      {/* ── Content ──────────────────────────────────────────────────────── */}
      {activeDef ? (
        <CompanyWorkspace key={activeDef.ticker} ticker={activeDef.ticker} name={activeDef.name} />
      ) : (
        /* Empty state */
        <div className="flex-1 flex flex-col items-center justify-center gap-8 p-8">
          <div className="text-center space-y-2 max-w-lg">
            <div className="w-14 h-14 rounded-2xl bg-[#1A1917] text-amber-400 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <LayoutGrid className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-extrabold text-[#1A1917] tracking-tight">Model Workspace</h2>
            <p className="text-sm text-[#7A7569] leading-relaxed">
              Open a company to view and compare financial models, track every driver change,
              and connect insights directly to your research.
            </p>
          </div>

          <div className="w-full max-w-md space-y-2">
            <p className="text-[10px] font-bold text-[#8C877D] uppercase tracking-widest mb-3">
              Open from Coverage Universe
            </p>
            {SAMPLE_TABS.map((tab) => (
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
            ))}
          </div>

          <button
            id="workspace-add-new-company"
            onClick={onOpenNewResearch}
            className="flex items-center gap-2 px-5 py-2.5 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
            Add New Company
          </button>
        </div>
      )}
    </div>
  );
}
