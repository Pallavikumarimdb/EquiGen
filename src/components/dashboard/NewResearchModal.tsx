"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Sparkles,
  Bot,
  Upload,
  FileText,
  FileBadge2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Globe,
  FileSpreadsheet,
  Layers,
  Landmark,
  ShoppingBag,
  Check,
  Building2,
  SlidersHorizontal,
} from "lucide-react";

export type StarterTemplateId =
  | "3_statement_dcf"
  | "banking_residual_income"
  | "fmcg_brand_model";

export interface LaunchResearchParams {
  companyName: string;
  ticker?: string;
  preferredExchange?: "NSE" | "BSE";
  depth?: "quick" | "standard" | "deep";
  sourcePolicy?: "filings_only" | "allow_external_news";
  promptGoal?: string;
  file?: File | null;
  baseModelFile?: File | null;
  starterTemplate?: StarterTemplateId;
}

interface NewResearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLaunchResearch: (params: LaunchResearchParams) => void;
}

const POPULAR_COVERAGE = [
  { name: "Reliance Industries Ltd", ticker: "RELIANCE", template: "3_statement_dcf" as StarterTemplateId },
  { name: "Tata Consultancy Services", ticker: "TCS", template: "3_statement_dcf" as StarterTemplateId },
  { name: "HDFC Bank Ltd", ticker: "HDFCBANK", template: "banking_residual_income" as StarterTemplateId },
  { name: "Infosys Ltd", ticker: "INFY", template: "3_statement_dcf" as StarterTemplateId },
  { name: "Tata Motors Ltd", ticker: "TATAMOTORS", template: "3_statement_dcf" as StarterTemplateId },
  { name: "Bharti Airtel Ltd", ticker: "BHARTIARTL", template: "3_statement_dcf" as StarterTemplateId },
];

export function NewResearchModal({
  isOpen,
  onClose,
  onLaunchResearch,
}: NewResearchModalProps) {
  // Target company & ticker
  const [targetCompany, setTargetCompany] = useState("");
  const [targetTicker, setTargetTicker] = useState("");
  const [preferredExchange, setPreferredExchange] = useState<"NSE" | "BSE" | undefined>(undefined);

  // Depth & Source Governance
  const [researchDepth, setResearchDepth] = useState<"quick" | "standard" | "deep">("standard");
  const [sourcePolicy, setSourcePolicy] = useState<"filings_only" | "allow_external_news">("filings_only");
  const [customFocus, setCustomFocus] = useState("");

  // Base Model & Starter Templates
  const [modelMode, setModelMode] = useState<"template" | "upload">("template");
  const [starterTemplate, setStarterTemplate] = useState<StarterTemplateId>("3_statement_dcf");
  const [baseModelFile, setBaseModelFile] = useState<File | null>(null);
  const [baseModelError, setBaseModelError] = useState<string | null>(null);
  const [isBaseModelDragActive, setIsBaseModelDragActive] = useState(false);
  const baseModelInputRef = useRef<HTMLInputElement>(null);

  // Optional PDF upload & advanced options
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const validateAndSetBaseModel = (file: File) => {
    setBaseModelError(null);
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "xlsx" && ext !== "xls") {
      setBaseModelError("Only Microsoft Excel (.xlsx, .xls) files are supported.");
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setBaseModelError("Model file exceeds 50 MB limit.");
      return;
    }
    setBaseModelFile(file);
    setModelMode("upload");
  };

  const validateAndSetFile = (file: File) => {
    setUploadError(null);
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setUploadError("Only PDF files are supported (Annual Report or DRHP).");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setUploadError("File exceeds the 100 MB limit. Please upload a smaller document.");
      return;
    }
    setSelectedFile(file);
    setIsAdvancedOpen(true);
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    if (e.dataTransfer.files?.[0]) validateAndSetFile(e.dataTransfer.files[0]);
  };

  const handleSelectQuickCompany = (c: (typeof POPULAR_COVERAGE)[number]) => {
    setTargetCompany(c.name);
    setTargetTicker(c.ticker);
    setStarterTemplate(c.template);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompany.trim()) return;

    const fullGoal = customFocus.trim()
      ? `Initiation of coverage on ${targetCompany.trim()}${targetTicker ? ` (${targetTicker.trim()})` : ""} — ${customFocus.trim()}`
      : `Initiation of coverage on ${targetCompany.trim()}${targetTicker ? ` (${targetTicker.trim()})` : ""} — 5-year DCF, peer multiples, and SEBI compliance audit`;

    onLaunchResearch({
      companyName: targetCompany.trim(),
      ticker: targetTicker.trim() || undefined,
      preferredExchange,
      depth: researchDepth,
      sourcePolicy,
      promptGoal: fullGoal,
      file: selectedFile,
      baseModelFile: modelMode === "upload" ? baseModelFile : null,
      starterTemplate: modelMode === "template" ? starterTemplate : undefined,
    });

    onClose();
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); handleFileDrop(e); }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-xs animate-fadeIn overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-3xl bg-white border border-[#DDD9CE] rounded-2xl shadow-2xl overflow-hidden text-[#1A1917] font-sans my-auto">
        {/* ── Modal Header ── */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-[#EAE6DE] bg-[#FAF8F5]">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#1A1917] text-amber-400 flex items-center justify-center shadow-xs shrink-0">
              <Sparkles className="w-5 h-5 fill-amber-400" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#1A1917] tracking-tight">Add Coverage Universe</h2>
              <p className="text-xs text-[#7A7569] font-medium mt-0.5">
                Launch autonomous research agents &amp; initialize company financial workspace
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EAE6DE] transition-all cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* ── Modal Body ── */}
        <div className="p-7 max-h-[78vh] overflow-y-auto">
          <form onSubmit={handleSubmit} className="space-y-6">

            {/* ── Section 1: Company & Ticker Selection ── */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-[#59554A] uppercase tracking-wider">
                  Target Company &amp; Scrip <span className="text-amber-600">*</span>
                </label>
                <span className="text-[11px] text-[#8C877D] font-mono">BSE / NSE Live Exchange Data</span>
              </div>

              <div className="grid grid-cols-12 gap-3">
                {/* Company Name */}
                <div className="col-span-12 sm:col-span-6">
                  <div className="relative flex items-center">
                    <Building2 className="w-4 h-4 text-[#7A7569] absolute left-3.5 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="e.g. Tata Motors, Reliance Industries"
                      value={targetCompany}
                      onChange={(e) => setTargetCompany(e.target.value)}
                      required
                      className="w-full h-11 bg-[#FAF8F5] border border-[#DDD9CE] hover:border-[#BDB8AC] rounded-xl pl-10 pr-4 text-xs text-[#1A1917] placeholder-[#8C877D] focus:outline-none focus:border-[#1A1917] focus:bg-white transition-all font-semibold"
                    />
                  </div>
                </div>

                {/* Ticker */}
                <div className="col-span-6 sm:col-span-3">
                  <input
                    type="text"
                    placeholder="TICKER"
                    value={targetTicker}
                    onChange={(e) => setTargetTicker(e.target.value.toUpperCase())}
                    className="w-full h-11 bg-[#FAF8F5] border border-[#DDD9CE] hover:border-[#BDB8AC] rounded-xl px-4 text-xs text-[#1A1917] placeholder-[#8C877D] focus:outline-none focus:border-[#1A1917] focus:bg-white transition-all uppercase font-mono font-bold"
                  />
                </div>

                {/* Exchange Segmented Pill */}
                <div className="col-span-6 sm:col-span-3">
                  <div className="flex bg-[#F1EFEA] border border-[#DDD9CE] rounded-xl p-1 h-11">
                    {(["AUTO", "NSE", "BSE"] as const).map((ex) => {
                      const isActive = (ex === "AUTO" && !preferredExchange) || preferredExchange === ex;
                      return (
                        <button
                          type="button"
                          key={ex}
                          onClick={() => setPreferredExchange(ex === "AUTO" ? undefined : ex)}
                          className={`flex-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                            isActive
                              ? "bg-white text-[#1A1917] shadow-xs font-black"
                              : "text-[#7A7569] hover:text-[#1A1917]"
                          }`}
                        >
                          {ex}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Quick Suggestions Chips */}
              <div className="flex items-center gap-2 flex-wrap pt-1">
                <span className="text-[11px] text-[#8C877D] font-medium mr-1">Quick coverage:</span>
                {POPULAR_COVERAGE.map((item) => (
                  <button
                    type="button"
                    key={item.ticker}
                    onClick={() => handleSelectQuickCompany(item)}
                    className={`text-[11px] px-2.5 py-1 rounded-lg border font-semibold transition-all cursor-pointer ${
                      targetTicker === item.ticker
                        ? "bg-[#1A1917] text-white border-[#1A1917] shadow-xs"
                        : "bg-[#FAF8F5] text-[#59554A] border-[#DDD9CE] hover:border-[#1A1917] hover:text-[#1A1917]"
                    }`}
                  >
                    {item.ticker}
                  </button>
                ))}
              </div>
            </div>

            {/* ── Section 2: Research Depth & Provenance ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Depth Selection */}
              <div className="p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#1A1917] flex items-center gap-1.5">
                    <Bot className="w-4 h-4 text-amber-600" />
                    <span>Agent Research Rigor</span>
                  </label>
                  <span className="text-[10px] font-mono font-semibold text-[#7A7569]">
                    {researchDepth === "quick" ? "~30s run" : researchDepth === "standard" ? "~2 min run" : "~4 min run"}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 bg-[#F1EFEA] p-1.5 rounded-xl border border-[#DDD9CE]">
                  {[
                    { id: "quick", label: "Quick", hint: "Snapshot DCF" },
                    { id: "standard", label: "Standard", hint: "5-Yr DCF & comps" },
                    { id: "deep", label: "Forensic", hint: "Full concall audit" },
                  ].map((d) => (
                    <button
                      type="button"
                      key={d.id}
                      onClick={() => setResearchDepth(d.id as "quick" | "standard" | "deep")}
                      className={`py-2 px-2.5 rounded-lg text-xs font-bold text-center transition-all cursor-pointer ${
                        researchDepth === d.id
                          ? "bg-white text-[#1A1917] shadow-xs font-extrabold"
                          : "text-[#7A7569] hover:text-[#1A1917]"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#7A7569] leading-relaxed">
                  {researchDepth === "quick" && "Fast snapshot multiples and baseline 3-statement model."}
                  {researchDepth === "standard" && "Full 5-year forecast bridge, peer comps, and statutory filing checks."}
                  {researchDepth === "deep" && "Deep forensic note: management concalls, DRHP risks, and SEBI compliance audit."}
                </p>
              </div>

              {/* Data Governance Policy */}
              <div className="p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#1A1917] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Data Governance</span>
                  </label>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    SEBI RA 2014
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 bg-[#F1EFEA] p-1.5 rounded-xl border border-[#DDD9CE]">
                  <button
                    type="button"
                    onClick={() => setSourcePolicy("filings_only")}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      sourcePolicy === "filings_only"
                        ? "bg-white text-emerald-800 shadow-xs font-black"
                        : "text-[#7A7569] hover:text-[#1A1917]"
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Filings Only</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourcePolicy("allow_external_news")}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      sourcePolicy === "allow_external_news"
                        ? "bg-white text-[#1A1917] shadow-xs font-black"
                        : "text-[#7A7569] hover:text-[#1A1917]"
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Include News</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#7A7569] leading-relaxed">
                  {sourcePolicy === "filings_only"
                    ? "Strictly limited to audited BSE/NSE statutory filings. Zero external noise."
                    : "Enriches statutory filings with labeled RSS headlines and market sentiment."}
                </p>
              </div>
            </div>

            {/* ── Section 3: Financial Model Setup ── */}
            <div className="p-5 bg-white border border-[#E3DFD5] rounded-2xl space-y-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-700">
                    <FileSpreadsheet className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-black text-[#1A1917]">Financial Model Workspace Setup</span>
                    <p className="text-[11px] text-[#7A7569]">Domain-tailored baseline spreadsheet</p>
                  </div>
                </div>

                {/* Template vs Upload switcher */}
                <div className="flex bg-[#F1EFEA] border border-[#DDD9CE] rounded-xl p-1 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setModelMode("template")}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      modelMode === "template"
                        ? "bg-white text-[#1A1917] shadow-xs"
                        : "text-[#7A7569] hover:text-[#1A1917]"
                    }`}
                  >
                    Starter Templates
                  </button>
                  <button
                    type="button"
                    onClick={() => setModelMode("upload")}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      modelMode === "upload"
                        ? "bg-white text-[#1A1917] shadow-xs"
                        : "text-[#7A7569] hover:text-[#1A1917]"
                    }`}
                  >
                    Upload My Excel
                  </button>
                </div>
              </div>

              {modelMode === "template" ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  {[
                    {
                      id: "3_statement_dcf",
                      name: "3-Statement DCF",
                      icon: Layers,
                      badge: "Standard",
                      desc: "P&L, Balance Sheet, Cash Flow & WACC valuation",
                    },
                    {
                      id: "banking_residual_income",
                      name: "Banking & NBFC",
                      icon: Landmark,
                      badge: "Financials",
                      desc: "NIM, Cost of Funds, Credit Costs & Residual Income",
                    },
                    {
                      id: "fmcg_brand_model",
                      name: "FMCG & Retail",
                      icon: ShoppingBag,
                      badge: "Consumer",
                      desc: "Volume vs Price mix, Gross Margins & Working Capital",
                    },
                  ].map((tpl) => {
                    const Icon = tpl.icon;
                    const isSelected = starterTemplate === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        onClick={() => setStarterTemplate(tpl.id as StarterTemplateId)}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-all space-y-1.5 ${
                          isSelected
                            ? "bg-[#FAF8F5] border-[#1A1917] shadow-xs ring-1 ring-[#1A1917]"
                            : "bg-white border-[#E3DFD5] hover:border-[#BDB8AC]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Icon className={`w-3.5 h-3.5 ${isSelected ? "text-indigo-600" : "text-[#7A7569]"}`} />
                            <span className="text-xs font-extrabold text-[#1A1917]">{tpl.name}</span>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                        </div>
                        <p className="text-[11px] text-[#7A7569] leading-relaxed">{tpl.desc}</p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="pt-1">
                  <input
                    ref={baseModelInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.[0]) validateAndSetBaseModel(e.target.files[0]);
                      e.target.value = "";
                    }}
                  />
                  <div
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsBaseModelDragActive(true); }}
                    onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsBaseModelDragActive(true); }}
                    onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsBaseModelDragActive(false); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsBaseModelDragActive(false);
                      if (e.dataTransfer.files?.[0]) validateAndSetBaseModel(e.dataTransfer.files[0]);
                    }}
                    onClick={() => baseModelInputRef.current?.click()}
                    className={`p-5 border-2 border-dashed rounded-xl text-center cursor-pointer transition-all ${
                      isBaseModelDragActive
                        ? "border-[#1A1917] bg-[#FAF8F5]"
                        : baseModelFile
                        ? "border-emerald-500 bg-emerald-50/40"
                        : "border-[#DDD9CE] hover:border-[#1A1917] bg-[#FAF8F5]"
                    }`}
                  >
                    {baseModelError && (
                      <div className="mb-2.5 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                        {baseModelError}
                      </div>
                    )}
                    {baseModelFile ? (
                      <div className="flex items-center justify-between px-3">
                        <div className="flex items-center gap-2.5">
                          <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                          <div className="text-left">
                            <span className="text-xs font-bold text-[#1A1917]">{baseModelFile.name}</span>
                            <span className="ml-2 text-xs text-emerald-700 font-medium">
                              {(baseModelFile.size / 1024 / 1024).toFixed(2)} MB ✓
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBaseModelFile(null);
                            setModelMode("template");
                          }}
                          className="text-xs text-rose-600 font-bold hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center py-2 space-y-1">
                        <Upload className="w-5 h-5 text-[#7A7569] mb-0.5" />
                        <span className="text-xs font-bold text-[#1A1917]">
                          Drop your firm&apos;s base model (.xlsx) here
                        </span>
                        <span className="text-[11px] text-[#7A7569]">
                          Loads directly into interactive workspace spreadsheet
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ── Section 4: Advanced Options (Collapsible) ── */}
            <div className="border border-[#E3DFD5] rounded-2xl overflow-hidden bg-white shadow-2xs">
              <button
                type="button"
                onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
                className="w-full flex items-center justify-between px-5 py-3.5 bg-[#FAF8F5] hover:bg-[#F2EFE8] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[#59554A]">
                  <SlidersHorizontal className="w-4 h-4 text-[#7A7569]" />
                  <span>Advanced Options (Hypothesis &amp; PDF Filing)</span>
                  {selectedFile && (
                    <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      1 File Attached
                    </span>
                  )}
                </div>
                {isAdvancedOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#7A7569]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#7A7569]" />
                )}
              </button>

              {isAdvancedOpen && (
                <div className="p-5 space-y-4 border-t border-[#EAE6DE]">
                  {/* Variant hypothesis */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#59554A]">
                      Specific Focus / Variant Hypothesis (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. EV margin expansion vs peers; debt repayment schedule"
                      value={customFocus}
                      onChange={(e) => setCustomFocus(e.target.value)}
                      className="w-full h-11 bg-[#FAF8F5] border border-[#DDD9CE] hover:border-[#BDB8AC] rounded-xl px-4 text-xs text-[#1A1917] placeholder-[#8C877D] focus:outline-none focus:border-[#1A1917] focus:bg-white transition-all font-medium"
                    />
                  </div>

                  {/* PDF Upload */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#59554A]">
                      Attach Annual Report or DRHP PDF (Optional)
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.[0]) validateAndSetFile(e.target.files[0]);
                        e.target.value = "";
                      }}
                    />
                    <div
                      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragActive(true); }}
                      onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragActive(true); }}
                      onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragActive(false); }}
                      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); handleFileDrop(e); }}
                      onClick={() => fileInputRef.current?.click()}
                      className={`p-4 border-2 border-dashed rounded-xl text-center cursor-pointer transition-all ${
                        isDragActive
                          ? "border-[#1A1917] bg-[#FAF8F5]"
                          : selectedFile
                          ? "border-emerald-500 bg-emerald-50/40"
                          : "border-[#DDD9CE] hover:border-[#1A1917] bg-[#FAF8F5]"
                      }`}
                    >
                      {uploadError && (
                        <div className="mb-2 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                          {uploadError}
                        </div>
                      )}
                      {selectedFile ? (
                        <div className="flex items-center justify-between px-3">
                          <div className="flex items-center gap-2.5">
                            <FileText className="w-5 h-5 text-emerald-600" />
                            <div className="text-left">
                              <span className="text-xs font-bold text-[#1A1917]">{selectedFile.name}</span>
                              <span className="ml-2 text-xs text-emerald-700 font-medium">
                                {(selectedFile.size / 1024 / 1024).toFixed(2)} MB ✓
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedFile(null);
                            }}
                            className="text-xs text-rose-600 font-bold hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-2 text-xs text-[#7A7569] py-1">
                          <FileBadge2 className="w-4.5 h-4.5 text-[#7A7569]" />
                          <span className="font-bold text-[#1A1917]">Drop Annual Report / DRHP PDF here</span>
                          <span>(or click to browse · max 100 MB)</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ── Modal Footer ── */}
            <div className="pt-3 pb-1 flex items-center justify-between border-t border-[#EAE6DE]">
              <div className="flex items-center gap-1.5 text-xs text-[#7A7569] font-medium hidden sm:flex">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Deterministic Financial Modeling · Research Draft Mode (MVP)</span>
              </div>

              <div className="flex items-center gap-3 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 px-5 rounded-xl text-xs font-bold text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F2EFE8] transition-all cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={!targetCompany.trim()}
                  className="h-11 flex items-center gap-2 px-6 bg-[#1A1917] hover:bg-[#2C2A26] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl shadow-xs active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  <span>
                    {baseModelFile
                      ? "Add Coverage with Base Model"
                      : selectedFile
                      ? "Add Coverage + Parse PDF"
                      : "Add to Coverage Universe"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
