"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  FileSpreadsheet,
  Upload,
  Download,
  RotateCcw,
  Search,
  Bold,
  Italic,
  Percent,
  IndianRupee,
  Sigma,
  ZoomIn,
  ZoomOut,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import type { SheetData, SheetRow } from "./WorkbookDiffViewer";
import { getCompanyProfile } from "@/lib/companies/companyRegistry";

interface InteractiveExcelGridProps {
  ticker: string;
  companyName: string;
  sheetsData?: Record<string, SheetData>;
  onUpdateSheetData?: (sheet: string, updatedRows: SheetRow[]) => void;
  onOpenCitation?: (filingRef: string, page: number) => void;
  onCommitModel?: () => void;
  selectedSheet?: string;
  onSelectSheet?: (sheet: string) => void;
}

export function InteractiveExcelGrid({
  ticker,
  companyName,
  sheetsData,
  onUpdateSheetData,
  onOpenCitation,
  onCommitModel: _onCommitModel,
  selectedSheet,
  onSelectSheet,
}: InteractiveExcelGridProps) {
  // Available sheets from sheetsData or standard fallback
  const sheetNames = useMemo(() => {
    if (sheetsData && Object.keys(sheetsData).length > 0) {
      return Object.keys(sheetsData);
    }
    return ["P&L", "Balance Sheet", "Cash Flow", "Assumptions"];
  }, [sheetsData]);

  // Normalize sheet names between "Income Statement" and "P&L"
  const resolveSheetName = useCallback(
    (name: string | undefined): string => {
      if (!name) return sheetNames[0] || "P&L";
      if (sheetNames.includes(name)) return name;
      if (name === "Income Statement" && sheetNames.includes("P&L")) return "P&L";
      if (name === "P&L" && sheetNames.includes("Income Statement")) return "Income Statement";
      return sheetNames[0] || "P&L";
    },
    [sheetNames]
  );

  const [activeSheetName, setActiveSheetName] = useState<string>(() => resolveSheetName(selectedSheet));

  // Keep activeSheetName synchronized with parent selectedSheet
  useEffect(() => {
    if (selectedSheet) {
      const resolved = resolveSheetName(selectedSheet);
      if (resolved && resolved !== activeSheetName) {
        setActiveSheetName(resolved);
      }
    }
  }, [selectedSheet, resolveSheetName, activeSheetName]);

  // Current sheet data
  const currentSheetData: SheetData = useMemo(() => {
    if (sheetsData && sheetsData[activeSheetName]) {
      return sheetsData[activeSheetName];
    }
    // Fallback: generate default profile sheet rows
    const profile = getCompanyProfile(ticker);
    const fin = profile.financials;
    return {
      modifiedCount: 3,
      rows: [
        {
          rowNum: 1,
          metric: `${profile.name} — Statement of Profit & Loss (₹ Cr)`,
          cellRef: "A1",
          isHeader: true,
          v1: "",
          v2: "",
          v1Formula: "",
          v2Formula: "",
          hasChanged: false,
        },
        {
          rowNum: 2,
          metric: "Revenue from Operations / NII",
          cellRef: "B2",
          v1: Math.round(fin.revenueCr * 0.96).toLocaleString("en-IN"),
          v2: fin.revenueCr.toLocaleString("en-IN"),
          v1Formula: "=Baseline_Forecast",
          v2Formula: "=Disclosed_Actual",
          hasChanged: true,
          delta: `+${Math.round(fin.revenueCr * 0.04).toLocaleString("en-IN")}`,
          isNegative: false,
        },
        {
          rowNum: 3,
          metric: "Operating Profit (EBITDA / PPOP)",
          cellRef: "B3",
          v1: Math.round(fin.operatingProfitCr * 0.95).toLocaleString("en-IN"),
          v2: fin.operatingProfitCr.toLocaleString("en-IN"),
          v1Formula: "=Baseline_Forecast",
          v2Formula: "=Disclosed_Actual",
          hasChanged: true,
          delta: `+${Math.round(fin.operatingProfitCr * 0.05).toLocaleString("en-IN")}`,
          isNegative: false,
        },
        {
          rowNum: 4,
          metric: "Net Profit for the Period (PAT)",
          cellRef: "B4",
          v1: Math.round(fin.patCr * 0.95).toLocaleString("en-IN"),
          v2: fin.patCr.toLocaleString("en-IN"),
          v1Formula: "=Baseline_Forecast",
          v2Formula: "=Disclosed_Actual",
          hasChanged: true,
          delta: `+${Math.round(fin.patCr * 0.05).toLocaleString("en-IN")}`,
          isNegative: false,
        },
      ],
    };
  }, [sheetsData, activeSheetName, ticker]);

  // Selected row index (0-based) and column
  const [selectedRowIndex, setSelectedRowIndex] = useState<number>(1);
  const [selectedCol, setSelectedCol] = useState<"v1" | "v2" | "metric" | "formula">("v2");

  // Keep selection valid when sheet rows change
  useEffect(() => {
    if (selectedRowIndex >= currentSheetData.rows.length) {
      setSelectedRowIndex(Math.max(0, currentSheetData.rows.length - 1));
    }
  }, [currentSheetData.rows.length, selectedRowIndex]);

  const selectedRow: SheetRow | undefined = currentSheetData.rows[selectedRowIndex] || currentSheetData.rows[0];

  // Inline edit state
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editValue, setEditValue] = useState<string>("");
  const editInputRef = useRef<HTMLInputElement>(null);

  // Formula bar state
  const [formulaInput, setFormulaInput] = useState<string>("");

  // Search filter
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Zoom scale: 85%, 100%, 115%
  const [zoomLevel, setZoomLevel] = useState<number>(100);

  // File upload input ref
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);

  // Sync formula bar when selection changes
  useEffect(() => {
    if (selectedRow) {
      const raw = selectedRow.v2Formula || selectedRow.v2 || "";
      setFormulaInput(raw);
      setEditValue(selectedRow.v2 || "");
    }
  }, [selectedRow]);

  // Auto-focus inline edit input when editing starts
  useEffect(() => {
    if (isEditing) {
      setTimeout(() => {
        editInputRef.current?.focus();
        editInputRef.current?.select();
      }, 20);
    }
  }, [isEditing]);

  // Commit cell edit to model and notify parent
  const commitEdit = useCallback(() => {
    if (!isEditing && !formulaInput) return;
    setIsEditing(false);

    if (!selectedRow) return;

    const updatedRows = [...currentSheetData.rows];
    const targetIdx = selectedRowIndex;
    if (targetIdx < 0 || targetIdx >= updatedRows.length) return;

    const valToApply = editValue.trim() || formulaInput.trim() || selectedRow.v2;
    const isFormula = valToApply.startsWith("=");

    // Calculate delta if numeric
    const cleanOld = parseFloat(String(selectedRow.v1).replace(/[^0-9.-]+/g, ""));
    const cleanNew = parseFloat(valToApply.replace(/[^0-9.-]+/g, ""));
    let deltaStr = selectedRow.delta;
    let isNeg = selectedRow.isNegative;

    if (!isNaN(cleanOld) && !isNaN(cleanNew)) {
      const diff = cleanNew - cleanOld;
      isNeg = diff < 0;
      deltaStr = `${diff >= 0 ? "+" : ""}${diff.toLocaleString("en-IN")}`;
    }

    updatedRows[targetIdx] = {
      ...selectedRow,
      v2: valToApply,
      v2Formula: isFormula ? valToApply : selectedRow.v2Formula,
      hasChanged: valToApply !== selectedRow.v1,
      delta: deltaStr,
      isNegative: isNeg,
    };

    if (onUpdateSheetData) {
      onUpdateSheetData(activeSheetName, updatedRows);
    }
  }, [isEditing, formulaInput, editValue, selectedRow, selectedRowIndex, currentSheetData.rows, onUpdateSheetData, activeSheetName]);

  // Reset current sheet back to authoritative baseline
  const handleResetModel = () => {
    if (confirm(`Reset ${ticker} ${activeSheetName} worksheet back to authoritative baseline models?`)) {
      const profile = getCompanyProfile(ticker);
      const fin = profile.financials;
      let freshRows: SheetRow[] = [];

      if (activeSheetName === "Assumptions") {
        freshRows = [
          {
            rowNum: 1,
            metric: `${profile.name} Drivers & Assumptions`,
            cellRef: "A1",
            isHeader: true,
            v1: "",
            v2: "",
            v1Formula: "",
            v2Formula: "",
            hasChanged: false,
          },
          ...profile.keyDrivers.map((driver, idx) => ({
            rowNum: idx + 2,
            metric: driver.metric,
            cellRef: driver.cellRef.split("!")[1] || `B${idx + 2}`,
            v1: driver.baseline,
            v2: driver.updated,
            v1Formula: `=${driver.metric.replace(/[^a-zA-Z0-9]/g, "_")}_v1`,
            v2Formula: `=${driver.metric.replace(/[^a-zA-Z0-9]/g, "_")}_v2`,
            hasChanged: true,
            delta: driver.delta,
            isNegative: driver.delta.startsWith("-"),
          })),
          {
            rowNum: profile.keyDrivers.length + 2,
            metric: "Blended Cost of Capital (WACC)",
            cellRef: `B${profile.keyDrivers.length + 2}`,
            v1: "11.2%",
            v2: "11.2%",
            v1Formula: "=Ke*Equity_Wt + Kd*(1-Tax)*Debt_Wt",
            v2Formula: "=Ke*Equity_Wt + Kd*(1-Tax)*Debt_Wt",
            hasChanged: false,
          },
        ];
      } else {
        freshRows = [
          {
            rowNum: 1,
            metric: `${profile.name} — Statement of Profit & Loss (₹ Cr)`,
            cellRef: "A1",
            isHeader: true,
            v1: "",
            v2: "",
            v1Formula: "",
            v2Formula: "",
            hasChanged: false,
          },
          {
            rowNum: 2,
            metric: "Revenue from Operations / NII",
            cellRef: "B2",
            v1: Math.round(fin.revenueCr * 0.96).toLocaleString("en-IN"),
            v2: fin.revenueCr.toLocaleString("en-IN"),
            v1Formula: "=Baseline_Forecast",
            v2Formula: "=Disclosed_Actual",
            hasChanged: true,
            delta: `+${Math.round(fin.revenueCr * 0.04).toLocaleString("en-IN")}`,
            isNegative: false,
          },
          {
            rowNum: 3,
            metric: "Operating Profit (EBITDA / PPOP)",
            cellRef: "B3",
            v1: Math.round(fin.operatingProfitCr * 0.95).toLocaleString("en-IN"),
            v2: fin.operatingProfitCr.toLocaleString("en-IN"),
            v1Formula: "=Baseline_Forecast",
            v2Formula: "=Disclosed_Actual",
            hasChanged: true,
            delta: `+${Math.round(fin.operatingProfitCr * 0.05).toLocaleString("en-IN")}`,
            isNegative: false,
          },
          {
            rowNum: 4,
            metric: "Net Profit for the Period (PAT)",
            cellRef: "B4",
            v1: Math.round(fin.patCr * 0.95).toLocaleString("en-IN"),
            v2: fin.patCr.toLocaleString("en-IN"),
            v1Formula: "=Baseline_Forecast",
            v2Formula: "=Disclosed_Actual",
            hasChanged: true,
            delta: `+${Math.round(fin.patCr * 0.05).toLocaleString("en-IN")}`,
            isNegative: false,
          },
        ];
      }

      if (onUpdateSheetData) {
        onUpdateSheetData(activeSheetName, freshRows);
      }
    }
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isEditing) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedRowIndex((prev) => Math.min(prev + 1, currentSheetData.rows.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedRowIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      setIsEditing(true);
    }
  };

  // Filter rows based on search
  const filteredRows = useMemo(() => {
    if (!searchQuery.trim()) return currentSheetData.rows;
    const q = searchQuery.toLowerCase();
    return currentSheetData.rows.filter(
      (r) =>
        r.isHeader ||
        r.metric.toLowerCase().includes(q) ||
        r.cellRef.toLowerCase().includes(q) ||
        String(r.v1).toLowerCase().includes(q) ||
        String(r.v2).toLowerCase().includes(q)
    );
  }, [currentSheetData.rows, searchQuery]);

  const selectedCellCoord = selectedRow?.cellRef || `D${selectedRowIndex + 1}`;

  return (
    <div
      className="flex-1 flex flex-col min-h-0 h-full bg-[#FAF8F5] select-none text-[#1A1917] outline-none overflow-hidden"
      onKeyDown={handleKeyDown}
      tabIndex={0}
      ref={gridContainerRef}
    >
      {/* ─── 1. Excel Ribbon Toolbar ───────────────────────────────────────── */}
      <div className="shrink-0 bg-[#F4F1EA] border-b border-[#D5D0C5] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        {/* Left: Quick Actions & Formatting */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {/* File Operations */}
          <input
            type="file"
            ref={fileInputRef}
            accept=".xlsx,.xls"
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-white hover:bg-emerald-50 text-[#1A1917] border border-[#D5D0C5] hover:border-emerald-500 shadow-2xs cursor-pointer transition-all"
            title="Upload and work on real Microsoft Excel (.xlsx) file"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-600" />
            <span className="font-sans">Import Excel</span>
          </button>

          <button
            onClick={() => {
              // Quick export CSV / JSON
              const blob = new Blob([JSON.stringify(currentSheetData, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `${ticker}_${activeSheetName}_Model.json`;
              a.click();
            }}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-white hover:bg-indigo-50 text-[#1A1917] border border-[#D5D0C5] hover:border-indigo-500 shadow-2xs cursor-pointer transition-all"
            title="Download multi-statement model data"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600" />
            <span className="font-sans">Export Model</span>
          </button>

          <div className="h-4 w-px bg-[#D5D0C5] mx-1" />

          {/* Quick format triggers */}
          <button
            onClick={() => {
              if (selectedRow) {
                const clean = String(selectedRow.v2).replace(/[^0-9.-]+/g, "");
                if (clean) {
                  const num = parseFloat(clean);
                  if (!isNaN(num)) {
                    setEditValue(`₹ ${num.toLocaleString("en-IN")}`);
                    commitEdit();
                  }
                }
              }
            }}
            className="flex items-center gap-0.5 px-2 py-1 text-xs font-mono font-bold hover:bg-white text-[#5A554E] rounded transition-all cursor-pointer border border-transparent hover:border-[#D5D0C5]"
            title="Format as Indian Rupee (₹)"
          >
            <IndianRupee className="w-3.5 h-3.5 text-emerald-700" />
            <span>INR</span>
          </button>

          <button
            onClick={() => {
              if (selectedRow) {
                const clean = String(selectedRow.v2).replace(/[^0-9.-]+/g, "");
                if (clean) {
                  setEditValue(`${clean}%`);
                  commitEdit();
                }
              }
            }}
            className="flex items-center gap-0.5 px-2 py-1 text-xs font-mono font-bold hover:bg-white text-[#5A554E] rounded transition-all cursor-pointer border border-transparent hover:border-[#D5D0C5]"
            title="Format as Percentage (%)"
          >
            <Percent className="w-3.5 h-3.5 text-indigo-700" />
            <span>%</span>
          </button>

          <button
            onClick={() => {
              // Quick AutoSum: sum all numeric v2 rows
              let sum = 0;
              currentSheetData.rows.forEach((r) => {
                if (!r.isHeader) {
                  const n = parseFloat(String(r.v2).replace(/[^0-9.-]+/g, ""));
                  if (!isNaN(n)) sum += n;
                }
              });
              alert(`Sum of ${activeSheetName} line items: ₹ ${sum.toLocaleString("en-IN")}`);
            }}
            className="flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded hover:bg-white text-[#5A554E] border border-transparent hover:border-[#D5D0C5] transition-all cursor-pointer"
            title="AutoSum (Σ)"
          >
            <Sigma className="w-3.5 h-3.5 text-indigo-600" />
            <span className="font-mono text-[11px]">AutoSum</span>
          </button>
        </div>

        {/* Right: Search & Reset */}
        <div className="flex items-center gap-2">
          {/* Search metric */}
          <div className="relative">
            <Search className="w-3 h-3 text-[#7A7569] absolute left-2 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find metric or formula..."
              className="pl-7 pr-2 py-1 text-xs bg-white border border-[#D5D0C5] rounded w-44 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <button
            onClick={handleResetModel}
            className="flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 transition-all cursor-pointer"
            title="Reset to authoritative baseline"
          >
            <RotateCcw className="w-3 h-3 text-amber-700" />
            <span className="text-[11px]">Reset</span>
          </button>
        </div>
      </div>

      {/* ─── 2. Excel Formula Bar (fx) ─────────────────────────────────────── */}
      <div className="shrink-0 bg-[#FAF8F5] border-b border-[#D5D0C5] px-3 py-1 flex items-center gap-2 text-xs select-none">
        {/* Name Box (Coordinate) */}
        <div className="w-20 px-2 py-1 bg-white border border-[#D5D0C5] rounded text-center font-mono font-bold text-emerald-900 text-xs shadow-2xs">
          {selectedCellCoord}
        </div>

        {/* fx symbol */}
        <div className="font-serif italic font-bold text-[#7A7569] px-1 text-sm select-none">
          fx
        </div>

        {/* Formula Input */}
        <div className="flex-1 relative">
          <input
            type="text"
            value={formulaInput}
            onChange={(e) => {
              setFormulaInput(e.target.value);
              setEditValue(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitEdit();
                setSelectedRowIndex((r) => Math.min(r + 1, currentSheetData.rows.length - 1));
              }
            }}
            onBlur={commitEdit}
            placeholder={`Enter value or formula for ${selectedCellCoord} (e.g. 254623, =Disclosed_Actual, =C2*1.08)`}
            className="w-full px-2.5 py-1 bg-white border border-[#D5D0C5] rounded text-xs font-mono text-[#1A1917] focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500 focus:outline-none shadow-2xs"
          />
        </div>

        {/* Provenance pill if active row has citation */}
        {selectedRow?.changeDetail?.provenance && (
          <button
            onClick={() => {
              if (onOpenCitation && selectedRow?.changeDetail?.provenance) {
                onOpenCitation(
                  selectedRow.changeDetail.provenance.filingRef,
                  selectedRow.changeDetail.provenance.page
                );
              }
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 font-semibold text-xs transition-all cursor-pointer animate-in fade-in"
            title="Inspect Grounded SEBI/BSE Exchange Filing Evidence"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
            <span className="font-mono text-[11px] font-bold">SEBI Filing Grounded</span>
          </button>
        )}
      </div>

      {/* ─── 3. High-Density Excel Spreadsheet Grid ────────────────────────── */}
      <div
        className="flex-1 min-h-0 overflow-auto bg-white relative font-sans"
        style={{ zoom: `${zoomLevel}%` }}
      >
        <table className="w-full text-xs border-collapse min-w-max select-text">
          {/* Top Column Letter Headers */}
          <thead className="sticky top-0 z-20 bg-[#F4F1EA] shadow-xs border-b border-[#D5D0C5]">
            <tr className="h-7 text-xs font-mono font-semibold text-[#6A655E]">
              {/* Select All Corner */}
              <th className="w-12 bg-[#ECE8DF] border-r border-[#D5D0C5] text-center sticky left-0 z-30 select-none">
                <span className="text-[10px] text-[#8C877D]">◢</span>
              </th>

              {/* Column A: Cell Ref */}
              <th className="w-20 border-r border-[#D5D0C5] px-2 py-1 text-center font-bold text-indigo-900 bg-[#EFECE6]">
                <div className="flex flex-col items-center">
                  <span className="text-xs">A</span>
                  <span className="text-[10px] font-sans font-normal text-[#5A554E]">Cell</span>
                </div>
              </th>

              {/* Column B: Metric */}
              <th className="min-w-[280px] w-96 border-r border-[#D5D0C5] px-3 py-1 text-left font-bold">
                <div className="flex flex-col">
                  <span className="text-xs">B</span>
                  <span className="text-[10px] font-sans font-normal text-[#5A554E]">Line Item / Driver Metric</span>
                </div>
              </th>

              {/* Column C: Baseline v1 */}
              <th className="w-36 border-r border-[#D5D0C5] px-2 py-1 text-right font-bold bg-slate-100/70">
                <div className="flex flex-col items-end">
                  <span className="text-xs">C</span>
                  <span className="text-[10px] font-sans font-normal text-slate-700">Baseline (v1)</span>
                </div>
              </th>

              {/* Column D: Updated v2 */}
              <th className="w-36 border-r border-[#D5D0C5] px-2 py-1 text-right font-bold bg-indigo-50/70 text-indigo-950">
                <div className="flex flex-col items-end">
                  <span className="text-xs">D</span>
                  <span className="text-[10px] font-sans font-normal text-indigo-800">Updated (v2)</span>
                </div>
              </th>

              {/* Column E: Variance Delta */}
              <th className="w-28 border-r border-[#D5D0C5] px-2 py-1 text-right font-bold">
                <div className="flex flex-col items-end">
                  <span className="text-xs">E</span>
                  <span className="text-[10px] font-sans font-normal text-[#5A554E]">Variance Δ</span>
                </div>
              </th>

              {/* Column F: Formula */}
              <th className="w-48 border-r border-[#D5D0C5] px-2 py-1 text-left font-bold">
                <div className="flex flex-col">
                  <span className="text-xs">F</span>
                  <span className="text-[10px] font-sans font-normal text-[#5A554E]">Formula (fx)</span>
                </div>
              </th>

              {/* Column G: Audit Provenance */}
              <th className="min-w-[240px] px-3 py-1 text-left font-bold">
                <div className="flex flex-col">
                  <span className="text-xs">G</span>
                  <span className="text-[10px] font-sans font-normal text-[#5A554E]">SEBI Filing Grounding</span>
                </div>
              </th>
            </tr>
          </thead>

          {/* Grid Rows */}
          <tbody>
            {filteredRows.map((row, idx) => {
              const isRowSelected = selectedRowIndex === idx;

              if (row.isHeader) {
                return (
                  <tr key={idx} className="bg-[#EAE6DD]/80 border-b border-[#D5D0C5]">
                    <td className="w-12 px-2 py-1 text-center font-mono text-[10px] text-[#8C877D] border-r border-[#D5D0C5] sticky left-0 z-10 bg-[#ECE8DF]">
                      {row.rowNum}
                    </td>
                    <td className="w-20 px-2 py-1 text-center font-mono text-[10px] text-indigo-900 font-bold border-r border-[#D5D0C5]">
                      {row.cellRef}
                    </td>
                    <td colSpan={6} className="px-3 py-1 font-bold text-xs text-[#1A1917] tracking-wide uppercase">
                      {row.metric}
                    </td>
                  </tr>
                );
              }

              return (
                <tr
                  key={idx}
                  onClick={() => {
                    commitEdit();
                    setSelectedRowIndex(idx);
                  }}
                  className={`h-7 transition-colors cursor-pointer border-b border-[#E0DCD3] ${
                    isRowSelected ? "bg-emerald-50/70" : "hover:bg-[#F9F8F5]"
                  }`}
                >
                  {/* Sticky Row # */}
                  <td
                    className={`w-12 text-center font-mono text-[11px] select-none sticky left-0 z-10 border-r border-[#D5D0C5] ${
                      isRowSelected ? "bg-[#E8F5E9] text-[#107C41] font-bold" : "bg-[#F4F1EA] text-[#6A655E]"
                    }`}
                  >
                    {row.rowNum}
                  </td>

                  {/* Col A: Cell Ref */}
                  <td className="w-20 px-2 py-0.5 text-center font-mono text-xs font-bold text-indigo-950 border-r border-[#E0DCD3]">
                    {row.cellRef}
                  </td>

                  {/* Col B: Metric */}
                  <td className="min-w-[280px] w-96 px-3 py-0.5 text-xs text-[#1A1917] font-medium border-r border-[#E0DCD3]">
                    {row.metric}
                  </td>

                  {/* Col C: Baseline v1 */}
                  <td className="w-36 px-2 py-0.5 text-right font-mono text-xs text-[#5A554E] bg-slate-50/50 border-r border-[#E0DCD3]">
                    {row.v1 || "—"}
                  </td>

                  {/* Col D: Updated v2 (Editable Cell) */}
                  <td
                    onDoubleClick={() => {
                      setSelectedRowIndex(idx);
                      setIsEditing(true);
                      setEditValue(row.v2);
                    }}
                    className={`w-36 px-2 py-0.5 text-right font-mono text-xs font-bold border-r border-[#E0DCD3] ${
                      isRowSelected
                        ? "outline-2 outline-[#107C41] -outline-offset-2 z-10 bg-white text-emerald-950"
                        : row.hasChanged
                        ? "bg-indigo-50/60 text-indigo-950"
                        : "text-[#1A1917]"
                    }`}
                  >
                    {isRowSelected && isEditing ? (
                      <input
                        ref={editInputRef}
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={commitEdit}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitEdit();
                          if (e.key === "Escape") setIsEditing(false);
                        }}
                        className="w-full h-full bg-white text-xs font-mono text-[#1A1917] border-none outline-none text-right p-0"
                      />
                    ) : (
                      <div className="flex items-center justify-end gap-1">
                        <span>{row.v2 || "—"}</span>
                        {row.hasChanged && (
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0" />
                        )}
                      </div>
                    )}
                  </td>

                  {/* Col E: Variance Delta */}
                  <td className="w-28 px-2 py-0.5 text-right font-mono text-xs font-bold border-r border-[#E0DCD3]">
                    {row.delta ? (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[11px] ${
                          row.isNegative ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {row.delta}
                      </span>
                    ) : (
                      <span className="text-[#8C877D] font-normal">0.0%</span>
                    )}
                  </td>

                  {/* Col F: Formula */}
                  <td className="w-48 px-2 py-0.5 text-left font-mono text-[11px] text-[#5A554E] truncate max-w-[200px] border-r border-[#E0DCD3]">
                    {row.v2Formula || row.v1Formula || "—"}
                  </td>

                  {/* Col G: Audit Grounding */}
                  <td className="min-w-[240px] px-3 py-0.5 text-left text-[11px] text-[#5A554E]">
                    {row.changeDetail?.provenance ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onOpenCitation && row.changeDetail?.provenance) {
                            onOpenCitation(
                              row.changeDetail.provenance.filingRef,
                              row.changeDetail.provenance.page
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-pointer transition-colors"
                      >
                        <Sparkles className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span className="truncate max-w-[200px] font-medium">
                          {row.changeDetail.provenance.table || row.changeDetail.provenance.excerpt}
                        </span>
                      </button>
                    ) : (
                      <span className="text-[#8C877D] truncate max-w-[200px] inline-block">
                        {row.metric} statutory schedule
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ─── 4. Excel Bottom Multi-Sheet Tab Strip ─────────────────────────── */}
      <div className="shrink-0 bg-[#ECE8DF] border-t border-[#D5D0C5] px-2 py-1 flex items-center justify-between gap-3 overflow-x-auto select-none shadow-xs">
        {/* Left: Sheet Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto py-0.5">
          {sheetNames.map((sheetName) => {
            const isActive = activeSheetName === sheetName;
            const sheetObj = sheetsData ? sheetsData[sheetName] : null;
            const modCount = sheetObj?.modifiedCount || 0;

            return (
              <button
                key={sheetName}
                onClick={() => {
                  commitEdit();
                  setActiveSheetName(sheetName);
                  onSelectSheet?.(sheetName);
                }}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-t-md transition-all cursor-pointer whitespace-nowrap border-b-2 ${
                  isActive
                    ? "bg-white text-emerald-950 font-bold border-[#107C41] shadow-xs"
                    : "bg-[#F4F1EA] text-[#6A655E] border-transparent hover:bg-white/80 hover:text-[#1A1917]"
                }`}
              >
                <FileSpreadsheet
                  className={`w-3.5 h-3.5 ${isActive ? "text-[#107C41]" : "text-[#8C877D]"}`}
                />
                <span>{sheetName}</span>
                {modCount > 0 && (
                  <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                    {modCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right: Quick Stats & Zoom Slider */}
        <div className="flex items-center gap-3 text-xs text-[#6A655E] font-mono shrink-0 pr-2">
          {selectedRow && selectedRow.v2 && (
            <div className="flex items-center gap-2 bg-white px-2 py-0.5 rounded border border-[#D5D0C5]">
              <span className="text-[#8C877D]">SELECTED:</span>
              <span className="font-bold text-[#1A1917]">₹ {selectedRow.v2}</span>
            </div>
          )}

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 bg-white px-1.5 py-0.5 rounded border border-[#D5D0C5]">
            <button
              onClick={() => setZoomLevel((z) => Math.max(75, z - 10))}
              className="p-0.5 hover:text-[#1A1917] cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="text-[10px] font-bold w-9 text-center">{zoomLevel}%</span>
            <button
              onClick={() => setZoomLevel((z) => Math.min(150, z + 10))}
              className="p-0.5 hover:text-[#1A1917] cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          <div className="hidden md:flex items-center gap-1 text-[11px] font-sans text-[#7A7569]">
            <span className="font-semibold text-emerald-800">READY</span>
            <span>·</span>
            <span>{companyName}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
