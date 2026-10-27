"use client";

import React, { useState } from "react";
import {
  LayoutGrid,
  FolderOpen,
  PlusCircle,
  GitCompare,
  BarChart3,
  FileSpreadsheet,
  ChevronRight,
  Sparkles,
} from "lucide-react";

interface CompanyTabStub {
  ticker: string;
  name: string;
  color: string;
  badge?: string;
}

const SAMPLE_TABS: CompanyTabStub[] = [
  { ticker: "INFY", name: "Infosys Limited", color: "bg-indigo-500", badge: "Q2 Update" },
  { ticker: "HDFCBANK", name: "HDFC Bank Limited", color: "bg-emerald-500" },
  { ticker: "RELIANCE", name: "Reliance Industries", color: "bg-amber-500" },
];

interface WorkspaceViewProps {
  onOpenNewResearch?: () => void;
}

export function WorkspaceView({ onOpenNewResearch }: WorkspaceViewProps) {
  const [activeTab, setActiveTab] = useState<string | null>(null);

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden">
      {/* ── Company Tab Bar ──────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 px-4 pt-3 pb-0 border-b border-[#E3DFD5] bg-white shrink-0 overflow-x-auto">
        {SAMPLE_TABS.map((tab) => (
          <button
            key={tab.ticker}
            id={`workspace-tab-${tab.ticker.toLowerCase()}`}
            onClick={() => setActiveTab(tab.ticker)}
            className={`group flex items-center gap-2 px-3.5 py-2 rounded-t-lg border border-b-0 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer select-none ${
              activeTab === tab.ticker
                ? "bg-[#FAF8F5] border-[#E3DFD5] text-[#1A1917] shadow-xs"
                : "bg-transparent border-transparent text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA]"
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${tab.color}`} />
            {tab.ticker}
            {tab.badge && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                {tab.badge}
              </span>
            )}
            <span
              onClick={(e) => {
                e.stopPropagation();
                setActiveTab(null);
              }}
              className="ml-0.5 opacity-0 group-hover:opacity-60 hover:!opacity-100 text-[#7A7569] transition-opacity cursor-pointer"
              title={`Close ${tab.ticker}`}
            >
              ×
            </span>
          </button>
        ))}

        {/* Add new company */}
        <button
          id="workspace-add-company"
          onClick={onOpenNewResearch}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#8C877D] hover:text-[#1A1917] hover:bg-[#F4F1EA] rounded-t-lg transition-all cursor-pointer whitespace-nowrap"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          Add Company
        </button>
      </div>

      {/* ── Main Content Area ─────────────────────────────────────────────── */}
      {activeTab ? (
        // Company workspace content (P2 will build this properly)
        <div className="flex-1 flex items-center justify-center bg-[#FAF8F5]">
          <div className="text-center max-w-md space-y-3 p-8 bg-white border border-[#E3DFD5] rounded-3xl shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center mx-auto">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-extrabold text-[#1A1917]">{activeTab} Workspace</h3>
            <p className="text-xs text-[#7A7569] leading-relaxed">
              File explorer, workbook diff viewer, change log, and research notes for{" "}
              <strong>{activeTab}</strong> — coming in the next build phase.
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <span className="flex items-center gap-1.5 text-[10px] text-[#7A7569] bg-[#F4F1EA] px-2.5 py-1.5 rounded-lg border border-[#E3DFD5]">
                <GitCompare className="w-3 h-3" /> Workbook Diff
              </span>
              <span className="flex items-center gap-1.5 text-[10px] text-[#7A7569] bg-[#F4F1EA] px-2.5 py-1.5 rounded-lg border border-[#E3DFD5]">
                <FolderOpen className="w-3 h-3" /> File Explorer
              </span>
            </div>
          </div>
        </div>
      ) : (
        // Empty state — no company tab selected
        <div className="flex-1 flex flex-col items-center justify-center gap-8 p-8 bg-[#FAF8F5]">
          {/* Header */}
          <div className="text-center space-y-2 max-w-lg">
            <div className="w-14 h-14 rounded-2xl bg-[#1A1917] text-amber-400 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <LayoutGrid className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-extrabold text-[#1A1917] tracking-tight">Model Workspace</h2>
            <p className="text-sm text-[#7A7569] leading-relaxed">
              Your institutional research hub. Open a company to view and compare financial models,
              track every driver change with full audit trail, and connect insights directly to your research.
            </p>
          </div>

          {/* Quick open — existing coverage */}
          <div className="w-full max-w-md space-y-2">
            <p className="text-[10px] font-bold text-[#8C877D] uppercase tracking-widest mb-3">
              Open from Coverage Universe
            </p>
            {SAMPLE_TABS.map((tab) => (
              <button
                key={tab.ticker}
                id={`workspace-open-${tab.ticker.toLowerCase()}`}
                onClick={() => setActiveTab(tab.ticker)}
                className="w-full flex items-center gap-3 px-4 py-3 bg-white border border-[#E3DFD5] rounded-xl hover:border-[#1A1917] hover:shadow-sm transition-all text-left cursor-pointer group"
              >
                <span className={`w-8 h-8 rounded-lg ${tab.color}/10 border ${tab.color}/20 flex items-center justify-center text-xs font-black`}>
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

          {/* New company CTA */}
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
