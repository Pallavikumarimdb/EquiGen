"use client";

import React, { useState } from "react";
import {
  FileSpreadsheet,
  GitCompare,
  Eye,
  Code2,
  Filter,
  Layers,
  ChevronDown,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  ArrowRight,
  Sparkles,
  Download,
  ShieldCheck,
  FileText,
  Edit3,
  Check,
  MessageSquare,
  ExternalLink,
  Info,
  Maximize2,
  Minimize2,
  Bot,
  GitPullRequest,
} from "lucide-react";

export interface CellChangeDetail {
  cellId: string;
  metric: string;
  sheet: string;
  v1Value: string | number;
  v2Value: string | number;
  v1Formula?: string;
  v2Formula?: string;
  delta: string;
  isNegative?: boolean;
  provenance: {
    document: string;
    page: number;
    table: string;
    filingRef: string;
    excerpt: string;
  };
  reason: string;
  userComment?: string;
}

export interface SheetRow {
  rowNum: number;
  metric: string;
  cellRef: string;
  isHeader?: boolean;
  v1: string;
  v2: string;
  v1Formula: string;
  v2Formula: string;
  hasChanged: boolean;
  delta?: string;
  isNegative?: boolean;
  changeDetail?: CellChangeDetail;
}

// Model datasets per company
const MODEL_SHEETS_DATA: Record<
  string,
  Record<
    string,
    {
      rows: SheetRow[];
      modifiedCount: number;
    }
  >
> = {
  INFY: {
    Assumptions: {
      modifiedCount: 2,
      rows: [
        {
          rowNum: 1,
          metric: "Macro & Industry Drivers",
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
          metric: "USD/INR Exchange Rate (FY26E)",
          cellRef: "B2",
          v1: "84.50",
          v2: "84.50",
          v1Formula: "=Input_Fx_USDINR",
          v2Formula: "=Input_Fx_USDINR",
          hasChanged: false,
        },
        {
          rowNum: 3,
          metric: "Global IT Spend Growth %",
          cellRef: "B3",
          v1: "4.5%",
          v2: "4.5%",
          v1Formula: "=Input_Gartner_IT_Spend",
          v2Formula: "=Input_Gartner_IT_Spend",
          hasChanged: false,
        },
        {
          rowNum: 4,
          metric: "Company Operational Assumptions",
          cellRef: "A4",
          isHeader: true,
          v1: "",
          v2: "",
          v1Formula: "",
          v2Formula: "",
          hasChanged: false,
        },
        {
          rowNum: 5,
          metric: "Constant Currency Rev Growth (FY26E)",
          cellRef: "B5",
          v1: "6.2%",
          v2: "4.1%",
          v1Formula: "=CC_Guidance_FY26E",
          v2Formula: "=CC_Guidance_FY26E_Updated",
          hasChanged: true,
          delta: "-210 bps",
          isNegative: true,
          changeDetail: {
            cellId: "Assumptions!B5",
            metric: "Constant Currency Rev Growth (FY26E)",
            sheet: "Assumptions",
            v1Value: "6.2%",
            v2Value: "4.1%",
            v1Formula: "=CC_Guidance_FY26E",
            v2Formula: "=CC_Guidance_FY26E_Updated",
            delta: "-210 bps",
            isNegative: true,
            provenance: {
              document: "Q2FY26_Results.pdf",
              page: 4,
              table: "Table 1.2: Annual Revenue Outlook",
              filingRef: "BSE-500209-Q2FY26-A",
              excerpt: "FY26 revenue growth guidance revised to 3.75%-4.50% in constant currency from prior 5.0%-7.0%.",
            },
            reason: "Management revised FY26 constant-currency growth guidance downward post Q2 commentary citing discretionary tech spending delays.",
            userComment: "Aligned to lower bound of company guidance after BFSI vertical deal slippages.",
          },
        },
        {
          rowNum: 6,
          metric: "Target Operating Margin % (FY26E)",
          cellRef: "B6",
          v1: "21.5%",
          v2: "20.8%",
          v1Formula: "=EBIT_Margin_Guidance",
          v2Formula: "=EBIT_Margin_Guidance_Updated",
          hasChanged: true,
          delta: "-70 bps",
          isNegative: true,
          changeDetail: {
            cellId: "Assumptions!B6",
            metric: "Target Operating Margin % (FY26E)",
            sheet: "Assumptions",
            v1Value: "21.5%",
            v2Value: "20.8%",
            v1Formula: "=EBIT_Margin_Guidance",
            v2Formula: "=EBIT_Margin_Guidance_Updated",
            delta: "-70 bps",
            isNegative: true,
            provenance: {
              document: "Q2FY26_Results.pdf",
              page: 7,
              table: "Table 2.4: Operating Margin Reconciliation",
              filingRef: "BSE-500209-Q2FY26-A",
              excerpt: "Operating margin guidance retained at 20.0%-22.0%; model calibrated to 20.8% factoring phased wage compensation cycle.",
            },
            reason: "Impact of staggered offshore compensation revision and higher subcontractor retention cost in North America.",
          },
        },
        {
          rowNum: 7,
          metric: "Effective Tax Rate % (FY26E)",
          cellRef: "B7",
          v1: "28.5%",
          v2: "28.5%",
          v1Formula: "=Effective_Tax_Rate",
          v2Formula: "=Effective_Tax_Rate",
          hasChanged: false,
        },
        {
          rowNum: 8,
          metric: "Dividend Payout Ratio %",
          cellRef: "B8",
          v1: "85.0%",
          v2: "85.0%",
          v1Formula: "=Capital_Allocation_Policy",
          v2Formula: "=Capital_Allocation_Policy",
          hasChanged: false,
        },
      ],
    },
    "P&L": {
      modifiedCount: 4,
      rows: [
        {
          rowNum: 1,
          metric: "Income Statement (₹ Crore)",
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
          metric: "Revenue from Operations (FY26E)",
          cellRef: "C2",
          v1: "1,64,500",
          v2: "1,58,000",
          v1Formula: "=FY25A_Rev * (1 + Assumptions!B5)",
          v2Formula: "=FY25A_Rev * (1 + Assumptions!B5)",
          hasChanged: true,
          delta: "-3.95%",
          isNegative: true,
          changeDetail: {
            cellId: "P&L!C2",
            metric: "Revenue from Operations (FY26E)",
            sheet: "P&L",
            v1Value: "₹1,64,500 Cr",
            v2Value: "₹1,58,000 Cr",
            v1Formula: "=FY25A_Rev * (1 + Assumptions!B5)",
            v2Formula: "=FY25A_Rev * (1 + Assumptions!B5)",
            delta: "-₹6,500 Cr (-3.95%)",
            isNegative: true,
            provenance: {
              document: "Q2FY26_Results.pdf",
              page: 3,
              table: "Table 1.1: Financial Summary",
              filingRef: "BSE-500209-Q2FY26-A",
              excerpt: "Consolidated revenues for the quarter stood at ₹40,986 Cr (+5.1% YoY, -0.2% QoQ).",
            },
            reason: "Formula cascade: recalculation driven by reduced revenue growth rate assumption in Assumptions!B5.",
            userComment: "Flow-through from Q2 earnings miss in European retail client base.",
          },
        },
        {
          rowNum: 3,
          metric: "Employee Benefit Expenses",
          cellRef: "C3",
          v1: "87,185",
          v2: "85,320",
          v1Formula: "=C2 * 0.530",
          v2Formula: "=C2 * 0.540",
          hasChanged: true,
          delta: "-2.14%",
          isNegative: false,
          changeDetail: {
            cellId: "P&L!C3",
            metric: "Employee Benefit Expenses",
            sheet: "P&L",
            v1Value: "₹87,185 Cr",
            v2Value: "₹85,320 Cr",
            v1Formula: "=C2 * 0.530",
            v2Formula: "=C2 * 0.540",
            delta: "-₹1,865 Cr (-2.14%)",
            isNegative: false,
            provenance: {
              document: "Q2FY26_Results.pdf",
              page: 8,
              table: "Statement of Expenses",
              filingRef: "BSE-500209-Q2FY26-A",
              excerpt: "Employee benefit costs ₹22,140 Cr representing 54.0% of revenues.",
            },
            reason: "Proportionate reduction from lower headcount additions, partially offset by 100bps higher compensation intensity.",
          },
        },
        {
          rowNum: 4,
          metric: "EBITDA",
          cellRef: "C4",
          v1: "45,237",
          v2: "41,238",
          v1Formula: "=C2 - C3 - Other_Expenses",
          v2Formula: "=C2 - C3 - Other_Expenses",
          hasChanged: true,
          delta: "-8.84%",
          isNegative: true,
          changeDetail: {
            cellId: "P&L!C4",
            metric: "EBITDA",
            sheet: "P&L",
            v1Value: "₹45,237 Cr",
            v2Value: "₹41,238 Cr",
            v1Formula: "=C2 - C3 - Other_Expenses",
            v2Formula: "=C2 - C3 - Other_Expenses",
            delta: "-₹3,999 Cr (-8.84%)",
            isNegative: true,
            provenance: {
              document: "Q2FY26_Results.pdf",
              page: 5,
              table: "Operational Performance",
              filingRef: "BSE-500209-Q2FY26-A",
              excerpt: "EBITDA for Q2 was ₹10,480 Cr with an EBITDA margin of 25.6%.",
            },
            reason: "Operating deleverage resulting from lower revenue base coupled with stickier fixed delivery costs.",
          },
        },
        {
          rowNum: 5,
          metric: "Depreciation & Amortisation",
          cellRef: "C5",
          v1: "5,400",
          v2: "5,400",
          v1Formula: "=PP&E * D_Rate",
          v2Formula: "=PP&E * D_Rate",
          hasChanged: false,
        },
        {
          rowNum: 6,
          metric: "EBIT (Operating Profit)",
          cellRef: "C6",
          v1: "39,837",
          v2: "35,838",
          v1Formula: "=C4 - C5",
          v2Formula: "=C4 - C5",
          hasChanged: true,
          delta: "-10.04%",
          isNegative: true,
          changeDetail: {
            cellId: "P&L!C6",
            metric: "EBIT (Operating Profit)",
            sheet: "P&L",
            v1Value: "₹39,837 Cr",
            v2Value: "₹35,838 Cr",
            v1Formula: "=C4 - C5",
            v2Formula: "=C4 - C5",
            delta: "-₹3,999 Cr (-10.04%)",
            isNegative: true,
            provenance: {
              document: "Q2FY26_Results.pdf",
              page: 6,
              table: "Table 2.1: Operating Income",
              filingRef: "BSE-500209-Q2FY26-A",
              excerpt: "Operating income ₹9,010 Cr vs ₹8,920 Cr YoY.",
            },
            reason: "Flow through from lower EBITDA minus unchanged depreciation schedule.",
          },
        },
        {
          rowNum: 7,
          metric: "Finance Costs (Interest)",
          cellRef: "C7",
          v1: "380",
          v2: "380",
          v1Formula: "=Borrowings * Rate",
          v2Formula: "=Borrowings * Rate",
          hasChanged: false,
        },
        {
          rowNum: 8,
          metric: "Other Income",
          cellRef: "C8",
          v1: "3,100",
          v2: "3,100",
          v1Formula: "=Treasury_Yield * Cash_Eq",
          v2Formula: "=Treasury_Yield * Cash_Eq",
          hasChanged: false,
        },
        {
          rowNum: 9,
          metric: "Profit Before Tax (PBT)",
          cellRef: "C9",
          v1: "42,557",
          v2: "38,558",
          v1Formula: "=C6 - C7 + C8",
          v2Formula: "=C6 - C7 + C8",
          hasChanged: true,
          delta: "-9.39%",
          isNegative: true,
        },
        {
          rowNum: 10,
          metric: "Tax Expense",
          cellRef: "C10",
          v1: "12,129",
          v2: "10,989",
          v1Formula: "=C9 * Assumptions!B7",
          v2Formula: "=C9 * Assumptions!B7",
          hasChanged: true,
          delta: "-9.40%",
          isNegative: false,
        },
        {
          rowNum: 11,
          metric: "Profit After Tax (PAT)",
          cellRef: "C11",
          v1: "30,428",
          v2: "27,569",
          v1Formula: "=C9 - C10",
          v2Formula: "=C9 - C10",
          hasChanged: true,
          delta: "-9.39%",
          isNegative: true,
        },
        {
          rowNum: 12,
          metric: "Diluted EPS (₹/share)",
          cellRef: "C12",
          v1: "73.20",
          v2: "66.30",
          v1Formula: "=(C11 * 10^7) / Shares_Out",
          v2Formula: "=(C11 * 10^7) / Shares_Out",
          hasChanged: true,
          delta: "-9.43%",
          isNegative: true,
        },
      ],
    },
    "Cash Flow": {
      modifiedCount: 2,
      rows: [
        {
          rowNum: 1,
          metric: "Cash Flow Statement (₹ Crore)",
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
          metric: "Cash from Operating Activities (CFO)",
          cellRef: "D2",
          v1: "26,800",
          v2: "24,500",
          v1Formula: "=PAT + D&A - Working_Cap_Delta",
          v2Formula: "=PAT + D&A - Working_Cap_Delta",
          hasChanged: true,
          delta: "-8.58%",
          isNegative: true,
          changeDetail: {
            cellId: "Cash Flow!D2",
            metric: "Cash from Operating Activities (CFO)",
            sheet: "Cash Flow",
            v1Value: "₹26,800 Cr",
            v2Value: "₹24,500 Cr",
            v1Formula: "=PAT + D&A - Working_Cap_Delta",
            v2Formula: "=PAT + D&A - Working_Cap_Delta",
            delta: "-₹2,300 Cr (-8.58%)",
            isNegative: true,
            provenance: {
              document: "Q2FY26_Results.pdf",
              page: 11,
              table: "Table 4: Condensed Cash Flow",
              filingRef: "BSE-500209-Q2FY26-A",
              excerpt: "H1 CFO stood at ₹11,940 Cr with conversion ratio at 88% of net profit.",
            },
            reason: "Lower baseline PAT flows directly into operating cash generation.",
          },
        },
        {
          rowNum: 3,
          metric: "Capital Expenditures (Capex)",
          cellRef: "D3",
          v1: "3,200",
          v2: "3,200",
          v1Formula: "=Capex_Budget_FY26E",
          v2Formula: "=Capex_Budget_FY26E",
          hasChanged: false,
        },
        {
          rowNum: 4,
          metric: "Free Cash Flow (FCF)",
          cellRef: "D4",
          v1: "23,600",
          v2: "21,300",
          v1Formula: "=D2 - D3",
          v2Formula: "=D2 - D3",
          hasChanged: true,
          delta: "-9.75%",
          isNegative: true,
        },
        {
          rowNum: 5,
          metric: "Dividends Paid",
          cellRef: "D5",
          v1: "25,860",
          v2: "23,430",
          v1Formula: "=PAT * Assumptions!B8",
          v2Formula: "=PAT * Assumptions!B8",
          hasChanged: true,
          delta: "-9.40%",
          isNegative: false,
        },
      ],
    },
    "Balance Sheet": {
      modifiedCount: 0,
      rows: [
        {
          rowNum: 1,
          metric: "Balance Sheet (₹ Crore)",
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
          metric: "Total Equity & Net Worth",
          cellRef: "E2",
          v1: "92,400",
          v2: "92,400",
          v1Formula: "=Equity_Share_Capital + Reserves",
          v2Formula: "=Equity_Share_Capital + Reserves",
          hasChanged: false,
        },
        {
          rowNum: 3,
          metric: "Total Borrowings (Debt)",
          cellRef: "E3",
          v1: "0",
          v2: "0",
          v1Formula: "=0 (Zero Debt Company)",
          v2Formula: "=0 (Zero Debt Company)",
          hasChanged: false,
        },
        {
          rowNum: 4,
          metric: "Cash, Cash Equivalents & Liquid Investments",
          cellRef: "E4",
          v1: "34,800",
          v2: "34,800",
          v1Formula: "=Cash_Opening + FCF - Dividends",
          v2Formula: "=Cash_Opening + FCF - Dividends",
          hasChanged: false,
        },
      ],
    },
  },
  HDFCBANK: {
    Assumptions: {
      modifiedCount: 0,
      rows: [
        {
          rowNum: 1,
          metric: "Bank Key Drivers",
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
          metric: "Loan Growth % (YoY)",
          cellRef: "B2",
          v1: "14.2%",
          v2: "14.2%",
          v1Formula: "=Loan_Growth_FY26E",
          v2Formula: "=Loan_Growth_FY26E",
          hasChanged: false,
        },
        {
          rowNum: 3,
          metric: "Net Interest Margin (NIM)",
          cellRef: "B3",
          v1: "3.62%",
          v2: "3.62%",
          v1Formula: "=NIM_Guidance",
          v2Formula: "=NIM_Guidance",
          hasChanged: false,
        },
      ],
    },
    "P&L": {
      modifiedCount: 0,
      rows: [
        {
          rowNum: 1,
          metric: "Income Statement (₹ Crore)",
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
          metric: "Net Interest Income (NII)",
          cellRef: "C2",
          v1: "1,17,200",
          v2: "1,17,200",
          v1Formula: "=Advances_Avg * NIM",
          v2Formula: "=Advances_Avg * NIM",
          hasChanged: false,
        },
        {
          rowNum: 3,
          metric: "Profit After Tax (PAT)",
          cellRef: "C3",
          v1: "70,200",
          v2: "70,200",
          v1Formula: "=PBT - Taxes",
          v2Formula: "=PBT - Taxes",
          hasChanged: false,
        },
      ],
    },
  },
};

interface WorkbookDiffViewerProps {
  ticker: string;
  selectedSheet?: string;
  onSelectSheet?: (sheet: string) => void;
  onAskAgent?: (query: string) => void;
  onAskCopilot?: (query: string) => void;
}

export function WorkbookDiffViewer({
  ticker,
  selectedSheet,
  onSelectSheet,
  onAskAgent,
  onAskCopilot,
}: WorkbookDiffViewerProps) {
  const companyData = MODEL_SHEETS_DATA[ticker] || MODEL_SHEETS_DATA.INFY;
  const availableSheets = Object.keys(companyData);

  const [activeSheet, setActiveSheet] = useState<string>(
    selectedSheet && availableSheets.includes(selectedSheet)
      ? selectedSheet
      : availableSheets[0] || "P&L"
  );

  const [diffMode, setDiffMode] = useState<"diff" | "v2" | "v1">("diff");
  const [viewType, setViewType] = useState<"value" | "formula">("value");
  const [filterChangedOnly, setFilterChangedOnly] = useState<boolean>(false);
  const [selectedCell, setSelectedCell] = useState<CellChangeDetail | null>(null);
  const [isEditingComment, setIsEditingComment] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [copiedCell, setCopiedCell] = useState<string | null>(null);
  const [acceptedCells, setAcceptedCells] = useState<Record<string, boolean>>({});
  const [rejectedCells, setRejectedCells] = useState<Record<string, boolean>>({});

  const currentSheetData = companyData[activeSheet] || { rows: [], modifiedCount: 0 };
  const allRows = currentSheetData.rows;

  const displayedRows = filterChangedOnly
    ? allRows.filter((r) => r.isHeader || r.hasChanged)
    : allRows;

  const collapsedCount = allRows.filter((r) => !r.isHeader && !r.hasChanged).length;

  const handleSheetChange = (sheet: string) => {
    setActiveSheet(sheet);
    if (onSelectSheet) onSelectSheet(sheet);
  };

  const handleCellClick = (row: SheetRow) => {
    if (row.changeDetail) {
      setSelectedCell(row.changeDetail);
      setCommentText(row.changeDetail.userComment || "");
      setIsEditingComment(false);
    } else if (row.hasChanged) {
      // Fallback synthetic detail
      const fallback: CellChangeDetail = {
        cellId: `${activeSheet}!${row.cellRef}`,
        metric: row.metric,
        sheet: activeSheet,
        v1Value: row.v1,
        v2Value: row.v2,
        v1Formula: row.v1Formula,
        v2Formula: row.v2Formula,
        delta: row.delta || "",
        isNegative: row.isNegative,
        provenance: {
          document: `${ticker}_Filing.pdf`,
          page: 1,
          table: "Executive Summary",
          filingRef: "EXCHANGE-FILING",
          excerpt: `Metric ${row.metric} recalibrated during regular forecast cycle.`,
        },
        reason: "Recalibrated from quarterly financial filing.",
      };
      setSelectedCell(fallback);
      setCommentText("");
    } else {
      setSelectedCell(null);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedCell(id);
    setTimeout(() => setCopiedCell(null), 2000);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden select-none">
      {/* ─── Top Control Bar (VS Code / Cursor Diff Header) ───────────────────── */}
      <div className="shrink-0 bg-white border-b border-[#E3DFD5] px-4 py-2.5 flex items-center justify-between gap-4">
        {/* Left: Version pills */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F4F1EA] border border-[#E3DFD5] text-[11px] font-mono text-[#4A453E]">
            <span className="w-2 h-2 rounded-full bg-slate-400" />
            <span className="font-semibold">{ticker}_Model_v1.xlsx</span>
            <span className="text-[10px] text-[#8C877D]">(Baseline)</span>
          </div>

          <span className="text-xs text-[#8C877D] font-bold">↔</span>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-mono text-indigo-900">
            <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
            <span className="font-bold">{ticker}_Model_v2.xlsx</span>
            <span className="text-[10px] text-indigo-600 font-semibold">(Updated)</span>
          </div>

          {currentSheetData.modifiedCount > 0 && (
            <div className="flex items-center gap-2 ml-1">
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                {currentSheetData.modifiedCount} cells modified
              </span>
              <button
                type="button"
                onClick={() => {
                  alert("v2 Model changes committed to SHA-256 Change Log!");
                }}
                className="flex items-center gap-1.5 text-xs font-bold px-3 py-1 bg-[#1A1917] hover:bg-[#2C2A26] text-white rounded-lg transition-all cursor-pointer shadow-2xs"
                title="Commit accepted model changes into immutable change log"
              >
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Commit v2 Model</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: View & Diff Toggles */}
        <div className="flex items-center gap-2">
          {/* Diff Mode Switcher */}
          <div className="flex items-center bg-[#F4F1EA] p-0.5 rounded-lg border border-[#E3DFD5]">
            <button
              onClick={() => setDiffMode("diff")}
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                diffMode === "diff"
                  ? "bg-white text-[#1A1917] shadow-xs"
                  : "text-[#7A7569] hover:text-[#1A1917]"
              }`}
              title="Side-by-side diff view"
            >
              <GitCompare className="w-3 h-3" />
              <span>Split Diff</span>
            </button>
            <button
              onClick={() => setDiffMode("v2")}
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                diffMode === "v2"
                  ? "bg-white text-[#1A1917] shadow-xs"
                  : "text-[#7A7569] hover:text-[#1A1917]"
              }`}
              title="Show v2 only"
            >
              <Eye className="w-3 h-3" />
              <span>v2 Only</span>
            </button>
            <button
              onClick={() => setDiffMode("v1")}
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                diffMode === "v1"
                  ? "bg-white text-[#1A1917] shadow-xs"
                  : "text-[#7A7569] hover:text-[#1A1917]"
              }`}
              title="Show baseline v1 only"
            >
              <span>v1 Only</span>
            </button>
          </div>

          {/* Value vs Formula Toggle */}
          <div className="flex items-center bg-[#F4F1EA] p-0.5 rounded-lg border border-[#E3DFD5]">
            <button
              onClick={() => setViewType("value")}
              className={`px-2 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                viewType === "value"
                  ? "bg-white text-[#1A1917] shadow-xs"
                  : "text-[#7A7569] hover:text-[#1A1917]"
              }`}
            >
              Values
            </button>
            <button
              onClick={() => setViewType("formula")}
              className={`flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                viewType === "formula"
                  ? "bg-white text-indigo-700 shadow-xs"
                  : "text-[#7A7569] hover:text-[#1A1917]"
              }`}
            >
              <Code2 className="w-3 h-3" />
              <span>Formulas</span>
            </button>
          </div>

          {/* Filter Changed Rows Only */}
          <button
            onClick={() => setFilterChangedOnly(!filterChangedOnly)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
              filterChangedOnly
                ? "bg-amber-50 text-amber-900 border-amber-300 shadow-xs"
                : "bg-white text-[#5A554E] border-[#E3DFD5] hover:border-[#1A1917]"
            }`}
            title="Toggle changed rows only"
          >
            <Filter className="w-3 h-3" />
            <span>Changed Only</span>
          </button>
        </div>
      </div>

      {/* ─── Sheet Tabs Bar ───────────────────────────────────────────────────── */}
      <div className="shrink-0 bg-[#F4F1EA] border-b border-[#E3DFD5] px-4 flex items-center gap-1 overflow-x-auto">
        {availableSheets.map((sheet) => {
          const modCount = companyData[sheet]?.modifiedCount || 0;
          const isActive = activeSheet === sheet;
          return (
            <button
              key={sheet}
              onClick={() => handleSheetChange(sheet)}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                isActive
                  ? "border-indigo-600 text-indigo-900 bg-white font-bold"
                  : "border-transparent text-[#7A7569] hover:text-[#1A1917] hover:bg-[#EAE6DD]"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#8C877D]" />
              <span>{sheet}</span>
              {modCount > 0 && (
                <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded-full bg-amber-200 text-amber-900">
                  {modCount} ✏️
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ─── Main Workspace: Split Grid + Docked Inspector ────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Spreadsheets Diff Table */}
        <div className="flex-1 flex flex-col overflow-y-auto">
          {/* Collapsed Rows Banner (if changed-only filter active) */}
          {filterChangedOnly && collapsedCount > 0 && (
            <div className="bg-amber-50/70 border-b border-amber-200 px-4 py-1.5 flex items-center justify-between text-xs text-amber-900 font-medium">
              <span className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-amber-600" />
                <span>Showing only modified rows. {collapsedCount} unchanged rows are hidden.</span>
              </span>
              <button
                onClick={() => setFilterChangedOnly(false)}
                className="text-[11px] font-bold text-amber-800 underline hover:text-amber-950 cursor-pointer"
              >
                Expand all
              </button>
            </div>
          )}

          <table className="w-full text-xs border-collapse">
            {/* Table Header */}
            <thead className="sticky top-0 bg-[#F4F1EA] border-b border-[#E3DFD5] z-10 shadow-xs">
              <tr className="text-[10px] font-bold text-[#7A7569] uppercase tracking-wider">
                <th className="w-10 px-2 py-2 text-center border-r border-[#E3DFD5]">#</th>
                <th className="w-16 px-2 py-2 text-center border-r border-[#E3DFD5]">Cell</th>
                <th className="px-4 py-2 text-left border-r border-[#E3DFD5]">Line Item / Metric</th>

                {/* Left Side: v1 */}
                {(diffMode === "diff" || diffMode === "v1") && (
                  <th className="w-64 px-4 py-2 text-right border-r border-[#E3DFD5] bg-slate-100/60">
                    <div className="flex items-center justify-end gap-1.5">
                      <span>Baseline (v1)</span>
                      <span className="text-[9px] px-1 rounded bg-slate-200 text-slate-700 font-mono">v1</span>
                    </div>
                  </th>
                )}

                {/* Right Side: v2 */}
                {(diffMode === "diff" || diffMode === "v2") && (
                  <th className="w-64 px-4 py-2 text-right border-r border-[#E3DFD5] bg-indigo-50/50">
                    <div className="flex items-center justify-end gap-1.5 text-indigo-950">
                      <span>Updated (v2)</span>
                      <span className="text-[9px] px-1 rounded bg-indigo-200 text-indigo-800 font-mono">v2</span>
                    </div>
                  </th>
                )}

                {/* Delta Column (in diff mode) */}
                {diffMode === "diff" && (
                  <th className="w-28 px-3 py-2 text-right">Δ Variance</th>
                )}
              </tr>
            </thead>

            {/* Table Body */}
            <tbody>
              {displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#8C877D]">
                    No modified rows found in this sheet.
                  </td>
                </tr>
              ) : (
                displayedRows.map((row) => {
                  if (row.isHeader) {
                    return (
                      <tr key={row.rowNum} className="bg-[#EAE6DD]/70 border-b border-[#E3DFD5]">
                        <td className="px-2 py-1.5 text-center font-mono text-[10px] text-[#8C877D] border-r border-[#E3DFD5]">
                          {row.rowNum}
                        </td>
                        <td className="px-2 py-1.5 text-center font-mono text-[10px] text-[#8C877D] border-r border-[#E3DFD5]">
                          {row.cellRef}
                        </td>
                        <td
                          colSpan={diffMode === "diff" ? 4 : 2}
                          className="px-4 py-1.5 font-extrabold text-[#1A1917] uppercase tracking-wider text-[11px]"
                        >
                          {row.metric}
                        </td>
                      </tr>
                    );
                  }

                  const isSelected = selectedCell?.cellId.endsWith(row.cellRef);
                  const isModified = row.hasChanged;

                  return (
                    <tr
                      key={row.rowNum}
                      onClick={() => handleCellClick(row)}
                      className={`border-b border-[#EBE7DF] transition-colors cursor-pointer group ${
                        isSelected
                          ? "bg-indigo-100/70 ring-1 ring-inset ring-indigo-400"
                          : isModified
                          ? "bg-amber-50/40 hover:bg-amber-100/50"
                          : "hover:bg-white"
                      }`}
                    >
                      {/* Row Num */}
                      <td className="px-2 py-2 text-center font-mono text-[10px] text-[#8C877D] border-r border-[#EBE7DF]">
                        {row.rowNum}
                      </td>

                      {/* Cell Address */}
                      <td className="px-2 py-2 text-center font-mono text-[10px] font-bold text-[#5A554E] border-r border-[#EBE7DF]">
                        {row.cellRef}
                      </td>

                      {/* Line Item Metric */}
                      <td className="px-4 py-2 border-r border-[#EBE7DF]">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-medium ${
                              isModified ? "text-[#1A1917] font-semibold" : "text-[#4A453E]"
                            }`}
                          >
                            {row.metric}
                          </span>
                          {isModified && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300">
                              DIFF
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Left: v1 Value / Formula */}
                      {(diffMode === "diff" || diffMode === "v1") && (
                        <td className="px-4 py-2 text-right font-mono tabular-nums border-r border-[#EBE7DF] bg-slate-50/40">
                          {viewType === "value" ? (
                            <span
                              className={`${
                                isModified ? "line-through text-[#8C877D]" : "text-[#3A3632]"
                              }`}
                            >
                              {row.v1 || "—"}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-600">
                              {row.v1Formula || "—"}
                            </span>
                          )}
                        </td>
                      )}

                      {/* Right: v2 Value / Formula */}
                      {(diffMode === "diff" || diffMode === "v2") && (
                        <td className="px-4 py-2 text-right font-mono tabular-nums border-r border-[#EBE7DF] bg-indigo-50/20">
                          {viewType === "value" ? (
                            <span
                              className={`font-semibold ${
                                isModified
                                  ? "text-indigo-950 font-bold bg-indigo-100/80 px-1.5 py-0.5 rounded"
                                  : "text-[#1A1917]"
                              }`}
                            >
                              {row.v2 || "—"}
                            </span>
                          ) : (
                            <span
                              className={`text-[10px] ${
                                isModified ? "text-indigo-700 font-bold" : "text-slate-600"
                              }`}
                            >
                              {row.v2Formula || "—"}
                            </span>
                          )}
                        </td>
                      )}

                      {/* Delta Column */}
                      {diffMode === "diff" && (
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {row.delta ? (
                            <div className="flex items-center justify-end gap-1">
                              {row.isNegative ? (
                                <TrendingDown className="w-3 h-3 text-rose-500 shrink-0" />
                              ) : (
                                <TrendingUp className="w-3 h-3 text-emerald-500 shrink-0" />
                              )}
                              <span
                                className={`font-bold text-[11px] ${
                                  row.isNegative ? "text-rose-600" : "text-emerald-600"
                                }`}
                              >
                                {row.delta}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[#B5B0A6] text-[10px]">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ─── Right: Cell Detail Inspector Panel (Provenance & Reason) ──────── */}
        <div className="w-84 shrink-0 bg-white border-l border-[#E3DFD5] flex flex-col h-full overflow-y-auto">
          {selectedCell ? (
            <div className="p-4 space-y-4">
              {/* Header */}
              <div className="flex items-start justify-between pb-3 border-b border-[#F0EDE6]">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-mono font-bold">
                      {selectedCell.cellId}
                    </span>
                    <span className="text-[10px] font-bold text-[#8C877D] uppercase">
                      Cell Inspector
                    </span>
                  </div>
                  <h4 className="text-xs font-extrabold text-[#1A1917] mt-1">
                    {selectedCell.metric}
                  </h4>
                </div>
                <button
                  onClick={() => setSelectedCell(null)}
                  className="text-xs text-[#8C877D] hover:text-[#1A1917] p-1 rounded hover:bg-[#F4F1EA]"
                >
                  ✕
                </button>
              </div>

              {/* Value Transition Card */}
              <div className="bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl p-3 space-y-2">
                <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">
                  Value Transition
                </span>
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <div className="space-y-0.5">
                    <div className="text-[9px] text-[#8C877D] uppercase">Baseline v1</div>
                    <div className="text-[#6B6560] line-through">{selectedCell.v1Value}</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8C877D] shrink-0" />
                  <div className="space-y-0.5 text-right">
                    <div className="text-[9px] text-indigo-600 font-bold uppercase">Updated v2</div>
                    <div className="text-indigo-900 font-extrabold">{selectedCell.v2Value}</div>
                  </div>
                </div>
                {selectedCell.delta && (
                  <div className="pt-2 border-t border-[#E3DFD5] flex items-center justify-between text-[11px]">
                    <span className="text-[#7A7569]">Variance:</span>
                    <span
                      className={`font-mono font-extrabold ${
                        selectedCell.isNegative ? "text-rose-600" : "text-emerald-600"
                      }`}
                    >
                      {selectedCell.delta}
                    </span>
                  </div>
                )}
              </div>

              {/* Formula comparison */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider flex items-center gap-1">
                  <Code2 className="w-3 h-3 text-[#7A7569]" />
                  <span>Formula Logic</span>
                </span>
                <div className="p-2.5 rounded-lg bg-[#F4F1EA] border border-[#E3DFD5] space-y-1 font-mono text-[10px]">
                  <div className="text-[#7A7569]">
                    <span className="text-[#B5B0A6]">v1: </span>
                    {selectedCell.v1Formula || "Manual input"}
                  </div>
                  <div className="text-indigo-950 font-bold">
                    <span className="text-indigo-500">v2: </span>
                    {selectedCell.v2Formula || "Manual input"}
                  </div>
                </div>
              </div>

              {/* Exchange Filing Provenance */}
              <div className="space-y-2">
                <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  <span>Filing Provenance</span>
                </span>
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-950 text-[11px] truncate">
                      {selectedCell.provenance.document}
                    </span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-200 text-emerald-900">
                      Pg {selectedCell.provenance.page}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-900 italic leading-relaxed border-l-2 border-emerald-400 pl-2">
                    "{selectedCell.provenance.excerpt}"
                  </p>
                  <div className="text-[9px] text-emerald-700 font-mono">
                    Ref: {selectedCell.provenance.filingRef} · {selectedCell.provenance.table}
                  </div>
                </div>
              </div>

              {/* Change Reason & Audit Trail */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">
                  Driver Change Reason
                </span>
                <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] text-xs text-[#3A3632] leading-relaxed">
                  {selectedCell.reason}
                </div>
              </div>

              {/* Analyst Inline Note */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider">
                    Analyst Annotation
                  </span>
                  {!isEditingComment && (
                    <button
                      onClick={() => setIsEditingComment(true)}
                      className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-2.5 h-2.5" />
                      <span>{commentText ? "Edit" : "Add Note"}</span>
                    </button>
                  )}
                </div>

                {isEditingComment ? (
                  <div className="space-y-2">
                    <textarea
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      rows={3}
                      placeholder="Attach your internal note/thesis for this cell change..."
                      className="w-full text-xs p-2 rounded-lg bg-white border border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 text-[#1A1917]"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => setIsEditingComment(false)}
                        className="px-2 py-1 text-[10px] font-semibold text-[#7A7569] hover:bg-[#F4F1EA] rounded"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => {
                          selectedCell.userComment = commentText;
                          setIsEditingComment(false);
                        }}
                        className="px-2.5 py-1 text-[10px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                ) : commentText ? (
                  <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-xs text-[#3A3632] italic">
                    "{commentText}"
                  </div>
                ) : (
                  <div className="text-[11px] text-[#B5B0A6] italic">
                    No custom analyst annotation attached.
                  </div>
                )}
              </div>

              {/* Proposal Decision: Accept / Reject */}
              <div className="pt-2 flex items-center gap-2 border-t border-[#F0EDE6]">
                <button
                  type="button"
                  onClick={() => {
                    setAcceptedCells((prev) => ({ ...prev, [selectedCell.cellId]: true }));
                    setRejectedCells((prev) => ({ ...prev, [selectedCell.cellId]: false }));
                  }}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer ${
                    acceptedCells[selectedCell.cellId]
                      ? "bg-emerald-700 text-white ring-2 ring-emerald-400"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white"
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{acceptedCells[selectedCell.cellId] ? "Accepted ✓" : "Accept Change"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRejectedCells((prev) => ({ ...prev, [selectedCell.cellId]: true }));
                    setAcceptedCells((prev) => ({ ...prev, [selectedCell.cellId]: false }));
                  }}
                  className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    rejectedCells[selectedCell.cellId]
                      ? "bg-rose-100 border border-rose-300 text-rose-800 font-bold"
                      : "bg-white border border-[#DDD9CE] hover:bg-rose-50 hover:border-rose-300 text-[#59554A] hover:text-rose-700"
                  }`}
                >
                  <span>{rejectedCells[selectedCell.cellId] ? "Rejected ✕" : "Reject"}</span>
                </button>
              </div>

              {/* Action Button: Ask Agent */}
              <button
                onClick={() => {
                  const query = `Why did ${selectedCell.metric} change from ${selectedCell.v1Value} to ${selectedCell.v2Value} in ${selectedCell.cellId}?`;
                  if (onAskAgent) {
                    onAskAgent(query);
                  } else if (onAskCopilot) {
                    onAskCopilot(query);
                  }
                }}
                className="w-full py-2 px-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
              >
                <Bot className="w-3.5 h-3.5 text-indigo-600" />
                <span>Ask Agent About This Cell</span>
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#8C877D] space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-[#F4F1EA] flex items-center justify-center text-[#7A7569]">
                <Info className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#1A1917]">Cell Inspector</p>
                <p className="text-[11px] text-[#7A7569] leading-relaxed">
                  Click on any cell in the table to inspect its formula, filing provenance,
                  audit trail, and why it was modified.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
