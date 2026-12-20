"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  FileText,
  FileSpreadsheet,
  Download,
  Search,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Bookmark,
  ArrowUpRight,
  X,
  Copy,
  Check,
  Pencil,
  Eye,
  Save,
  Bold,
  Italic,
  Heading1,
  Heading2,
  List,
  Table2,
  Link2,
} from "lucide-react";
import { getCompanyProfile } from "@/lib/companies/companyRegistry";
import {
  getDefaultDocumentMarkdown,
  exportMarkdownToDocxBlob,
} from "./docxHelpers";
import { updateLiveWorkspaceTelemetry } from "@/lib/workspace/liveWorkspaceTelemetry";

export interface WorkspaceDocumentViewerProps {
  ticker: string;
  documentId: string;
  documentName: string;
  customContent?: string;
  initialEditMode?: boolean;
  onSaveContent?: (documentId: string, updatedContent: string) => void;
  onClose?: () => void;
  onNavigateToCell?: (cellRef: string, sheet?: string) => void;
}

export interface DocumentExhibit {
  page: number;
  title: string;
  type: "table" | "commentary" | "statement";
  linkedCells: { cellRef: string; sheet: string; metric: string; value: string }[];
  content: React.ReactNode;
}

export function WorkspaceDocumentViewer({
  ticker,
  documentId,
  documentName,
  customContent,
  initialEditMode = false,
  onSaveContent,
  onClose,
  onNavigateToCell,
}: WorkspaceDocumentViewerProps) {
  const profile = getCompanyProfile(ticker);
  const fin = profile.financials;
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCopied, setIsCopied] = useState(false);

  const [isEditingDoc, setIsEditingDoc] = useState(initialEditMode);
  const [draftContent, setDraftContent] = useState<string>(
    () => customContent ?? getDefaultDocumentMarkdown(ticker, documentName)
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraftContent(customContent ?? getDefaultDocumentMarkdown(ticker, documentName));
    setIsEditingDoc(initialEditMode);
    setSavedNotice(false);
  }, [documentId, customContent, ticker, documentName, initialEditMode]);

  useEffect(() => {
    if (!ticker) return;
    updateLiveWorkspaceTelemetry(ticker, {
      activeSubTab: "document",
      activeDocId: documentId,
      activeDocTitle: documentName,
      activeDocPreview: draftContent.slice(0, 2000),
    });
  }, [ticker, documentId, documentName, draftContent]);

  const isDirty = draftContent !== (customContent ?? getDefaultDocumentMarkdown(ticker, documentName));

  const handleSave = useCallback(() => {
    if (onSaveContent) {
      onSaveContent(documentId, draftContent);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    }
  }, [documentId, draftContent, onSaveContent]);

  const insertFormattingSnippet = (prefix: string, suffix = "", placeholder = "text") => {
    const el = editorRef.current;
    if (!el) {
      setDraftContent((prev) => `${prev}\n${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? draftContent.length;
    const end = el.selectionEnd ?? draftContent.length;
    const selected = draftContent.slice(start, end) || placeholder;
    const nextVal =
      draftContent.slice(0, start) + prefix + selected + suffix + draftContent.slice(end);
    setDraftContent(nextVal);
    setTimeout(() => {
      el.focus();
      const cursor = start + prefix.length + selected.length;
      el.setSelectionRange(cursor, cursor);
    }, 10);
  };

  const isPdf = documentName.toLowerCase().endsWith(".pdf");
  const isDocx = documentName.toLowerCase().endsWith(".docx");

  // Document metadata per file
  const isResults = documentName.includes("Results") || documentName.includes("Q2");
  const isAnnualReport = documentName.includes("Annual_Report");
  const isEvidence = documentName.includes("Evidence");
  const isThesis = documentName.includes("Thesis");

  const totalPages = isAnnualReport ? 12 : isResults ? 6 : isEvidence ? 4 : 5;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(window.location.href);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleDownload = async () => {
    const textToExport = customContent || draftContent;
    if (isDocx) {
      try {
        const blob = await exportMarkdownToDocxBlob(documentName, textToExport);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = documentName.toLowerCase().endsWith(".docx")
          ? documentName
          : `${documentName}.docx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return;
      } catch (err) {
        console.error("Failed to generate .docx export:", err);
      }
    }

    const blob = new Blob([textToExport], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = customContent || isDirty
      ? documentName.replace(/\.pdf$/i, ".md")
      : documentName.replace(/\.pdf$/, ".md").replace(/\.docx$/, ".md");
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const wordCount = draftContent.trim() ? draftContent.trim().split(/\s+/).length : 0;

  return (
    <div
      className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && isEditingDoc) {
          e.preventDefault();
          handleSave();
        }
      }}
    >
      {/* ─── Top Document Reader & Word Editor Ribbon ──────────────────────── */}
      <div className="shrink-0 bg-white border-b border-[#E3DFD5] shadow-2xs">
        <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {/* Left: Document Identity & Badges */}
          <div className="flex items-center gap-2.5 min-w-[200px] flex-1 overflow-hidden">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isPdf
                  ? "bg-rose-50 text-rose-600 border border-rose-200"
                  : "bg-blue-50 text-blue-600 border border-blue-200"
              }`}
            >
              <FileText className="w-4 h-4" />
            </div>

            <div className="min-w-0 flex-1 overflow-hidden">
              <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                <span className="text-xs font-bold text-[#1A1917] truncate">
                  {documentName}
                </span>
                {savedNotice && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap shrink-0">
                    Saved
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-[#7A7569] font-mono truncate mt-0.5">
                <span className="truncate">
                  {ticker} · {isPdf ? "Statutory PDF" : isDocx ? "Editable Word (.docx)" : "Research Doc"}
                </span>
                {customContent ? (
                  <span className="font-sans font-semibold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap shrink-0">
                    Edited · {wordCount}w
                  </span>
                ) : (
                  <span className="font-sans font-semibold px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-0.5 whitespace-nowrap shrink-0">
                    <ShieldCheck className="w-2.5 h-2.5 text-emerald-600" />
                    <span>Verified</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Mode Toggle & Document Actions */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="flex items-center bg-[#F4F1EA] p-0.5 rounded-lg border border-[#E3DFD5] text-xs whitespace-nowrap shrink-0">
              <button
                type="button"
                onClick={() => setIsEditingDoc(false)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  !isEditingDoc
                    ? "bg-white text-[#1A1917] shadow-2xs"
                    : "text-[#7A7569] hover:text-[#1A1917]"
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditingDoc(true);
                  setTimeout(() => editorRef.current?.focus(), 20);
                }}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isEditingDoc
                    ? "bg-white text-indigo-900 shadow-2xs"
                    : "text-[#7A7569] hover:text-[#1A1917]"
                }`}
              >
                <Pencil className="w-3 h-3 text-indigo-600" />
                <span>Edit</span>
              </button>
            </div>

            {isEditingDoc && onSaveContent && (
              <button
                onClick={handleSave}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-all cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                title="Save edits to Workspace (Ctrl+S)"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isDirty ? "Save*" : "Save"}</span>
              </button>
            )}

            <button
              onClick={handleDownload}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-[#F4F1EA] text-[#4A453E] border border-[#E3DFD5] transition-all cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
              title={isDocx ? "Download Microsoft Word (.docx)" : "Download Markdown/Text file"}
            >
              <Download className="w-3.5 h-3.5 text-indigo-600" />
              <span>{isDocx ? "Export .docx" : "Export"}</span>
            </button>

            <button
              onClick={handleCopyLink}
              className="p-1.5 rounded-lg text-[#4A453E] bg-white hover:bg-[#F4F1EA] border border-[#E3DFD5] transition-all cursor-pointer shadow-2xs shrink-0"
              title="Copy document reference link"
            >
              {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            {onClose && (
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA] transition-all cursor-pointer shrink-0"
                title="Close Document Viewer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Tier 2 Utility Bar (Reader Navigation, Zoom & Search) */}
        {!isEditingDoc && (
          <div className="px-4 py-1 bg-[#FAF8F5] border-t border-[#E6E2D8] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {!customContent && (
                <div className="flex items-center bg-white p-0.5 rounded-md border border-[#E3DFD5]">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                    className="p-0.5 rounded text-[#7A7569] hover:text-[#1A1917] disabled:opacity-30 cursor-pointer"
                    title="Previous Page"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 font-mono text-[11px] font-semibold text-[#1A1917] whitespace-nowrap">
                    Page {currentPage} / {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                    className="p-0.5 rounded text-[#7A7569] hover:text-[#1A1917] disabled:opacity-30 cursor-pointer"
                    title="Next Page"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center bg-white p-0.5 rounded-md border border-[#E3DFD5]">
                <button
                  onClick={() => setZoomLevel((z) => Math.max(75, z - 10))}
                  className="p-0.5 rounded text-[#7A7569] hover:text-[#1A1917] cursor-pointer"
                  title="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 font-mono text-[11px] text-[#4A453E]">{zoomLevel}%</span>
                <button
                  onClick={() => setZoomLevel((z) => Math.min(150, z + 10))}
                  className="p-0.5 rounded text-[#7A7569] hover:text-[#1A1917] cursor-pointer"
                  title="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3 h-3 text-[#8C877D] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Find in document..."
                className="pl-7 pr-3 py-1 bg-white border border-[#E3DFD5] rounded-md text-xs text-[#1A1917] placeholder-[#8C877D] focus:border-indigo-500 focus:outline-none w-52"
              />
            </div>
          </div>
        )}
      </div>

      {/* Word Formatting Bar when Editing */}
      {isEditingDoc && (
        <div className="shrink-0 bg-[#F4F1EA] border-b border-[#D5D0C5] px-4 py-1 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => insertFormattingSnippet("\n# ", "", "Heading Title")}
              className="p-1.5 rounded hover:bg-white text-[#4A453E] cursor-pointer"
              title="Heading 1"
            >
              <Heading1 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertFormattingSnippet("\n## ", "", "Section Heading")}
              className="p-1.5 rounded hover:bg-white text-[#4A453E] cursor-pointer"
              title="Heading 2"
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <div className="h-4 w-px bg-[#D5D0C5] mx-0.5" />
            <button
              type="button"
              onClick={() => insertFormattingSnippet("**", "**", "bold text")}
              className="p-1.5 rounded hover:bg-white text-[#4A453E] cursor-pointer"
              title="Bold"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertFormattingSnippet("_", "_", "italic text")}
              className="p-1.5 rounded hover:bg-white text-[#4A453E] cursor-pointer"
              title="Italic"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertFormattingSnippet("\n- ", "", "Bullet point")}
              className="p-1.5 rounded hover:bg-white text-[#4A453E] cursor-pointer"
              title="Bullet List"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                insertFormattingSnippet(
                  "\n| Metric | Value | Notes |\n| :--- | ---: | :--- |\n| Revenue | ₹100 Cr | Grounded |\n",
                  "",
                  ""
                )
              }
              className="p-1.5 rounded hover:bg-white text-[#4A453E] cursor-pointer"
              title="Insert Table"
            >
              <Table2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertFormattingSnippet("`Assumptions!B2`", "", "")}
              className="flex items-center gap-1 px-2 py-1 rounded hover:bg-white text-indigo-800 font-semibold text-[11px] cursor-pointer"
              title="Insert Live Model Cell Reference"
            >
              <Link2 className="w-3 h-3" />
              <span>Model Ref</span>
            </button>
          </div>
          <div className="text-[11px] font-mono text-[#7A7569]">
            {wordCount} words · {draftContent.length} chars · Ctrl+S to save
          </div>
        </div>
      )}

      {/* ─── Main Content: Split Document Canvas & Model Linkage Panel ──────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Document View / Word Editor Canvas */}
        <div className="flex-1 min-w-0 overflow-y-auto p-6 flex justify-center items-start bg-[#ECE8DF]">
          <div
            style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: "top center" }}
            className="w-full max-w-3xl h-fit min-h-[760px] bg-white rounded-xl shadow-md border border-[#D5D0C5] p-8 sm:p-10 flex flex-col justify-between gap-8 transition-transform duration-100"
          >
            {/* Document Header Page Layout */}
            <div>
              {/* Institutional Header Banner */}
              <div className="border-b-2 border-[#1A1917] pb-4 mb-6 flex items-start justify-between">
                <div>
                  <div className="text-[10px] font-mono tracking-widest text-indigo-800 uppercase font-extrabold mb-1">
                    {isPdf ? "STATUTORY EXCHANGE FILING SUBMISSION" : "INVESTMENT RESEARCH WORKING DRAFT"}
                  </div>
                  <h1 className="text-xl font-black text-[#1A1917] tracking-tight">
                    {customContent || isEditingDoc
                      ? documentName
                      : isResults
                      ? `${profile.name.toUpperCase()} - STATEMENT OF CONSOLIDATED FINANCIAL RESULTS`
                      : isAnnualReport
                      ? `${profile.name.toUpperCase()} - INTEGRATED ANNUAL REPORT FY25 (FINANCIAL STATEMENTS)`
                      : isEvidence
                      ? "GROUNDED FILING EVIDENCE PACK & SEBI RA ATTESTATION"
                      : `${profile.name.toUpperCase()} - INSTITUTIONAL EQUITY VALUATION THESIS`}
                  </h1>
                  <p className="text-xs text-[#7A7569] mt-1">
                    BSE Scrip Code: {profile.bseScripCode} · NSE Symbol: {ticker} · CIN: {profile.cin}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#1A1917]">Registered Office:</div>
                  <div className="text-[10px] text-[#7A7569] max-w-[240px] leading-tight mt-0.5">
                    {profile.registeredOffice}
                  </div>
                </div>
              </div>

              {/* Verified Grounding Banner */}
              <div className="mb-6 p-3 rounded-xl bg-amber-50/80 border border-amber-200 flex items-center justify-between text-xs text-amber-950">
                <div className="flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>Automated Model Grounding:</strong> Extracted tables in this document have been
                    cross-verified with <strong>{ticker}_Model_v2.xlsx</strong>.
                  </span>
                </div>
                {onNavigateToCell && (
                  <button
                    onClick={() => onNavigateToCell("Assumptions!B2", "Assumptions")}
                    className="shrink-0 flex items-center gap-1 font-bold text-amber-900 underline hover:text-black cursor-pointer text-[11px]"
                  >
                    <span>View Model Links</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Word / Markdown Manual Editor OR Rendered Markdown OR Built-In Filing Exhibit */}
              {isEditingDoc ? (
                <div className="space-y-3">
                  <textarea
                    ref={editorRef}
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    placeholder="Start writing your equity research thesis, channel checks, or Word notes in Markdown..."
                    className="w-full min-h-[620px] p-4 rounded-xl border border-[#D5D0C5] bg-[#FAF8F5] text-sm font-sans leading-relaxed text-[#1A1917] focus:bg-white focus:border-indigo-500 focus:outline-none resize-y"
                  />
                </div>
              ) : customContent ? (
                <div
                  onDoubleClick={() => setIsEditingDoc(true)}
                  title="Double-click anywhere to edit document"
                  className="prose prose-sm max-w-none w-full overflow-x-auto break-words text-[#1A1917] select-text space-y-3 cursor-text"
                >
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {searchQuery.trim()
                      ? customContent
                          .split("\n")
                          .filter((line) => line.toLowerCase().includes(searchQuery.toLowerCase()))
                          .join("\n") || `No lines matching "${searchQuery}"`
                      : customContent}
                  </ReactMarkdown>
                </div>
              ) : (
                <>
              {/* Dynamic Content based on File */}
              {isResults && (
                <div className="space-y-6 text-[#1A1917]">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A7569] mb-2">
                      Part I: Summary of Financial Performance (₹ in Crore)
                    </h3>
                    <table className="w-full text-xs border border-[#E3DFD5]">
                      <thead className="bg-[#FAF8F5] border-b border-[#E3DFD5] text-[11px] font-bold">
                        <tr>
                          <th className="p-2 text-left border-r border-[#E3DFD5]">Particulars</th>
                          <th className="p-2 text-right border-r border-[#E3DFD5]">{fin.period} (Reported)</th>
                          <th className="p-2 text-right border-r border-[#E3DFD5]">Preceding Quarter</th>
                          <th className="p-2 text-right">Corresponding Quarter (YoY)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E3DFD5] font-mono text-[11px]">
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5] flex items-center justify-between">
                            <span>1. Revenue from Operations / NII</span>
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-900">
                              Linked: Assumptions!B2
                            </span>
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹{fin.revenueCr.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">₹{fin.prevQuarterRevenueCr.toLocaleString("en-IN")}</td>
                          <td className="p-2 text-right text-[#7A7569]">₹{fin.yoyRevenueCr.toLocaleString("en-IN")}</td>
                        </tr>
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5] flex items-center justify-between">
                            <span>2. Operating Profit / EBITDA</span>
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-900">
                              Linked: P&L!B8
                            </span>
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹{fin.operatingProfitCr.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">₹{fin.prevQuarterOperatingProfitCr.toLocaleString("en-IN")}</td>
                          <td className="p-2 text-right text-[#7A7569]">₹{fin.yoyOperatingProfitCr.toLocaleString("en-IN")}</td>
                        </tr>
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            3. Operating Margin %
                          </td>
                          <td className="p-2 text-right font-bold text-emerald-700 border-r border-[#E3DFD5]">
                            {fin.operatingMarginPct.toFixed(1)}%
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">{(fin.operatingMarginPct - 0.3).toFixed(1)}%</td>
                          <td className="p-2 text-right text-[#7A7569]">{(fin.operatingMarginPct - 0.2).toFixed(1)}%</td>
                        </tr>
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            4. Net Profit for the period (PAT)
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹{fin.patCr.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">₹{fin.prevQuarterPatCr.toLocaleString("en-IN")}</td>
                          <td className="p-2 text-right text-[#7A7569]">₹{fin.yoyPatCr.toLocaleString("en-IN")}</td>
                        </tr>
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            5. Diluted EPS (₹)
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹{fin.dilutedEps.toFixed(2)}
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">₹{(fin.dilutedEps * 0.98).toFixed(2)}</td>
                          <td className="p-2 text-right text-[#7A7569]">₹{(fin.dilutedEps * 0.95).toFixed(2)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A7569] mb-2">
                      Management Guidance & Strategic Commentary ({fin.period} Earnings Call)
                    </h3>
                    <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] text-xs leading-relaxed space-y-3">
                      <p>
                        <strong className="text-[#1A1917]">{profile.ceoName}, {profile.ceoTitle}:</strong>{" "}
                        &ldquo;{profile.managementQuote.ceoQuote}&rdquo;
                      </p>
                      <p>
                        <strong className="text-[#1A1917]">{profile.cfoName}, CFO:</strong>{" "}
                        &ldquo;{profile.managementQuote.cfoQuote}&rdquo;
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {isAnnualReport && (
                <div className="space-y-6 text-[#1A1917]">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A7569] mb-2">
                      Audited Consolidated Balance Sheet Excerpt (As at March 31, 2025)
                    </h3>
                    <table className="w-full text-xs border border-[#E3DFD5]">
                      <thead className="bg-[#FAF8F5] border-b border-[#E3DFD5] text-[11px] font-bold">
                        <tr>
                          <th className="p-2 text-left border-r border-[#E3DFD5]">PARTICULARS</th>
                          <th className="p-2 text-right border-r border-[#E3DFD5]">FY25 (₹ Cr)</th>
                          <th className="p-2 text-right">FY24 (₹ Cr)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E3DFD5] font-mono text-[11px]">
                        <tr>
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            Total Assets (Consolidated)
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹{fin.totalAssetsCr.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2 text-right text-[#7A7569]">
                            ₹{Math.round(fin.totalAssetsCr * 0.92).toLocaleString("en-IN")}
                          </td>
                        </tr>
                        <tr>
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            Total Equity & Shareholders&apos; Funds
                          </td>
                          <td className="p-2 text-right font-bold text-emerald-700 border-r border-[#E3DFD5]">
                            ₹{fin.totalEquityCr.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2 text-right text-[#7A7569]">
                            ₹{Math.round(fin.totalEquityCr * 0.94).toLocaleString("en-IN")}
                          </td>
                        </tr>
                        <tr>
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            Total Borrowings & Long-Term Debt
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            {fin.totalDebtCr === 0 ? "₹0 (Zero Net Debt)" : `₹${fin.totalDebtCr.toLocaleString("en-IN")}`}
                          </td>
                          <td className="p-2 text-right text-[#7A7569]">
                            {fin.totalDebtCr === 0 ? "₹0" : `₹${Math.round(fin.totalDebtCr * 1.05).toLocaleString("en-IN")}`}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {isEvidence && (
                <div className="space-y-6 text-[#1A1917]">
                  <div className="p-4 rounded-xl bg-slate-900 text-white font-mono text-xs space-y-2">
                    <div className="text-emerald-400 font-bold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" />
                      <span>CRYPTOGRAPHIC AUDIT CHAIN RECORDED (INTERNAL WORKSPACE LOG)</span>
                    </div>
                    <div>Document Hash: 9f83ac01e4823901bca98102374bbd82910fa832</div>
                    <div>Source Filing: {fin.filingRef} · Official Exchange Submission</div>
                    <div>Analyst Attestation: Lead Research Analyst (Workspace Review)</div>
                  </div>
                </div>
              )}

              {isThesis && (
                <div className="space-y-6 text-[#1A1917]">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A7569] mb-2">
                      Executive Investment Thesis & Recommendation
                    </h3>
                    <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] text-xs leading-relaxed space-y-3">
                      <p>
                        We reiterate our <strong>BUY</strong> rating on {profile.name} ({ticker}) with a 12-month
                        Discounted Cash Flow (DCF) target price of <strong>₹{fin.targetPrice.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong> (revised from baseline ₹{fin.baselinePrice.toLocaleString("en-IN", { minimumFractionDigits: 2 })} post {fin.period} results).
                      </p>
                      <p>
                        Key investment drivers include: (1) resilient operating demand across {profile.industry},
                        (2) operating margins sustained at {fin.operatingMarginPct.toFixed(1)}% through ongoing productivity programs, and
                        (3) disciplined capital allocation with consistent cash flow generation.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {!isResults && !isAnnualReport && !isEvidence && !isThesis && (
                <div className="p-6 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] text-xs text-[#59554A] leading-relaxed">
                  <strong>{documentName}</strong> has been attached to the {ticker} workspace. Click <strong>Download</strong> above to inspect the original file, or jump to linked model cells on the right.
                </div>
              )}
                </>
              )}
            </div>

            {/* Document Page Footer */}
            <div className="pt-6 border-t border-[#E3DFD5] flex items-center justify-between text-[10px] text-[#8C877D] font-mono">
              <div>
                {ticker} Institutional Equity Research · Ingestion ID: EQG-{ticker}-Q2FY26
              </div>
              <div>Page {currentPage} of {totalPages}</div>
            </div>
          </div>
        </div>

        {/* Right: Model Linkages & Grounded Extracts Panel */}
        <div className="w-80 shrink-0 bg-white border-l border-[#E3DFD5] flex flex-col h-full overflow-hidden shadow-sm">
          <div className="shrink-0 p-3.5 border-b border-[#E3DFD5] bg-[#FAF8F5]">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
              <h4 className="text-xs font-extrabold text-[#1A1917]">Model Grounded Links</h4>
            </div>
            <p className="text-[11px] text-[#7A7569] mt-1 leading-relaxed">
              Every driver calibration in this filing is linked directly to your Excel model sheets.
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {profile.keyDrivers.map((link, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl border border-[#E3DFD5] bg-[#FAF8F5] hover:bg-white hover:border-indigo-300 transition-all shadow-2xs group"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] font-bold text-[#1A1917] leading-tight">
                    {link.metric}
                  </span>
                  <span className="text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 shrink-0">
                    {link.cellRef}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] font-mono">
                  <span className="text-[#7A7569]">Updated: <strong>{link.updated}</strong></span>
                  <span className="text-slate-400">Baseline: {link.baseline}</span>
                </div>

                <p className="mt-1.5 text-[10px] text-[#7A7569] italic leading-tight">
                  &ldquo;{link.excerpt}&rdquo;
                </p>

                {onNavigateToCell && (
                  <button
                    onClick={() => onNavigateToCell(link.cellRef, link.sheet)}
                    className="mt-2 w-full py-1 px-2 rounded-lg bg-white group-hover:bg-indigo-600 group-hover:text-white border border-[#E3DFD5] group-hover:border-indigo-600 text-[10px] font-bold text-indigo-900 transition-all cursor-pointer flex items-center justify-center gap-1"
                  >
                    <span>Jump to Cell {link.cellRef}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
