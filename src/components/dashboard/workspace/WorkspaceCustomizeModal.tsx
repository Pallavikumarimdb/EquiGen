"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  SlidersHorizontal,
  FolderPlus,
  RotateCcw,
  Check,
  Tag,
  Plus,
  Layers,
  LayoutGrid,
} from "lucide-react";
import {
  SECTOR_TEMPLATE_DEFINITIONS,
  type SectorTemplateId,
  type CurrencyDisplayUnit,
  type WorkspaceConfig,
} from "@/lib/workspace/workspaceManager";

const RESEARCH_FOLDER_BLUEPRINTS = [
  "Channel Checks & Field Notes",
  "Concall & Mgmt Access",
  "Peer Valuation & Comps",
  "Regulatory & SEBI Filings",
];

interface WorkspaceCustomizeModalProps {
  isOpen: boolean;
  ticker: string;
  companyName: string;
  config: WorkspaceConfig;
  existingFolderNames: string[];
  onClose: () => void;
  onSaveConfig: (updates: Partial<WorkspaceConfig>) => void;
  onCreateFolder: (folderName: string) => void;
  onResetWorkspaceDefaults: () => void;
}

export function WorkspaceCustomizeModal({
  isOpen,
  ticker,
  companyName,
  config,
  existingFolderNames,
  onClose,
  onSaveConfig,
  onCreateFolder,
  onResetWorkspaceDefaults,
}: WorkspaceCustomizeModalProps) {
  const [draft, setDraft] = useState<WorkspaceConfig>(config);
  const [newTagInput, setNewTagInput] = useState("");

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setNewTagInput("");
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const normalizedExistingFolders = new Set(
    existingFolderNames.map((n) => n.trim().toLowerCase())
  );

  const handleAddTag = () => {
    const cleaned = newTagInput.trim().replace(/\s+/g, "-");
    if (!cleaned) return;
    const normalized = cleaned.startsWith("#") ? cleaned.toLowerCase() : `#${cleaned.toLowerCase()}`;
    if (!draft.researchTags.includes(normalized)) {
      setDraft((prev) => ({
        ...prev,
        researchTags: [...prev.researchTags, normalized],
      }));
    }
    setNewTagInput("");
  };

  const handleRemoveTag = (tag: string) => {
    setDraft((prev) => ({
      ...prev,
      researchTags: prev.researchTags.filter((t) => t !== tag),
    }));
  };

  const handleApply = () => {
    onSaveConfig(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E3DFD5] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E3DFD5] bg-[#FAF8F5] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1A1917] text-amber-400 flex items-center justify-center">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#1A1917]">
                Customize Workspace — {ticker}
              </h3>
              <p className="text-[11px] text-[#7A7569]">
                Configure sector model architecture, reporting units, research folders, and layout for {companyName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EFECE6] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* 1. Sector / Model Architecture */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7A7569]">
              <Layers className="w-3.5 h-3.5 text-indigo-600" />
              <span>Model Methodology & Sector Template</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(Object.keys(SECTOR_TEMPLATE_DEFINITIONS) as SectorTemplateId[]).map((tmplId) => {
                const def = SECTOR_TEMPLATE_DEFINITIONS[tmplId];
                const isSelected = draft.sectorTemplate === tmplId;
                return (
                  <button
                    key={tmplId}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, sectorTemplate: tmplId }))}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? "border-[#1A1917] bg-[#FAF8F5] ring-1 ring-[#1A1917]"
                        : "border-[#E3DFD5] bg-white hover:border-[#B5B0A6]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1A1917]">{def.shortLabel}</span>
                      {isSelected && (
                        <span className="w-4 h-4 rounded-full bg-[#1A1917] text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#7A7569] mt-1 leading-snug">{def.description}</p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {def.sheets.map((s) => (
                        <span
                          key={s}
                          className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#F0EDE6] text-[#59554A]"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Reporting Units, Default View & Tab Visibility */}
          <section className="space-y-3 pt-2 border-t border-[#F0EDE6]">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7A7569]">
              <LayoutGrid className="w-3.5 h-3.5 text-emerald-600" />
              <span>Units, Layout & Workspace Tabs</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Currency / Scale */}
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#1A1917]">
                  Reporting Units
                </label>
                <select
                  value={draft.currencyUnit}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      currencyUnit: e.target.value as CurrencyDisplayUnit,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-semibold bg-[#FAF8F5] border border-[#E3DFD5] rounded-lg text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                >
                  <option value="INR_Cr">₹ Crores (INR Cr)</option>
                  <option value="INR_Lakhs">₹ Lakhs (INR L)</option>
                  <option value="USD_Mn">$ Millions (USD Mn)</option>
                </select>
              </div>

              {/* Default Sub-Tab */}
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#1A1917]">
                  Default Landing Tab
                </label>
                <select
                  value={draft.defaultSubTab}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultSubTab: e.target.value as WorkspaceConfig["defaultSubTab"],
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-semibold bg-[#FAF8F5] border border-[#E3DFD5] rounded-lg text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                >
                  <option value="workbook">Workbook</option>
                  <option value="changelog">Change Log</option>
                  <option value="notes">Notes</option>
                </select>
              </div>

              {/* Default Workbook Mode */}
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#1A1917]">
                  Default Workbook View
                </label>
                <select
                  value={draft.defaultWorkbookMode}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultWorkbookMode: e.target.value as "grid" | "diff",
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-semibold bg-[#FAF8F5] border border-[#E3DFD5] rounded-lg text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                >
                  <option value="grid">Excel Grid</option>
                  <option value="diff">Diff Review</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-[#1A1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.visibleTabs.changelog}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      visibleTabs: { ...prev.visibleTabs, changelog: e.target.checked },
                    }))
                  }
                  className="rounded border-[#C5C0B4] accent-[#1A1917]"
                />
                <span>Show Change Log tab</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-[#1A1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.visibleTabs.notes}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      visibleTabs: { ...prev.visibleTabs, notes: e.target.checked },
                    }))
                  }
                  className="rounded border-[#C5C0B4] accent-[#1A1917]"
                />
                <span>Show Notes tab</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-[#1A1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.defaultSidebarOpen}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultSidebarOpen: e.target.checked,
                    }))
                  }
                  className="rounded border-[#C5C0B4] accent-[#1A1917]"
                />
                <span>File explorer expanded by default</span>
              </label>
            </div>
          </section>

          {/* 3. Institutional Research Folder Blueprints */}
          <section className="space-y-2.5 pt-2 border-t border-[#F0EDE6]">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7A7569]">
              <FolderPlus className="w-3.5 h-3.5 text-amber-600" />
              <span>Quick-Add Research Folder Blueprints</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {RESEARCH_FOLDER_BLUEPRINTS.map((folderName) => {
                const exists = normalizedExistingFolders.has(folderName.toLowerCase());
                return (
                  <button
                    key={folderName}
                    type="button"
                    disabled={exists}
                    onClick={() => onCreateFolder(folderName)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      exists
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default"
                        : "bg-[#FAF8F5] hover:bg-[#EFECE6] text-[#1A1917] border-[#E3DFD5] cursor-pointer"
                    }`}
                  >
                    {exists ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                    <span>{folderName}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Custom Analyst Note Tags */}
          <section className="space-y-2.5 pt-2 border-t border-[#F0EDE6]">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7A7569]">
              <Tag className="w-3.5 h-3.5 text-indigo-600" />
              <span>Custom Research Note Tags</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {draft.researchTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:text-rose-600 cursor-pointer"
                    title={`Remove ${tag}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Add custom tag (e.g. #promoter-pledge, #capex)..."
                className="flex-1 px-3 py-1.5 text-xs bg-[#FAF8F5] border border-[#E3DFD5] rounded-lg text-[#1A1917] placeholder-[#9C978B] focus:outline-none focus:border-[#1A1917]"
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="px-3 py-1.5 bg-white hover:bg-[#F4F1EA] text-[#1A1917] border border-[#E3DFD5] rounded-lg text-xs font-bold cursor-pointer"
              >
                Add Tag
              </button>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E3DFD5] bg-[#FAF8F5] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (
                confirm(
                  `Reset ${ticker} workspace customization (template, folders, layout, tags) back to defaults?`
                )
              ) {
                onResetWorkspaceDefaults();
                onClose();
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#7A7569] hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-[#7A7569] hover:text-[#1A1917] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-4 py-1.5 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-lg shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5 text-amber-400" />
              <span>Save Workspace Setup</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

