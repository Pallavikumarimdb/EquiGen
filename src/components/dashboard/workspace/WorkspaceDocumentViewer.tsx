"use client";

import React, { useState } from "react";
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
} from "lucide-react";

export interface WorkspaceDocumentViewerProps {
  ticker: string;
  documentId: string;
  documentName: string;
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
  documentId: _documentId,
  documentName,
  onClose,
  onNavigateToCell,
}: WorkspaceDocumentViewerProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCopied, setIsCopied] = useState(false);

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

  const handleDownload = () => {
    // Generate text/pdf simulation download
    const blob = new Blob(
      [
        `=================================================================\n` +
        `EQUIGEN GROUNDED RESEARCH ATTESTATION: ${documentName}\n` +
        `Company: ${ticker} | Ingestion Date: ${new Date().toISOString()}\n` +
        `Cryptographic Hash: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855\n` +
        `=================================================================\n\n` +
        `Official Filing Document extracted and indexed into EquiGen financial modeling engine.\n` +
        `All tables and driver metrics have been reconciled with SEBI compliance standards.\n`
      ],
      { type: "text/plain" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = documentName.replace(/\.pdf$/, ".txt").replace(/\.docx$/, ".txt");
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden select-none">
      {/* ─── Top Document Reader Ribbon ─────────────────────────────────────── */}
      <div className="shrink-0 bg-white border-b border-[#E3DFD5] px-4 py-2 flex items-center justify-between gap-3 shadow-2xs">
        {/* Left: Document Identity & Badges */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              isPdf
                ? "bg-rose-50 text-rose-600 border border-rose-200"
                : "bg-blue-50 text-blue-600 border border-blue-200"
            }`}
          >
            <FileText className="w-4 h-4" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#1A1917] truncate max-w-[260px]">
                {documentName}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                <span>Verified Ingestion</span>
              </span>
            </div>
            <div className="text-[10px] text-[#7A7569] font-mono truncate">
              {ticker} · {isPdf ? "Official BSE/NSE Filing PDF" : isDocx ? "Living Research Thesis Draft DOCX" : "Research Filing Document"} · Oct 2025
            </div>
          </div>
        </div>

        {/* Center: Page Navigation & Search */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Page Navigator */}
          <div className="flex items-center bg-[#F4F1EA] p-0.5 rounded-lg border border-[#E3DFD5] text-xs">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="p-1 rounded text-[#7A7569] hover:text-[#1A1917] disabled:opacity-30 cursor-pointer"
              title="Previous Page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] font-semibold text-[#1A1917]">
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="p-1 rounded text-[#7A7569] hover:text-[#1A1917] disabled:opacity-30 cursor-pointer"
              title="Next Page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Zoom controls */}
          <div className="flex items-center bg-[#F4F1EA] p-0.5 rounded-lg border border-[#E3DFD5] text-xs">
            <button
              onClick={() => setZoomLevel((z) => Math.max(75, z - 10))}
              className="p-1 rounded text-[#7A7569] hover:text-[#1A1917] cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 font-mono text-[11px] text-[#4A453E]">{zoomLevel}%</span>
            <button
              onClick={() => setZoomLevel((z) => Math.min(150, z + 10))}
              className="p-1 rounded text-[#7A7569] hover:text-[#1A1917] cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quick Search inside document */}
          <div className="relative hidden md:block">
            <Search className="w-3.5 h-3.5 text-[#8C877D] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find in document..."
              className="pl-8 pr-3 py-1 bg-[#F4F1EA] border border-[#E3DFD5] rounded-lg text-xs text-[#1A1917] placeholder-[#8C877D] focus:bg-white focus:outline-none w-36 focus:w-48 transition-all"
            />
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleCopyLink}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-[#F4F1EA] text-[#4A453E] border border-[#E3DFD5] transition-all cursor-pointer shadow-2xs"
            title="Copy document reference link"
          >
            {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isCopied ? "Copied" : "Copy Link"}</span>
          </button>

          <button
            onClick={handleDownload}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-[#F4F1EA] text-[#4A453E] border border-[#E3DFD5] transition-all cursor-pointer shadow-2xs"
            title="Download original file"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600" />
            <span className="hidden sm:inline">Download</span>
          </button>

          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#7A7569] hover:text-[#1A1917] hover:bg-[#F4F1EA] transition-all cursor-pointer"
              title="Close Document Viewer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* ─── Main Content: Split Document Canvas & Model Linkage Panel ──────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Document View Canvas */}
        <div className="flex-1 overflow-y-auto p-6 flex justify-center bg-[#ECE8DF]">
          <div
            style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: "top center" }}
            className="w-full max-w-3xl bg-white rounded-xl shadow-md border border-[#D5D0C5] p-10 min-h-[900px] flex flex-col justify-between transition-transform duration-100"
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
                    {isResults
                      ? "INFOSYS LIMITED - STATEMENT OF CONSOLIDATED FINANCIAL RESULTS"
                      : isAnnualReport
                      ? "INFOSYS LIMITED - INTEGRATED ANNUAL REPORT FY25 (FINANCIAL STATEMENTS)"
                      : isEvidence
                      ? "GROUNDED FILING EVIDENCE PACK & SEBI RA ATTESTATION"
                      : "INFOSYS LIMITED - INSTITUTIONAL EQUITY VALUATION THESIS"}
                  </h1>
                  <p className="text-xs text-[#7A7569] mt-1">
                    BSE Scrip Code: 500209 · NSE Symbol: {ticker} · CIN: L85110KA1981PLC013115
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#1A1917]">Registered Office:</div>
                  <div className="text-[10px] text-[#7A7569] max-w-[200px] leading-tight mt-0.5">
                    Electronics City, Hosur Road, Bengaluru 560 100, India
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
                    onClick={() => onNavigateToCell("Assumptions!B5", "Assumptions")}
                    className="shrink-0 flex items-center gap-1 font-bold text-amber-900 underline hover:text-black cursor-pointer text-[11px]"
                  >
                    <span>View Model Links</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>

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
                          <th className="p-2 text-right border-r border-[#E3DFD5]">Q2 FY26 (Reported)</th>
                          <th className="p-2 text-right border-r border-[#E3DFD5]">Q1 FY26 (Preceding)</th>
                          <th className="p-2 text-right">Q2 FY25 (YoY)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E3DFD5] font-mono text-[11px]">
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5] flex items-center justify-between">
                            <span>1. Revenue from Operations</span>
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-900">
                              Linked: Assumptions!B5
                            </span>
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹40,986
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">₹39,315</td>
                          <td className="p-2 text-right text-[#7A7569]">₹38,994</td>
                        </tr>
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5] flex items-center justify-between">
                            <span>2. Operating Profit (EBIT)</span>
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-900">
                              Linked: P&L!B8
                            </span>
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹8,771
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">₹8,288</td>
                          <td className="p-2 text-right text-[#7A7569]">₹8,274</td>
                        </tr>
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            3. Operating Margin %
                          </td>
                          <td className="p-2 text-right font-bold text-emerald-700 border-r border-[#E3DFD5]">
                            21.4%
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">21.1%</td>
                          <td className="p-2 text-right text-[#7A7569]">21.2%</td>
                        </tr>
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            4. Profit for the period (PAT)
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹6,506
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">₹6,368</td>
                          <td className="p-2 text-right text-[#7A7569]">₹6,212</td>
                        </tr>
                        <tr className="hover:bg-amber-50/50">
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            5. Diluted EPS (₹)
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">
                            ₹15.70
                          </td>
                          <td className="p-2 text-right text-[#7A7569] border-r border-[#E3DFD5]">₹15.37</td>
                          <td className="p-2 text-right text-[#7A7569]">₹14.99</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A7569] mb-2">
                      Management Guidance & Strategic Commentary (Q2 FY26 Earnings Concall)
                    </h3>
                    <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] text-xs leading-relaxed space-y-3">
                      <p>
                        <strong className="text-[#1A1917]">Salil Parekh, CEO & MD:</strong>{" "}
                        &ldquo;We had a strong quarter with broad-based growth across financial services and
                        manufacturing. Large deal TCV for the quarter was $2.4 billion, demonstrating sustained client
                        conviction in our generative AI enterprise capabilities. Accordingly, we are revising our
                        constant-currency revenue growth guidance for FY26 to <strong>3.75% - 4.50%</strong>.&rdquo;
                      </p>
                      <p>
                        <strong className="text-[#1A1917]">Jayesh Sanghrajka, CFO:</strong>{" "}
                        &ldquo;Operating margins improved to 21.4%, driven by disciplined project delivery, operational
                        efficiencies, and optimal onsite-offshore utilization. Free cash flow conversion was 108% of
                        net profit, allowing us to declare an interim dividend of ₹21 per share.&rdquo;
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
                          <th className="p-2 text-left border-r border-[#E3DFD5]">ASSETS</th>
                          <th className="p-2 text-right border-r border-[#E3DFD5]">FY25 (₹ Cr)</th>
                          <th className="p-2 text-right">FY24 (₹ Cr)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E3DFD5] font-mono text-[11px]">
                        <tr>
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            Property, plant and equipment
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">₹17,450</td>
                          <td className="p-2 text-right text-[#7A7569]">₹18,012</td>
                        </tr>
                        <tr>
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            Cash, cash equivalents & liquid investments
                          </td>
                          <td className="p-2 text-right font-bold text-emerald-700 border-r border-[#E3DFD5]">₹18,920</td>
                          <td className="p-2 text-right text-[#7A7569]">₹14,890</td>
                        </tr>
                        <tr>
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            Total Equity & Shareholders&apos; Funds
                          </td>
                          <td className="p-2 text-right font-bold text-indigo-950 border-r border-[#E3DFD5]">₹86,500</td>
                          <td className="p-2 text-right text-[#7A7569]">₹79,420</td>
                        </tr>
                        <tr>
                          <td className="p-2 font-sans font-semibold border-r border-[#E3DFD5]">
                            Total Borrowings (Debt)
                          </td>
                          <td className="p-2 text-right font-bold text-slate-800 border-r border-[#E3DFD5]">₹0 (Zero Debt)</td>
                          <td className="p-2 text-right text-[#7A7569]">₹0</td>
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
                      <span>CRYPTOGRAPHIC AUDIT CHAIN VERIFIED (SEBI RA PROTOCOL)</span>
                    </div>
                    <div>Document Hash: 9f83ac01e4823901bca98102374bbd82910fa832</div>
                    <div>Source Filing: NSE/{ticker}/20251017/RESULTS.PDF</div>
                    <div>Analyst Attestation: Vikram Malhotra (SEBI RA: INH000084321)</div>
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
                        We reiterate our <strong>BUY</strong> rating on {ticker} with a 12-month Discounted Cash Flow
                        (DCF) target price of <strong>₹2,490</strong> (derived from recalibrated Q2 operational drivers).
                      </p>
                      <p>
                        Key investment drivers include: (1) accelerating enterprise digital transformational demand, (2)
                        resilient operating margins at 21.4%+ supported by automation and pyramid rationalisation, and
                        (3) peer-leading cash returns via 85%+ dividend payout policy.
                      </p>
                    </div>
                  </div>
                </div>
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
            {[
              {
                metric: "FY26E Core Revenue Growth",
                cellRef: "Assumptions!B5",
                sheet: "Assumptions",
                filingValue: "10.2%",
                baselineValue: "8.5%",
                excerpt: "Constant currency guidance raised to 3.75%-4.50%",
              },
              {
                metric: "FY26E Operating Margin Target",
                cellRef: "Assumptions!B6",
                sheet: "Assumptions",
                filingValue: "21.4%",
                baselineValue: "21.0%",
                excerpt: "EBIT margins expanded +30 bps sequentially",
              },
              {
                metric: "Quarterly Revenue Output",
                cellRef: "P&L!B8",
                sheet: "P&L",
                filingValue: "₹40,986 Cr",
                baselineValue: "₹39,800 Cr",
                excerpt: "Consolidated revenue from operations reported beat",
              },
              {
                metric: "Annual Dividend Payout Ratio",
                cellRef: "Assumptions!B8",
                sheet: "Assumptions",
                filingValue: "85.0%",
                baselineValue: "80.0%",
                excerpt: "Capital return policy confirmed with interim dividend",
              },
            ].map((link, idx) => (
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
                  <span className="text-[#7A7569]">Filing: <strong>{link.filingValue}</strong></span>
                  <span className="text-slate-400">v1: {link.baselineValue}</span>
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
