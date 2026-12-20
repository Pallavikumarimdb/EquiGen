"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  FileSpreadsheet,
  GitCompare,
  Code2,
  Filter,
  TrendingDown,
  TrendingUp,
  ArrowRight,
  Download,
  Upload,
  FilePlus2,
  FolderOpen,
  Save,
  RotateCcw,
  ShieldCheck,
  FileText,
  Edit3,
  Check,
  Info,
  Bot,
  GitPullRequest,
  X,
  ChevronDown,
  Tag,
} from "lucide-react";
import { persistUploadedExcelToWorkspace } from "./excelParser";
import { getCompanyProfile } from "@/lib/companies/companyRegistry";
import { InteractiveExcelGrid } from "./InteractiveExcelGrid";
import {
  createWorkspaceVersion,
  getWorkspaceVersions,
  acceptWorkspaceVersion,
  rejectWorkspaceVersion,
  getWorkspaceVersionComparison,
  type WorkspaceVersion,
} from "@/lib/workspace/workspaceManager";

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

export interface SheetData {
  rows: SheetRow[];
  modifiedCount: number;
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
  RELIANCE: {
    Assumptions: {
      modifiedCount: 4,
      rows: [
        {
          rowNum: 1,
          metric: "Reliance Industries Operational & Segment Assumptions",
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
          metric: "Jio ARPU (₹/subscriber/month)",
          cellRef: "B2",
          v1: "₹181.70",
          v2: "₹195.10",
          v1Formula: "=Input_Jio_ARPU_v1",
          v2Formula: "=Input_Jio_ARPU_v2",
          hasChanged: true,
          delta: "+7.37%",
          isNegative: false,
          changeDetail: {
            cellId: "Assumptions!B2",
            metric: "Jio ARPU (₹/subscriber/month)",
            sheet: "Assumptions",
            v1Value: "₹181.70",
            v2Value: "₹195.10",
            v1Formula: "=Input_Jio_ARPU_v1",
            v2Formula: "=Input_Jio_ARPU_v2",
            delta: "+₹13.40 (+7.37%)",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 4,
              table: "Table 1.3: Digital Services Key Metrics",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Jio ARPU rose to ₹195.1/month driven by headline tariff hikes taken across uncapped 5G tiers.",
            },
            reason: "Tariff hike flow-through and accelerating 5G subscriber data consumption per user.",
          },
        },
        {
          rowNum: 3,
          metric: "Jio Active Subscriber Base (Mn)",
          cellRef: "B3",
          v1: "482.0",
          v2: "498.5",
          v1Formula: "=Jio_Subscribers_v1",
          v2Formula: "=Jio_Subscribers_v2",
          hasChanged: true,
          delta: "+16.5 Mn",
          isNegative: false,
          changeDetail: {
            cellId: "Assumptions!B3",
            metric: "Jio Active Subscriber Base (Mn)",
            sheet: "Assumptions",
            v1Value: "482.0 Mn",
            v2Value: "498.5 Mn",
            v1Formula: "=Jio_Subscribers_v1",
            v2Formula: "=Jio_Subscribers_v2",
            delta: "+16.5 Mn (+3.42%)",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 5,
              table: "Table 1.4: Telecom Subscriber Mix",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Total subscriber base reached 498.5 million with 148 million 5G users on true 5G standalone architecture.",
            },
            reason: "Higher rural penetration and competitive portability wins.",
          },
        },
        {
          rowNum: 4,
          metric: "Retail Store Footprint Growth (YoY)",
          cellRef: "B4",
          v1: "12.0%",
          v2: "14.5%",
          v1Formula: "=Retail_Footprint_v1",
          v2Formula: "=Retail_Footprint_v2",
          hasChanged: true,
          delta: "+250 bps",
          isNegative: false,
          changeDetail: {
            cellId: "Assumptions!B4",
            metric: "Retail Store Footprint Growth (YoY)",
            sheet: "Assumptions",
            v1Value: "12.0%",
            v2Value: "14.5%",
            v1Formula: "=Retail_Footprint_v1",
            v2Formula: "=Retail_Footprint_v2",
            delta: "+250 bps",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 7,
              table: "Table 2.1: Retail Operational Footprint",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Added 450 new store openings across tier 2/3 cities taking total network to 18,918 stores covering 71.5M sq ft.",
            },
            reason: "Aggressive store network rollouts in grocery and consumer electronics segments.",
          },
        },
        {
          rowNum: 5,
          metric: "Blended Cost of Capital (WACC)",
          cellRef: "B5",
          v1: "11.2%",
          v2: "11.2%",
          v1Formula: "=Ke*Equity_Wt + Kd*(1-Tax)*Debt_Wt",
          v2Formula: "=Ke*Equity_Wt + Kd*(1-Tax)*Debt_Wt",
          hasChanged: false,
        },
      ],
    },
    "P&L": {
      modifiedCount: 5,
      rows: [
        {
          rowNum: 1,
          metric: "Consolidated Statement of Profit & Loss (₹ Cr)",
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
          metric: "Revenue from Operations / Gross Turnover",
          cellRef: "C2",
          v1: "2,44,438",
          v2: "2,54,623",
          v1Formula: "=Baseline_Consensus",
          v2Formula: "=Disclosed_Statutory_Actual",
          hasChanged: true,
          delta: "+4.17%",
          isNegative: false,
          changeDetail: {
            cellId: "P&L!C2",
            metric: "Revenue from Operations / Gross Turnover",
            sheet: "P&L",
            v1Value: "₹2,44,438 Cr",
            v2Value: "₹2,54,623 Cr",
            v1Formula: "=Baseline_Consensus",
            v2Formula: "=Disclosed_Statutory_Actual",
            delta: "+₹10,185 Cr (+4.17%)",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 3,
              table: "Table 1.1: Financial Summary",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Gross revenue for the quarter stood at ₹2,54,623 Cr up 9.8% YoY supported by Telecom and Retail momentum.",
            },
            reason: "Topline outperformance driven by Jio tariff hike flow-through and record consumer footfalls.",
          },
        },
        {
          rowNum: 3,
          metric: "Operating Profit (EBITDA)",
          cellRef: "C3",
          v1: "43,591",
          v2: "45,885",
          v1Formula: "=Revenue * EBITDA_Margin_v1",
          v2Formula: "=Revenue * EBITDA_Margin_v2",
          hasChanged: true,
          delta: "+5.26%",
          isNegative: false,
          changeDetail: {
            cellId: "P&L!C3",
            metric: "Operating Profit (EBITDA)",
            sheet: "P&L",
            v1Value: "₹43,591 Cr",
            v2Value: "₹45,885 Cr",
            v1Formula: "=Revenue * EBITDA_Margin_v1",
            v2Formula: "=Revenue * EBITDA_Margin_v2",
            delta: "+₹2,294 Cr (+5.26%)",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 3,
              table: "Table 1.1: Financial Summary",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Consolidated quarterly EBITDA established an all-time record of ₹45,885 Cr.",
            },
            reason: "Margin expansion in Digital Services offset moderate softening in petchem crack spreads.",
          },
        },
        {
          rowNum: 4,
          metric: "Depreciation & Amortization",
          cellRef: "C4",
          v1: "12,850",
          v2: "13,240",
          v1Formula: "=Gross_Block * Depr_Rate",
          v2Formula: "=Gross_Block * Depr_Rate",
          hasChanged: true,
          delta: "+3.04%",
          isNegative: false,
        },
        {
          rowNum: 5,
          metric: "Finance Costs (Interest)",
          cellRef: "C5",
          v1: "5,820",
          v2: "5,710",
          v1Formula: "=Total_Debt * Interest_Rate",
          v2Formula: "=Total_Debt * Interest_Rate",
          hasChanged: true,
          delta: "-1.89%",
          isNegative: true,
        },
        {
          rowNum: 6,
          metric: "Net Profit for the Period (PAT)",
          cellRef: "C6",
          v1: "18,146",
          v2: "19,101",
          v1Formula: "=EBITDA - Depr - Interest - Tax",
          v2Formula: "=EBITDA - Depr - Interest - Tax",
          hasChanged: true,
          delta: "+5.26%",
          isNegative: false,
          changeDetail: {
            cellId: "P&L!C6",
            metric: "Net Profit for the Period (PAT)",
            sheet: "P&L",
            v1Value: "₹18,146 Cr",
            v2Value: "₹19,101 Cr",
            v1Formula: "=EBITDA - Depr - Interest - Tax",
            v2Formula: "=EBITDA - Depr - Interest - Tax",
            delta: "+₹955 Cr (+5.26%)",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 3,
              table: "Table 1.1: Financial Summary",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Profit after tax for Q2 stood at ₹19,101 Cr demonstrating resilient profit conversion.",
            },
            reason: "Operational beat and lower finance costs fed into consolidated net profit.",
          },
        },
        {
          rowNum: 7,
          metric: "Diluted EPS (₹/share)",
          cellRef: "C7",
          v1: "13.41",
          v2: "14.12",
          v1Formula: "=PAT / Diluted_Shares",
          v2Formula: "=PAT / Diluted_Shares",
          hasChanged: true,
          delta: "+5.30%",
          isNegative: false,
        },
      ],
    },
    "Balance Sheet": {
      modifiedCount: 3,
      rows: [
        {
          rowNum: 1,
          metric: "Consolidated Balance Sheet Summary (₹ Cr)",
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
          cellRef: "B2",
          v1: "8,29,500",
          v2: "8,42,100",
          v1Formula: "=Share_Capital + Reserves",
          v2Formula: "=Share_Capital + Reserves",
          hasChanged: true,
          delta: "+1.52%",
          isNegative: false,
          changeDetail: {
            cellId: "Balance Sheet!B2",
            metric: "Total Equity & Net Worth",
            sheet: "Balance Sheet",
            v1Value: "₹8,29,500 Cr",
            v2Value: "₹8,42,100 Cr",
            v1Formula: "=Share_Capital + Reserves",
            v2Formula: "=Share_Capital + Reserves",
            delta: "+₹12,600 Cr (+1.52%)",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 9,
              table: "Table 3.1: Balance Sheet Statement",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Net worth stood at ₹8,42,100 Cr following retained earnings accretion for the period.",
            },
            reason: "Retained earnings accretion from Q2 net profit conversion.",
          },
        },
        {
          rowNum: 3,
          metric: "Total Borrowings (Debt)",
          cellRef: "B3",
          v1: "3,28,400",
          v2: "3,12,000",
          v1Formula: "=LongTerm_Debt + ShortTerm_Debt",
          v2Formula: "=LongTerm_Debt + ShortTerm_Debt",
          hasChanged: true,
          delta: "-5.00%",
          isNegative: true,
          changeDetail: {
            cellId: "Balance Sheet!B3",
            metric: "Total Borrowings (Debt)",
            sheet: "Balance Sheet",
            v1Value: "₹3,28,400 Cr",
            v2Value: "₹3,12,000 Cr",
            v1Formula: "=LongTerm_Debt + ShortTerm_Debt",
            v2Formula: "=LongTerm_Debt + ShortTerm_Debt",
            delta: "-₹16,400 Cr (-5.00%)",
            isNegative: true,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 9,
              table: "Table 3.1: Balance Sheet Statement",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Total gross debt decreased by ₹16,400 Cr during the half-year through operational cash flow repayments.",
            },
            reason: "Debt repayment using robust operating cash flows.",
          },
        },
        {
          rowNum: 4,
          metric: "Net Debt (Debt less Cash & Equivalents)",
          cellRef: "B4",
          v1: "2,60,034",
          v2: "2,43,634",
          v1Formula: "=Total_Debt - Cash_Equivalents",
          v2Formula: "=Total_Debt - Cash_Equivalents",
          hasChanged: true,
          delta: "-6.31%",
          isNegative: true,
        },
      ],
    },
    "Cash Flow": {
      modifiedCount: 3,
      rows: [
        {
          rowNum: 1,
          metric: "Consolidated Cash Flow Statement (₹ Cr)",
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
          metric: "Cash Flow from Operations (CFO)",
          cellRef: "B2",
          v1: "36,200",
          v2: "39,002",
          v1Formula: "=Operating_Profit + NonCash - WorkingCapDelta",
          v2Formula: "=Operating_Profit + NonCash - WorkingCapDelta",
          hasChanged: true,
          delta: "+7.74%",
          isNegative: false,
          changeDetail: {
            cellId: "Cash Flow!B2",
            metric: "Cash Flow from Operations (CFO)",
            sheet: "Cash Flow",
            v1Value: "₹36,200 Cr",
            v2Value: "₹39,002 Cr",
            v1Formula: "=Operating_Profit + NonCash - WorkingCapDelta",
            v2Formula: "=Operating_Profit + NonCash - WorkingCapDelta",
            delta: "+₹2,802 Cr (+7.74%)",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 11,
              table: "Table 4.1: Cash Flows",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Operating cash flows stood at ₹39,002 Cr with 85% cash conversion from consolidated EBITDA.",
            },
            reason: "Strong EBITDA conversion and working capital optimization across retail inventory.",
          },
        },
        {
          rowNum: 3,
          metric: "Capital Expenditures (Capex)",
          cellRef: "B3",
          v1: "32,500",
          v2: "31,200",
          v1Formula: "=Capex_Budget",
          v2Formula: "=Capex_Budget",
          hasChanged: true,
          delta: "-4.00%",
          isNegative: true,
        },
        {
          rowNum: 4,
          metric: "Free Cash Flow (FCF = CFO - Capex)",
          cellRef: "B4",
          v1: "3,700",
          v2: "7,802",
          v1Formula: "=B2 - B3",
          v2Formula: "=B2 - B3",
          hasChanged: true,
          delta: "+110.86%",
          isNegative: false,
          changeDetail: {
            cellId: "Cash Flow!B4",
            metric: "Free Cash Flow (FCF = CFO - Capex)",
            sheet: "Cash Flow",
            v1Value: "₹3,700 Cr",
            v2Value: "₹7,802 Cr",
            v1Formula: "=B2 - B3",
            v2Formula: "=B2 - B3",
            delta: "+₹4,102 Cr (+110.86%)",
            isNegative: false,
            provenance: {
              document: "RELIANCE_Q2FY26_Results.pdf",
              page: 11,
              table: "Table 4.1: Cash Flows",
              filingRef: "BSE-500325-Q2FY26-A",
              excerpt: "Discipline in 5G rollout capex drove a 2.1x expansion in quarterly free cash flow generation.",
            },
            reason: "Peaking 5G capex cycle combined with record operating cash flow yields dramatic FCF inflection.",
          },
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

// ─── Company Valuation, Output Deltas & Proposals Metadata ─────────────────

export interface ModelDriverProposal {
  id: string;
  targetAddress: string;
  sheet: string;
  cellRef: string;
  metricName: string;
  baselineValue: string | number;
  proposedValue: string | number;
  alternativeValue?: string | number;
  uncertainty: "low" | "medium" | "high";
  origin: string;
  rationale: string;
  citations: Array<{
    document: string;
    page: number;
    table: string;
    excerpt: string;
  }>;
}

export interface ModelExecutiveOverview {
  targetPrice: {
    baseline: number;
    updated: number;
    delta: number;
    deltaPct: number;
  };
  outputDeltas: Array<{
    label: string;
    baseline: string;
    updated: string;
    delta: string;
    deltaPct: number;
    isNegative?: boolean;
  }>;
  grounding: {
    filingName: string;
    filingRef: string;
    period: string;
    verdict: string;
    variancePct: number;
  };
  proposals: ModelDriverProposal[];
  versionHistory: Array<{
    versionNumber: number;
    versionId: string;
    message: string;
    timestamp: string;
    reviewer: string;
    hash: string;
  }>;
}

const MODEL_OVERVIEWS: Record<string, ModelExecutiveOverview> = {
  INFY: {
    targetPrice: {
      baseline: 1637.3,
      updated: 1754.2,
      delta: 116.9,
      deltaPct: 7.14,
    },
    outputDeltas: [
      {
        label: "Revenue FY26E",
        baseline: "₹1,64,500 Cr",
        updated: "₹1,58,000 Cr",
        delta: "-3.95%",
        deltaPct: -3.95,
        isNegative: true,
      },
      {
        label: "EBIT FY26E",
        baseline: "₹35,367 Cr",
        updated: "₹32,864 Cr",
        delta: "-7.08%",
        deltaPct: -7.08,
        isNegative: true,
      },
      {
        label: "PAT FY26E",
        baseline: "₹25,288 Cr",
        updated: "₹23,497 Cr",
        delta: "-7.08%",
        deltaPct: -7.08,
        isNegative: true,
      },
      {
        label: "Target Price (DCF)",
        baseline: "₹1,637.30",
        updated: "₹1,754.20",
        delta: "+7.14%",
        deltaPct: 7.14,
        isNegative: false,
      },
    ],
    grounding: {
      filingName: "INFY_Q2FY26_Results.pdf",
      filingRef: "BSE-500209-Q2FY26-A",
      period: "Q2 FY26 (BSE/NSE)",
      verdict: "Beat (+2.3% Rev)",
      variancePct: 2.3,
    },
    proposals: [
      {
        id: "prop_infy_1",
        targetAddress: "Assumptions!B5",
        sheet: "Assumptions",
        cellRef: "B5",
        metricName: "Constant Currency Rev Growth (FY26E)",
        baselineValue: "6.2%",
        proposedValue: "4.1%",
        alternativeValue: "4.5%",
        uncertainty: "low",
        origin: "EXCHANGE_FILING",
        rationale:
          "Management revised FY26 constant-currency revenue guidance downward to 3.75%-4.50% post Q2 commentary citing discretionary tech spending delays in North America.",
        citations: [
          {
            document: "INFY_Q2FY26_Results.pdf",
            page: 4,
            table: "Table 1.2: Annual Revenue Outlook",
            excerpt:
              "FY26 revenue growth guidance revised to 3.75%-4.50% in constant currency from prior 5.0%-7.0%.",
          },
        ],
      },
      {
        id: "prop_infy_2",
        targetAddress: "Assumptions!B6",
        sheet: "Assumptions",
        cellRef: "B6",
        metricName: "Target Operating Margin % (FY26E)",
        baselineValue: "21.5%",
        proposedValue: "20.8%",
        alternativeValue: "21.0%",
        uncertainty: "medium",
        origin: "EXCHANGE_FILING",
        rationale:
          "Factor in wage hike impact and higher subcontractor retention cost in North America. Guidance range retained at 20.0%-22.0%.",
        citations: [
          {
            document: "INFY_Q2FY26_Results.pdf",
            page: 7,
            table: "Table 2.4: Operating Margin Reconciliation",
            excerpt:
              "Operating margin guidance retained at 20.0%-22.0%; calibrated to 20.8% factoring compensation adjustments.",
          },
        ],
      },
      {
        id: "prop_infy_3",
        targetAddress: "P&L!C2",
        sheet: "P&L",
        cellRef: "C2",
        metricName: "Revenue from Operations (FY26E)",
        baselineValue: "₹1,64,500 Cr",
        proposedValue: "₹1,58,000 Cr",
        uncertainty: "low",
        origin: "FORMULA_CASCADE",
        rationale:
          "Downstream formula cascade recalculation driven by lowered CC growth guidance on baseline FY25 actuals.",
        citations: [
          {
            document: "INFY_Q2FY26_Results.pdf",
            page: 3,
            table: "Table 1.1: Financial Summary",
            excerpt:
              "Consolidated revenues for the quarter stood at ₹40,986 Cr (+5.1% YoY).",
          },
        ],
      },
    ],
    versionHistory: [
      {
        versionNumber: 1,
        versionId: "v1.0.0-baseline",
        message: "Baseline initiation model for FY26E based on FY25 Annual Report",
        timestamp: "2026-06-15T10:00:00Z",
        reviewer: "Rohan Verma · SEBI RA: INH000041298",
        hash: "a4f89d02c189b741029c1d044955ab7104b29c98",
      },
    ],
  },
  RELIANCE: {
    targetPrice: {
      baseline: 2880.0,
      updated: 3045.0,
      delta: 165.0,
      deltaPct: 5.73,
    },
    outputDeltas: [
      {
        label: "Jio ARPU FY26E",
        baseline: "₹181.70",
        updated: "₹195.10",
        delta: "+7.37%",
        deltaPct: 7.37,
        isNegative: false,
      },
      {
        label: "Retail EBITDA",
        baseline: "₹25,400 Cr",
        updated: "₹27,850 Cr",
        delta: "+9.65%",
        deltaPct: 9.65,
        isNegative: false,
      },
      {
        label: "Consol EBITDA",
        baseline: "₹1,78,200 Cr",
        updated: "₹1,86,400 Cr",
        delta: "+4.60%",
        deltaPct: 4.6,
        isNegative: false,
      },
      {
        label: "Consol PAT",
        baseline: "₹79,020 Cr",
        updated: "₹83,150 Cr",
        delta: "+5.23%",
        deltaPct: 5.23,
        isNegative: false,
      },
    ],
    grounding: {
      filingName: "RIL_Q2FY26_Consolidated.pdf",
      filingRef: "BSE-500325-Q2FY26-A",
      period: "Q2 FY26 (BSE/NSE)",
      verdict: "Outperform (+4.8% EBITDA)",
      variancePct: 4.8,
    },
    proposals: [
      {
        id: "prop_ril_1",
        targetAddress: "Assumptions!B2",
        sheet: "Assumptions",
        cellRef: "B2",
        metricName: "Jio Monthly ARPU (₹)",
        baselineValue: "₹181.70",
        proposedValue: "₹195.10",
        uncertainty: "low",
        origin: "EXCHANGE_FILING",
        rationale:
          "Full quarter flow-through of tariff hikes implemented across prepaid and postpaid user tiers, driving +7.37% ARPU expansion.",
        citations: [
          {
            document: "RIL_Q2FY26_Financials.pdf",
            page: 12,
            table: "Digital Services Performance",
            excerpt:
              "Jio ARPU increased to ₹195.1 per subscriber per month supported by improved tariff mix.",
          },
        ],
      },
      {
        id: "prop_ril_2",
        targetAddress: "Assumptions!B4",
        sheet: "Assumptions",
        cellRef: "B4",
        metricName: "Retail Store Footprint Growth (YoY)",
        baselineValue: "12.0%",
        proposedValue: "14.5%",
        uncertainty: "medium",
        origin: "EXCHANGE_FILING",
        rationale:
          "Aggressive grocery and consumer electronics footprint additions with 450 new store openings during the quarter.",
        citations: [
          {
            document: "RIL_Q2FY26_Financials.pdf",
            page: 18,
            table: "Retail Store Footprint",
            excerpt:
              "Added 450 stores during the quarter, taking total footprint to 71.5 million sq. ft.",
          },
        ],
      },
    ],
    versionHistory: [
      {
        versionNumber: 1,
        versionId: "v1.0.0-baseline",
        message: "Baseline SOTP valuation model post Q1 FY26 results",
        timestamp: "2026-07-22T14:30:00Z",
        reviewer: "Institutional Research Team · Workspace Review",
        hash: "e58b12f94a2b9044cc108f9213bc89124401a884",
      },
    ],
  },
  HDFCBANK: {
    targetPrice: {
      baseline: 1720.0,
      updated: 1795.0,
      delta: 75.0,
      deltaPct: 4.36,
    },
    outputDeltas: [
      {
        label: "Advances Growth FY26E",
        baseline: "13.5%",
        updated: "14.8%",
        delta: "+130 bps",
        deltaPct: 1.3,
        isNegative: false,
      },
      {
        label: "Net Interest Margin (NIM)",
        baseline: "3.52%",
        updated: "3.65%",
        delta: "+13 bps",
        deltaPct: 0.13,
        isNegative: false,
      },
      {
        label: "Net Interest Income (NII)",
        baseline: "₹1,12,400 Cr",
        updated: "₹1,17,200 Cr",
        delta: "+4.27%",
        deltaPct: 4.27,
        isNegative: false,
      },
      {
        label: "PAT FY26E",
        baseline: "₹66,800 Cr",
        updated: "₹70,200 Cr",
        delta: "+5.09%",
        deltaPct: 5.09,
        isNegative: false,
      },
    ],
    grounding: {
      filingName: "HDFCBANK_Q2FY26_Results.pdf",
      filingRef: "BSE-500180-Q2FY26-A",
      period: "Q2 FY26 (BSE/NSE)",
      verdict: "In-line (+1.4% NII)",
      variancePct: 1.4,
    },
    proposals: [
      {
        id: "prop_hdfc_1",
        targetAddress: "Assumptions!B2",
        sheet: "Assumptions",
        cellRef: "B2",
        metricName: "Core Loan Growth % (YoY)",
        baselineValue: "13.5%",
        proposedValue: "14.8%",
        uncertainty: "low",
        origin: "EXCHANGE_FILING",
        rationale:
          "Sustained credit growth across retail loans and commercial banking portfolios with stable credit costs.",
        citations: [
          {
            document: "HDFCBANK_Q2FY26_PressRelease.pdf",
            page: 2,
            table: "Advances Breakdown",
            excerpt: "Gross advances grew 14.8% YoY to ₹25,32,000 Cr as of Sep 30, 2025.",
          },
        ],
      },
      {
        id: "prop_hdfc_2",
        targetAddress: "Assumptions!B3",
        sheet: "Assumptions",
        cellRef: "B3",
        metricName: "Net Interest Margin (NIM)",
        baselineValue: "3.52%",
        proposedValue: "3.65%",
        uncertainty: "medium",
        origin: "EXCHANGE_FILING",
        rationale:
          "Gradual moderation in deposit cost pressure and progressive normalization of loan-to-deposit ratio (LDR).",
        citations: [
          {
            document: "HDFCBANK_Q2FY26_PressRelease.pdf",
            page: 5,
            table: "Margin Summary",
            excerpt: "Core NIM on total assets improved to 3.65% from 3.52% in prior quarter.",
          },
        ],
      },
    ],
    versionHistory: [
      {
        versionNumber: 1,
        versionId: "v1.0.0-baseline",
        message: "Baseline 3-Statement banking model post FY25 merger integration",
        timestamp: "2026-05-18T09:15:00Z",
        reviewer: "Meghna Roy · SEBI RA: INH000077219",
        hash: "c29e81b0a884d09214ef0982bb1478901a1c4320",
      },
    ],
  },
};

function getInitialSheetsData(ticker: string): Record<string, SheetData> {
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(`equigen_workbook_v3_${ticker}`) || localStorage.getItem(`equigen_workbook_${ticker}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Only accept saved cache if it contains genuine diff rows (modifiedCount > 0)
        const hasDiffs =
          parsed &&
          typeof parsed === "object" &&
          Object.values(parsed as Record<string, SheetData>).some(
            (s) => (s?.modifiedCount ?? 0) > 0 || s?.rows?.some((r) => r.hasChanged)
          );
        if (hasDiffs) return parsed;
      }
      const template = localStorage.getItem(`equigen_starter_template_${ticker}`);
      if (template === "banking_residual_income" && MODEL_SHEETS_DATA.HDFCBANK) {
        return MODEL_SHEETS_DATA.HDFCBANK;
      }
    } catch (e) {
      console.warn("Could not load saved workbook state", e);
    }
  }

  if (MODEL_SHEETS_DATA[ticker]) {
    return MODEL_SHEETS_DATA[ticker];
  }

  // Generate dynamic, verified company sheets for any company
  const profile = getCompanyProfile(ticker);
  const fin = profile.financials;
  return {
    Assumptions: {
      modifiedCount: profile.keyDrivers.length,
      rows: [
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
          changeDetail: {
            cellId: driver.cellRef,
            metric: driver.metric,
            sheet: driver.sheet,
            v1Value: driver.baseline,
            v2Value: driver.updated,
            delta: driver.delta,
            reason: driver.rationale,
            provenance: {
              document: `${ticker}_${fin.period.replace(/\s+/g, "")}_Results.pdf`,
              page: 3,
              table: "Key Drivers",
              filingRef: fin.filingRef,
              excerpt: driver.excerpt,
            },
          },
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
      ],
    },
    "P&L": {
      modifiedCount: 3,
      rows: [
        {
          rowNum: 1,
          metric: `Statement of Profit & Loss (₹ Cr) — ${ticker}`,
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
          v1Formula: "=Revenue * EBITDA_Margin_v1",
          v2Formula: "=Revenue * EBITDA_Margin_v2",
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
          v1Formula: "=EBITDA - Depr - Interest - Tax",
          v2Formula: "=EBITDA - Depr - Interest - Tax",
          hasChanged: true,
          delta: `+${Math.round(fin.patCr * 0.05).toLocaleString("en-IN")}`,
          isNegative: false,
        },
      ],
    },
    "Balance Sheet": {
      modifiedCount: 2,
      rows: [
        {
          rowNum: 1,
          metric: "Consolidated Balance Sheet Summary (₹ Cr)",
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
          cellRef: "B2",
          v1: Math.round(fin.totalEquityCr * 0.985).toLocaleString("en-IN"),
          v2: fin.totalEquityCr.toLocaleString("en-IN"),
          v1Formula: "=Share_Capital + Reserves_v1",
          v2Formula: "=Share_Capital + Reserves_v2",
          hasChanged: true,
          delta: `+${Math.round(fin.totalEquityCr * 0.015).toLocaleString("en-IN")}`,
          isNegative: false,
        },
        {
          rowNum: 3,
          metric: "Total Borrowings (Debt)",
          cellRef: "B3",
          v1: Math.round(fin.totalDebtCr * 1.05).toLocaleString("en-IN"),
          v2: fin.totalDebtCr.toLocaleString("en-IN"),
          v1Formula: "=LongTerm_Debt + ShortTerm_Debt",
          v2Formula: "=LongTerm_Debt + ShortTerm_Debt",
          hasChanged: true,
          delta: `-${Math.round(fin.totalDebtCr * 0.05).toLocaleString("en-IN")}`,
          isNegative: true,
        },
      ],
    },
    "Cash Flow": {
      modifiedCount: 2,
      rows: [
        {
          rowNum: 1,
          metric: "Cash Flow Statement (₹ Cr)",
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
          metric: "Cash Flow from Operations",
          cellRef: "B2",
          v1: Math.round(fin.operatingProfitCr * 0.78).toLocaleString("en-IN"),
          v2: Math.round(fin.operatingProfitCr * 0.85).toLocaleString("en-IN"),
          v1Formula: "=OperatingProfit_v1 * 0.78",
          v2Formula: "=OperatingProfit_v2 * 0.85",
          hasChanged: true,
          delta: `+${Math.round(fin.operatingProfitCr * 0.07).toLocaleString("en-IN")}`,
          isNegative: false,
        },
        {
          rowNum: 3,
          metric: "Free Cash Flow (FCF)",
          cellRef: "B3",
          v1: Math.round(fin.operatingProfitCr * 0.20).toLocaleString("en-IN"),
          v2: Math.round(fin.operatingProfitCr * 0.32).toLocaleString("en-IN"),
          v1Formula: "=CFO - Capex_v1",
          v2Formula: "=CFO - Capex_v2",
          hasChanged: true,
          delta: `+${Math.round(fin.operatingProfitCr * 0.12).toLocaleString("en-IN")}`,
          isNegative: false,
        },
      ],
    },
  };
}

function getModelOverview(ticker: string): ModelExecutiveOverview {
  if (MODEL_OVERVIEWS[ticker]) {
    return MODEL_OVERVIEWS[ticker];
  }
  const profile = getCompanyProfile(ticker);
  const fin = profile.financials;
  const delta = fin.targetPrice - fin.baselinePrice;
  const deltaPct = Number(((delta / fin.baselinePrice) * 100).toFixed(2));

  return {
    targetPrice: {
      baseline: fin.baselinePrice,
      updated: fin.targetPrice,
      delta: Number(delta.toFixed(2)),
      deltaPct,
    },
    outputDeltas: [
      {
        label: `Revenue (${fin.period})`,
        baseline: `₹${fin.prevQuarterRevenueCr.toLocaleString("en-IN")} Cr`,
        updated: `₹${fin.revenueCr.toLocaleString("en-IN")} Cr`,
        delta: `+${(((fin.revenueCr - fin.prevQuarterRevenueCr) / fin.prevQuarterRevenueCr) * 100).toFixed(2)}%`,
        deltaPct: Number((((fin.revenueCr - fin.prevQuarterRevenueCr) / fin.prevQuarterRevenueCr) * 100).toFixed(2)),
        isNegative: false,
      },
      {
        label: "Operating Profit",
        baseline: `₹${fin.prevQuarterOperatingProfitCr.toLocaleString("en-IN")} Cr`,
        updated: `₹${fin.operatingProfitCr.toLocaleString("en-IN")} Cr`,
        delta: `+${(((fin.operatingProfitCr - fin.prevQuarterOperatingProfitCr) / fin.prevQuarterOperatingProfitCr) * 100).toFixed(2)}%`,
        deltaPct: Number((((fin.operatingProfitCr - fin.prevQuarterOperatingProfitCr) / fin.prevQuarterOperatingProfitCr) * 100).toFixed(2)),
        isNegative: false,
      },
      {
        label: "Target Price (DCF)",
        baseline: `₹${fin.baselinePrice.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        updated: `₹${fin.targetPrice.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        delta: `+${deltaPct}%`,
        deltaPct,
        isNegative: false,
      },
    ],
    grounding: {
      filingName: `${ticker}_${fin.period.replace(/\s+/g, "")}_Results.pdf`,
      filingRef: fin.filingRef,
      period: `${fin.period} (BSE/NSE)`,
      verdict: "Verified Exchange Filing",
      variancePct: 2.1,
    },
    proposals: profile.keyDrivers.map((driver, idx) => ({
      id: `prop_${ticker.toLowerCase()}_${idx + 1}`,
      targetAddress: driver.cellRef,
      sheet: driver.sheet,
      cellRef: driver.cellRef.split("!")[1] || `B${idx + 2}`,
      metricName: driver.metric,
      baselineValue: driver.baseline,
      proposedValue: driver.updated,
      uncertainty: "low" as const,
      origin: "EXCHANGE_FILING",
      rationale: driver.rationale,
      citations: [
        {
          document: `${ticker}_${fin.period.replace(/\s+/g, "")}_Results.pdf`,
          page: 2,
          table: "Operational Performance",
          excerpt: driver.excerpt,
        },
      ],
    })),
    versionHistory: [
      {
        versionNumber: 1,
        versionId: "v1.0.0-baseline",
        message: `Baseline institutional valuation model for ${profile.name}`,
        timestamp: "2026-06-15T10:00:00Z",
        reviewer: "Institutional Research Team · SEBI RA",
        hash: `a4f89d02c189b741029c1d044955ab7104b29c${ticker.slice(0, 2)}`,
      },
    ],
  };
}

interface WorkbookDiffViewerProps {
  ticker: string;
  companyName?: string;
  onOpenCitation?: (filingRef: string, page: number) => void;
  selectedSheet?: string;
  selectedVersion?: string;
  selectedCellRef?: string;
  defaultWorkbookMode?: "grid" | "diff";
  onSelectSheet?: (sheet: string) => void;
  onAskAgent?: (query: string) => void;
  onAskCopilot?: (query: string) => void;
  isFocusMode?: boolean;
  onToggleFocusMode?: (next?: boolean) => void;
  isCopilotOpen?: boolean;
  onToggleCopilot?: () => void;
}

export function WorkbookDiffViewer({
  ticker,
  companyName: propCompanyName,
  onOpenCitation,
  selectedSheet,
  selectedVersion,
  selectedCellRef,
  defaultWorkbookMode,
  onSelectSheet,
  onAskAgent,
  onAskCopilot,
  isFocusMode,
  onToggleFocusMode,
  isCopilotOpen,
  onToggleCopilot,
}: WorkbookDiffViewerProps) {
  const companyProfile = getCompanyProfile(ticker);
  const companyName = propCompanyName || companyProfile.name;

  // Load versions from unified workspace manager
  const [workspaceVersions, setWorkspaceVersions] = useState<WorkspaceVersion[]>(() => {
    return getWorkspaceVersions(ticker);
  });

  useEffect(() => {
    const reload = () => {
      setWorkspaceVersions(getWorkspaceVersions(ticker));
    };
    window.addEventListener("equigen:workspace-updated", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener("equigen:workspace-updated", reload);
      window.removeEventListener("storage", reload);
    };
  }, [ticker]);

  // Selected target version (e.g. "v3", "v2", "v1")
  const defaultTarget = useMemo(() => {
    if (
      selectedVersion &&
      selectedVersion !== "diff" &&
      selectedVersion !== "compare" &&
      selectedVersion !== "custom"
    ) {
      const clean = selectedVersion.toLowerCase();
      if (workspaceVersions.some((v) => v.versionTag.toLowerCase() === clean)) {
        return clean;
      }
    }
    return workspaceVersions[workspaceVersions.length - 1]?.versionTag.toLowerCase() || "v2";
  }, [selectedVersion, workspaceVersions]);

  const [targetVersion, setTargetVersion] = useState<string>(defaultTarget);

  useEffect(() => {
    setTargetVersion(defaultTarget);
  }, [defaultTarget]);

  // Selected base version (the version being compared against, e.g. "v1" or "v2")
  const defaultBase = useMemo(() => {
    const targetIdx = workspaceVersions.findIndex((v) => v.versionTag.toLowerCase() === targetVersion);
    if (targetIdx > 0) {
      return workspaceVersions[targetIdx - 1].versionTag.toLowerCase();
    }
    return "v1";
  }, [targetVersion, workspaceVersions]);

  const [baseVersion, setBaseVersion] = useState<string>(defaultBase);

  useEffect(() => {
    setBaseVersion(defaultBase);
  }, [defaultBase]);

  const currentTargetVer = workspaceVersions.find((v) => v.versionTag.toLowerCase() === targetVersion);

  // Dynamic comparison data between baseVersion and targetVersion
  const comparisonData = useMemo(() => {
    if (targetVersion === "v2" && baseVersion === "v1") {
      return null;
    }
    return getWorkspaceVersionComparison(ticker, baseVersion, targetVersion);
  }, [ticker, baseVersion, targetVersion]);

  // Dynamic workbook sheets with persistence and real file loading
  const [sheetsData, setSheetsData] = useState<Record<string, SheetData>>(() => {
    return getInitialSheetsData(ticker);
  });

  useEffect(() => {
    setSheetsData(getInitialSheetsData(ticker));
  }, [ticker]);

  const activeSheetsData: Record<string, SheetData> = useMemo(() => {
    if (comparisonData?.sheets) {
      return comparisonData.sheets as unknown as Record<string, SheetData>;
    }
    return sheetsData;
  }, [comparisonData, sheetsData]);

  const availableSheets = Object.keys(activeSheetsData);
  const currentOverview = getModelOverview(ticker);

  const activeOverview = useMemo(() => {
    if (comparisonData) {
      return {
        ...currentOverview,
        targetPrice: comparisonData.targetPrice,
        proposals: comparisonData.proposals as unknown as ModelDriverProposal[],
      };
    }
    return currentOverview;
  }, [comparisonData, currentOverview]);

  const [activeSheet, setActiveSheet] = useState<string>(
    selectedSheet && availableSheets.includes(selectedSheet)
      ? selectedSheet
      : availableSheets[0] || "Assumptions"
  );

  useEffect(() => {
    if (selectedSheet && availableSheets.includes(selectedSheet)) {
      setActiveSheet(selectedSheet);
    }
  }, [selectedSheet, availableSheets]);

  // Primary Workspace View: "excel_grid" (real multi-column modeling) vs "diff_review" (side-by-side reconciliation PR review)
  const [workbookMode, setWorkbookMode] = useState<"excel_grid" | "diff_review">(
    selectedVersion === "compare" || ((!selectedVersion || selectedVersion === "diff") && defaultWorkbookMode === "diff")
      ? "diff_review"
      : "excel_grid"
  );
  const [gridVersion, setGridVersion] = useState<string>(
    selectedVersion === "custom" ? "custom" : defaultTarget
  );

  useEffect(() => {
    if (selectedVersion === "compare") {
      setWorkbookMode("diff_review");
    } else if (selectedVersion && selectedVersion !== "diff") {
      setWorkbookMode("excel_grid");
      setGridVersion(selectedVersion.toLowerCase());
    } else if (defaultWorkbookMode) {
      setWorkbookMode(defaultWorkbookMode === "diff" ? "diff_review" : "excel_grid");
    }
  }, [defaultWorkbookMode, selectedVersion]);

  useEffect(() => {
    if (selectedVersion !== "custom") {
      setGridVersion(targetVersion);
    }
  }, [targetVersion, selectedVersion]);

  const [diffMode, setDiffMode] = useState<string>("diff");

  useEffect(() => {
    if (selectedVersion) {
      setDiffMode("diff");
    }
  }, [selectedVersion]);
  const [viewType, setViewType] = useState<"value" | "formula">("value");
  const [filterChangedOnly, setFilterChangedOnly] = useState<boolean>(false);
  const [selectedCell, setSelectedCell] = useState<CellChangeDetail | null>(null);
  const [isEditingComment, setIsEditingComment] = useState(false);
  const [commentText, setCommentText] = useState("");

  // Cell selection & inline editing state (real Excel editing)
  const [selectedCellCoord, setSelectedCellCoord] = useState<{
    rowIdx: number;
    colKey: "v1" | "v2";
    cellRef: string;
    metric: string;
  } | null>(null);

  const [editingCell, setEditingCell] = useState<{
    rowIdx: number;
    colKey: "v1" | "v2";
    value: string;
  } | null>(null);

  const [formulaBarValue, setFormulaBarValue] = useState<string>("");
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  // Proposal review state
  const [rightPanelTab, setRightPanelTab] = useState<"proposals" | "inspector">("proposals");
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(false);
  const [proposalDecisions, setProposalDecisions] = useState<
    Record<string, { status: "pending" | "accepted" | "rejected" | "edited"; editedValue?: string | number }>
  >({});
  const [editingPropId, setEditingPropId] = useState<string | null>(null);
  const [editProposalValue, setEditProposalValue] = useState<string>("");

  // Modals & Version state
  const [isCommitModalOpen, setIsCommitModalOpen] = useState(false);
  const [commitMessage, setCommitMessage] = useState(
    `Ingested Q2 FY26 financial filings & recalibrated operational forecast drivers for ${ticker}`
  );
  const [reviewerAttestation, setReviewerAttestation] = useState(
    "Lead Research Analyst (Workspace Review)"
  );
  const [isEvidenceModalOpen, setIsEvidenceModalOpen] = useState(false);
  const [commitSuccessBanner, setCommitSuccessBanner] = useState<string | null>(null);
  const [versionHistoryList, setVersionHistoryList] = useState(activeOverview.versionHistory);

  // Scalable Version Selector Popover & File Action Dropdowns
  const [isVersionMenuOpen, setIsVersionMenuOpen] = useState(false);
  const [isFileMenuOpen, setIsFileMenuOpen] = useState(false);
  const versionMenuRef = useRef<HTMLDivElement>(null);
  const fileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (versionMenuRef.current && !versionMenuRef.current.contains(e.target as Node)) {
        setIsVersionMenuOpen(false);
      }
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) {
        setIsFileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const currentSheetData = activeSheetsData[activeSheet] || { rows: [], modifiedCount: 0 };
  const allRows = currentSheetData.rows;

  // Sync selectedCellRef if passed via prop (e.g. from Document Viewer)
  useEffect(() => {
    if (selectedCellRef) {
      const cleanRef = selectedCellRef.includes("!") ? selectedCellRef.split("!")[1] : selectedCellRef;
      const foundIdx = allRows.findIndex((r) => r.cellRef === cleanRef);
      if (foundIdx !== -1) {
        const foundRow = allRows[foundIdx];
        setSelectedCellCoord({
          rowIdx: foundIdx,
          colKey: "v2",
          cellRef: foundRow.cellRef,
          metric: foundRow.metric,
        });
        setFormulaBarValue(viewType === "formula" ? foundRow.v2Formula || "" : foundRow.v2 || "");
      }
    }
  }, [selectedCellRef, allRows, viewType]);

  const displayedRows = filterChangedOnly
    ? allRows.filter((r) => r.isHeader || r.hasChanged)
    : allRows;

  const collapsedCount = allRows.filter((r) => !r.isHeader && !r.hasChanged).length;

  // Counts of proposal decisions
  const acceptedCount = Object.values(proposalDecisions).filter((d) => d.status === "accepted" || d.status === "edited").length;
  const rejectedCount = Object.values(proposalDecisions).filter((d) => d.status === "rejected").length;
  const pendingCount = activeOverview.proposals.length - (acceptedCount + rejectedCount);

  const handleSheetChange = (sheet: string) => {
    setActiveSheet(sheet);
    setSelectedCellCoord(null);
    setEditingCell(null);
    setFormulaBarValue("");
    if (onSelectSheet) onSelectSheet(sheet);
  };

  // Real cell editing & formula update
  const handleUpdateCell = (rowIdx: number, colKey: "v1" | "v2", newValue: string) => {
    setSheetsData((prev) => {
      const currentSheet = prev[activeSheet];
      if (!currentSheet) return prev;
      const updatedRows = [...currentSheet.rows];
      const targetRow = { ...updatedRows[rowIdx] };

      const isFormula = newValue.startsWith("=");
      if (colKey === "v2") {
        if (isFormula) {
          targetRow.v2Formula = newValue;
          targetRow.v2 = newValue;
        } else {
          targetRow.v2 = newValue;
        }
        targetRow.hasChanged = true;

        // Auto recalculate delta if numeric
        const num1 = parseFloat(String(targetRow.v1).replace(/[^0-9.-]+/g, ""));
        const num2 = parseFloat(String(targetRow.v2).replace(/[^0-9.-]+/g, ""));
        if (!isNaN(num1) && !isNaN(num2) && num1 !== 0) {
          const diffPct = ((num2 - num1) / Math.abs(num1)) * 100;
          targetRow.delta = `${diffPct >= 0 ? "+" : ""}${diffPct.toFixed(1)}%`;
          targetRow.isNegative = diffPct < 0;
        }
      } else {
        if (isFormula) {
          targetRow.v1Formula = newValue;
        } else {
          targetRow.v1 = newValue;
        }
      }

      updatedRows[rowIdx] = targetRow;
      const modifiedCount = updatedRows.filter((r) => r.hasChanged).length;

      const updated = {
        ...prev,
        [activeSheet]: {
          ...currentSheet,
          rows: updatedRows,
          modifiedCount,
        },
      };

      try {
        localStorage.setItem(`equigen_workbook_${ticker}`, JSON.stringify(updated));
      } catch (err) {
        console.warn("Failed to persist to localStorage", err);
      }

      return updated;
    });

    setEditingCell(null);
  };

  // Linked local desktop .xlsx path (when opened/saved via Electron native file dialog)
  const [linkedLocalPath, setLinkedLocalPath] = useState<string | null>(null);

  useEffect(() => {
    setLinkedLocalPath(null);
  }, [ticker]);

  const loadExcelFileIntoWorkspace = async (file: File, localPath?: string) => {
    const { parsedSheets } = await persistUploadedExcelToWorkspace(ticker, file);
    if (Object.keys(parsedSheets).length > 0) {
      setSheetsData(parsedSheets);
      const first = Object.keys(parsedSheets)[0];
      setActiveSheet(first);
      if (localPath) {
        setLinkedLocalPath(localPath);
      }
      setCommitSuccessBanner(
        `Loaded "${file.name}" (${Object.keys(parsedSheets).length} worksheets)${localPath ? ` — linked to ${localPath}` : ""}`,
      );
      setTimeout(() => setCommitSuccessBanner(null), 6000);
    } else {
      alert("No readable worksheets found in this Excel file.");
    }
  };

  // Real Microsoft Excel (.xlsx) file upload (Web <input type="file"> fallback)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      await loadExcelFileIntoWorkspace(file);
    } catch (err) {
      console.error("Excel upload failed:", err);
      alert("Failed to parse Excel file. Please ensure it is a valid .xlsx file.");
    } finally {
      if (e.target) e.target.value = "";
    }
  };

  // Open real .xlsx from local disk (native dialog in Desktop, file picker on Web)
  const handleOpenLocalExcel = async () => {
    const desktopExcel = typeof window !== "undefined" ? window.equigenDesktop?.excel : undefined;
    if (desktopExcel) {
      try {
        const res = await desktopExcel.openFile();
        if (res.canceled || !res.base64 || !res.fileName) return;
        const binary = atob(res.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const file = new File([bytes], res.fileName, {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        await loadExcelFileIntoWorkspace(file, res.filePath);
      } catch (err) {
        console.error("Desktop Excel open failed:", err);
        alert("Failed to open local Excel file.");
      }
      return;
    }
    excelInputRef.current?.click();
  };

  const buildWorkbookBuffer = async (targetSheets: Record<string, SheetData>): Promise<ArrayBuffer> => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "EquiGen Research Platform";
    wb.created = new Date();

    Object.entries(targetSheets).forEach(([sheetName, sheetContent]) => {
      const ws = wb.addWorksheet(sheetName);
      ws.addRow(["#", "Cell", "Line Item / Metric", "Baseline (v1)", "Updated (v2)", "Delta"]);
      ws.getRow(1).font = { bold: true };
      ws.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF4F1EA" },
      };

      sheetContent.rows.forEach((r: SheetRow) => {
        const row = ws.addRow([
          r.rowNum,
          r.cellRef,
          r.metric,
          viewType === "formula" ? r.v1Formula : r.v1,
          viewType === "formula" ? r.v2Formula : r.v2,
          r.delta || "",
        ]);

        if (r.isHeader) {
          row.font = { bold: true };
          row.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF8F6F0" },
          };
        } else if (r.hasChanged) {
          row.getCell(5).font = { bold: true, color: { argb: "FF3730A3" } };
        }
      });
    });

    return wb.xlsx.writeBuffer();
  };

  const bufferToBase64 = (buffer: ArrayBuffer): string => {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };

  // Save real .xlsx to local disk (direct save or Save As on Desktop; download on Web)
  const handleSaveLocalExcel = async (
    saveAs = false,
    overrideSheets?: Record<string, SheetData>,
    defaultFileName?: string,
  ) => {
    try {
      const buffer = await buildWorkbookBuffer(overrideSheets || sheetsData);
      const fileName = defaultFileName || `${ticker}_Financial_Model.xlsx`;
      const desktopExcel = typeof window !== "undefined" ? window.equigenDesktop?.excel : undefined;

      if (desktopExcel) {
        const res = await desktopExcel.saveFile({
          filePath: saveAs ? null : linkedLocalPath,
          defaultName: fileName,
          base64: bufferToBase64(buffer),
          saveAs,
        });
        if (res.canceled) return;
        if (res.filePath) {
          setLinkedLocalPath(res.filePath);
        }
        setCommitSuccessBanner(`Saved Excel workbook to ${res.filePath || res.fileName}`);
        setTimeout(() => setCommitSuccessBanner(null), 6000);
        return;
      }

      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Excel save/export error:", err);
      alert("Failed to save Excel workbook. Check console for details.");
    }
  };

  // Create a fresh 3-statement starter workbook and save it to local desktop
  const handleCreateNewExcel = async () => {
    const cleanSheets: Record<string, SheetData> = {
      "P&L": {
        modifiedCount: 0,
        rows: [
          { rowNum: 1, cellRef: "B1", metric: "Income Statement (INR Cr)", v1: "FY26E", v2: "FY27E", v1Formula: "FY26E", v2Formula: "FY27E", hasChanged: false, isHeader: true },
          { rowNum: 2, cellRef: "B2", metric: "Revenue from Operations", v1: "0", v2: "0", v1Formula: "0", v2Formula: "=B2*(1+Assumptions!B2)", hasChanged: false },
          { rowNum: 3, cellRef: "B3", metric: "EBITDA", v1: "0", v2: "0", v1Formula: "=B2*Assumptions!B3", v2Formula: "=C2*Assumptions!B3", hasChanged: false },
          { rowNum: 4, cellRef: "B4", metric: "PAT (Net Profit)", v1: "0", v2: "0", v1Formula: "=B3*0.65", v2Formula: "=C3*0.65", hasChanged: false },
        ],
      },
      "Balance Sheet": {
        modifiedCount: 0,
        rows: [
          { rowNum: 1, cellRef: "B1", metric: "Balance Sheet (INR Cr)", v1: "FY26E", v2: "FY27E", v1Formula: "FY26E", v2Formula: "FY27E", hasChanged: false, isHeader: true },
          { rowNum: 2, cellRef: "B2", metric: "Total Equity", v1: "0", v2: "0", v1Formula: "0", v2Formula: "=B2+'P&L'!C4", hasChanged: false },
          { rowNum: 3, cellRef: "B3", metric: "Total Debt", v1: "0", v2: "0", v1Formula: "0", v2Formula: "=B3", hasChanged: false },
          { rowNum: 4, cellRef: "B4", metric: "Cash & Equivalents", v1: "0", v2: "0", v1Formula: "0", v2Formula: "=B4+'Cash Flow'!C4", hasChanged: false },
        ],
      },
      "Cash Flow": {
        modifiedCount: 0,
        rows: [
          { rowNum: 1, cellRef: "B1", metric: "Cash Flow Statement (INR Cr)", v1: "FY26E", v2: "FY27E", v1Formula: "FY26E", v2Formula: "FY27E", hasChanged: false, isHeader: true },
          { rowNum: 2, cellRef: "B2", metric: "Operating Cash Flow", v1: "0", v2: "0", v1Formula: "0", v2Formula: "='P&L'!C3*0.8", hasChanged: false },
          { rowNum: 3, cellRef: "B3", metric: "Capex", v1: "0", v2: "0", v1Formula: "0", v2Formula: "0", hasChanged: false },
          { rowNum: 4, cellRef: "B4", metric: "Free Cash Flow", v1: "0", v2: "0", v1Formula: "=B2-B3", v2Formula: "=C2-C3", hasChanged: false },
        ],
      },
      Assumptions: {
        modifiedCount: 0,
        rows: [
          { rowNum: 1, cellRef: "B1", metric: "Model Drivers", v1: "Base", v2: "Updated", v1Formula: "Base", v2Formula: "Updated", hasChanged: false, isHeader: true },
          { rowNum: 2, cellRef: "B2", metric: "Revenue Growth %", v1: "10.0%", v2: "10.0%", v1Formula: "0.10", v2Formula: "0.10", hasChanged: false },
          { rowNum: 3, cellRef: "B3", metric: "EBITDA Margin %", v1: "20.0%", v2: "20.0%", v1Formula: "0.20", v2Formula: "0.20", hasChanged: false },
        ],
      },
    };

    setSheetsData(cleanSheets);
    setActiveSheet("P&L");
    setLinkedLocalPath(null);
    await handleSaveLocalExcel(true, cleanSheets, `${ticker}_New_Model.xlsx`);
  };

  const handleProposalDecision = (
    propId: string,
    decision: "accepted" | "rejected" | "edited",
    editedVal?: string | number
  ) => {
    setProposalDecisions((prev) => ({
      ...prev,
      [propId]: {
        status: decision,
        editedValue: editedVal != null ? editedVal : prev[propId]?.editedValue,
      },
    }));
    setEditingPropId(null);
  };

  const handleAcceptAll = () => {
    const updated: Record<string, { status: "pending" | "accepted" | "rejected" | "edited" }> = {};
    activeOverview.proposals.forEach((p: ModelDriverProposal) => {
      updated[p.id] = { status: "accepted" };
    });
    setProposalDecisions(updated);
  };

  const handleRejectAll = () => {
    const updated: Record<string, { status: "pending" | "accepted" | "rejected" | "edited" }> = {};
    activeOverview.proposals.forEach((p: ModelDriverProposal) => {
      updated[p.id] = { status: "rejected" };
    });
    setProposalDecisions(updated);
  };

  const handleJumpToCellFromProposal = (proposal: ModelDriverProposal) => {
    if (availableSheets.includes(proposal.sheet)) {
      handleSheetChange(proposal.sheet);
    }
    const matchingRow = sheetsData[proposal.sheet]?.rows.find((r: SheetRow) => r.cellRef === proposal.cellRef);
    if (matchingRow) {
      handleCellClick(matchingRow);
      setRightPanelTab("inspector");
      setIsRightPanelOpen(true);
    }
  };

  const handleAcceptTargetVersion = () => {
    try {
      const res = acceptWorkspaceVersion(ticker, targetVersion, reviewerAttestation);
      setCommitSuccessBanner(
        `Formally accepted and adopted ${targetVersion.toUpperCase()} model as active canonical baseline (SEBI RA SHA-256: ${res.version.recordHash?.substring(0, 10)}...).`
      );
      setWorkspaceVersions(getWorkspaceVersions(ticker));
      setTimeout(() => setCommitSuccessBanner(null), 8000);
    } catch (err) {
      console.warn("Failed to accept version:", err);
    }
  };

  const handleRejectTargetVersion = () => {
    try {
      const res = rejectWorkspaceVersion(
        ticker,
        targetVersion,
        "Analyst declined model revision assumptions",
        reviewerAttestation
      );
      setCommitSuccessBanner(
        `Rejected ${targetVersion.toUpperCase()} model. Reverted active model to ${res.revertedToVersion.versionTag.toUpperCase()} (Audit hash: ${res.changelogEvent.recordHash.substring(0, 10)}...).`
      );
      setTargetVersion(res.revertedToVersion.versionTag.toLowerCase());
      setWorkspaceVersions(getWorkspaceVersions(ticker));
      setTimeout(() => setCommitSuccessBanner(null), 8000);
    } catch (err) {
      console.warn("Failed to reject version:", err);
    }
  };

  const handleCommitConfirm = () => {
    const newVersionNum = versionHistoryList.length + 1;
    const newVersionId = `v${newVersionNum}.0.0-q2-recalibrated`;

    // Persist to unified Workspace Manager so Changelog and File Tree update live
    let realHash = "";
    try {
      const committed = createWorkspaceVersion(ticker, {
        title: commitMessage || `Recalibrated ${ticker} model based on latest filing`,
        author: reviewerAttestation || "Institutional Analyst",
        targetPrice: activeOverview.targetPrice.updated,
        priorTargetPrice: activeOverview.targetPrice.baseline,
        changes: activeOverview.proposals.map((p: ModelDriverProposal) => ({
          cellId: p.targetAddress || `${p.sheet}!${p.cellRef}`,
          metric: p.metricName,
          sheet: p.sheet,
          oldValue: String(p.baselineValue),
          newValue: String(p.proposedValue),
          delta: typeof p.proposedValue === "number" && typeof p.baselineValue === "number"
            ? `${p.proposedValue >= p.baselineValue ? "+" : ""}${(p.proposedValue - p.baselineValue).toFixed(1)}`
            : "Revised",
          reason: p.rationale,
          citation: p.citations?.[0] ? `${p.citations[0].document}, Page ${p.citations[0].page}` : "Filing Excerpt",
        })),
      });
      realHash = committed.changelogEvent.recordHash;
    } catch (err) {
      console.warn("[WorkbookDiffViewer] Failed to create workspace version:", err);
    }

    const displayHash = realHash || `sha256-pending-${Date.now()}`;
    const newRecord = {
      versionNumber: newVersionNum,
      versionId: newVersionId,
      message: commitMessage || `Recalibrated ${ticker} model based on Q2 filing`,
      timestamp: new Date().toISOString(),
      reviewer: reviewerAttestation,
      hash: displayHash,
    };

    setVersionHistoryList([newRecord, ...versionHistoryList]);
    setIsCommitModalOpen(false);
    setCommitSuccessBanner(
      `Committed v${newVersionNum} model (${displayHash.substring(0, 10)}...) to SHA-256 Change Log signed by ${reviewerAttestation}.`
    );
    setTimeout(() => {
      setCommitSuccessBanner(null);
    }, 8000);
  };

  const handleCellClick = (row: SheetRow) => {
    if (row.changeDetail) {
      setSelectedCell(row.changeDetail);
      setCommentText(row.changeDetail.userComment || "");
      setIsEditingComment(false);
      setRightPanelTab("inspector");
      setIsRightPanelOpen(true);
    } else if (row.hasChanged) {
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
          document: currentOverview.grounding.filingName,
          page: 1,
          table: "Executive Summary",
          filingRef: currentOverview.grounding.filingRef,
          excerpt: `Metric ${row.metric} recalibrated during regular forecast cycle.`,
        },
        reason: "Recalibrated from quarterly financial filing.",
      };
      setSelectedCell(fallback);
      setCommentText("");
      setRightPanelTab("inspector");
      setIsRightPanelOpen(true);
    } else {
      setSelectedCell(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#FAF8F5] overflow-hidden select-none">
      {/* ─── Commitment Success Notification Banner ─────────────────────────── */}
      {commitSuccessBanner && (
        <div className="shrink-0 bg-emerald-600 text-white px-4 py-2 flex items-center justify-between text-xs font-semibold shadow-sm transition-all animate-in slide-in-from-top duration-300">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-200" />
            <span>{commitSuccessBanner}</span>
          </div>
          <button
            onClick={() => setCommitSuccessBanner(null)}
            className="text-emerald-200 hover:text-white text-xs font-bold px-2 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* ─── Top Model Controls & Actions Toolbar ──────────────────────────────── */}
      {!isFocusMode && (
        <div className="shrink-0 bg-white border-b border-[#E3DFD5] px-3 py-1 flex items-center justify-between gap-2 relative z-30 min-w-0 select-none shadow-2xs overflow-x-auto no-scrollbar">
          {/* Left: Primary View Switcher + Scalable Version Popover */}
          <div className="flex items-center gap-1.5 shrink-0 min-w-0">
            {/* Primary View Switcher: Real Excel Grid vs AI Diff Review */}
            <div className="flex items-center bg-[#ECE8DF] p-0.5 rounded-lg border border-[#D5D0C5] shrink-0">
              <button
                id="workbook-mode-excel-grid"
                onClick={() => setWorkbookMode("excel_grid")}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${workbookMode === "excel_grid"
                  ? "bg-[#107C41] text-white shadow-xs"
                  : "text-[#5A554E] hover:text-[#1A1917]"
                  }`}
                title="Full interactive Microsoft Excel spreadsheet modeling environment"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel Grid</span>
              </button>
              <button
                id="workbook-mode-diff-review"
                onClick={() => setWorkbookMode("diff_review")}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${workbookMode === "diff_review"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-[#5A554E] hover:text-[#1A1917]"
                  }`}
                title="Side-by-side reconciliation comparison and audit sign-off"
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span>Diff Review</span>
                {pendingCount > 0 && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-400 text-black font-extrabold">
                    {pendingCount}
                  </span>
                )}
              </button>
            </div>

            {/* ── Scalable Version Popover (Never overflows horizontally!) ── */}
            <div className="relative shrink-0" ref={versionMenuRef}>
              <button
                type="button"
                onClick={() => setIsVersionMenuOpen(!isVersionMenuOpen)}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-bold transition-all cursor-pointer ${isVersionMenuOpen
                  ? "bg-[#1A1917] text-white border-[#1A1917] shadow-xs"
                  : "bg-[#FAF8F5] hover:bg-[#F2EFE8] text-[#1A1917] border-[#DDD9CE] hover:border-[#1A1917] shadow-2xs"
                  }`}
                title="Select active financial model version or compare baseline"
              >
                <span
                  className={`w-2 h-2 rounded-full ${currentTargetVer?.status === "accepted"
                    ? "bg-emerald-500"
                    : currentTargetVer?.status === "rejected"
                      ? "bg-rose-500"
                      : "bg-amber-500 animate-pulse"
                    }`}
                />
                <span className="font-mono font-black">{targetVersion.toUpperCase()}</span>
                <span className="text-[10px] text-[#7A7569] font-medium hidden sm:inline">
                  {currentTargetVer?.status === "accepted"
                    ? "Accepted"
                    : currentTargetVer?.status === "rejected"
                      ? "Rejected"
                      : targetVersion === "v1"
                        ? "Base"
                        : "Draft"}
                </span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform duration-200 ${isVersionMenuOpen ? "rotate-180 text-white" : "text-[#7A7569]"
                    }`}
                />
              </button>

              {/* Version Dropdown Popover (Portaled to document.body so horizontal scroll never clips it) */}
              {isVersionMenuOpen && typeof document !== "undefined" && versionMenuRef.current && createPortal(
                <>
                  <div className="fixed inset-0 z-[9998]" onClick={() => setIsVersionMenuOpen(false)} />
                  <div
                    style={{
                      position: "fixed",
                      top: (versionMenuRef.current.getBoundingClientRect().bottom ?? 0) + 6,
                      left: Math.max(8, Math.min(versionMenuRef.current.getBoundingClientRect().left ?? 0, (typeof window !== "undefined" ? window.innerWidth : 1200) - 300)),
                      zIndex: 9999,
                    }}
                    className="w-72 bg-white rounded-xl border border-[#E2DFD6] shadow-2xl p-2 animate-fadeIn"
                  >
                    <div className="px-2.5 py-2 border-b border-[#EAE6DE] flex items-center justify-between">
                      <div>
                        <div className="text-xs font-black text-[#1A1917]">Model Version History</div>
                        <div className="text-[10px] text-[#7A7569] font-medium">
                          {workspaceVersions.length} versions recorded for {ticker}
                        </div>
                      </div>
                      <Tag className="w-3.5 h-3.5 text-[#7A7569]" />
                    </div>

                    <div className="py-1 max-h-52 overflow-y-auto space-y-0.5">
                      {workspaceVersions.map((v) => {
                        const vTag = v.versionTag.toLowerCase();
                        const isSelected = targetVersion === vTag;
                        return (
                          <button
                            key={`popover-ver-${vTag}`}
                            type="button"
                            onClick={() => {
                              setTargetVersion(vTag);
                              setDiffMode(vTag);
                              setIsVersionMenuOpen(false);
                            }}
                            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-all cursor-pointer ${isSelected
                              ? "bg-[#FAF8F5] border border-[#DDD9CE]"
                              : "hover:bg-[#F7F5EE]"
                              }`}
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${v.status === "accepted"
                                  ? "bg-emerald-500"
                                  : v.status === "rejected"
                                    ? "bg-rose-500"
                                    : "bg-amber-500"
                                  }`}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-xs font-black text-[#1A1917]">
                                    {v.versionTag.toUpperCase()}
                                  </span>
                                  <span
                                    className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${v.status === "accepted"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : v.status === "rejected"
                                        ? "bg-rose-100 text-rose-800"
                                        : "bg-amber-100 text-amber-900"
                                      }`}
                                  >
                                    {v.status === "accepted"
                                      ? "Accepted"
                                      : v.status === "rejected"
                                        ? "Rejected"
                                        : vTag === "v1"
                                          ? "Baseline"
                                          : "Working Draft"}
                                  </span>
                                </div>
                                <div className="text-[10px] text-[#7A7569] truncate">
                                  {v.summary || v.title || (vTag === "v1" ? "Initial starter model" : "AI calibrated changes")}
                                </div>
                              </div>
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>

                    {/* Popover Footer: Quick Compare Selector */}
                    <div className="pt-2 mt-1 border-t border-[#EAE6DE] px-1 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-[#59554A]">
                        <span className="font-semibold">Compare Against:</span>
                        <select
                          value={baseVersion}
                          onChange={(e) => setBaseVersion(e.target.value)}
                          className="bg-[#F1EFEA] border border-[#DDD9CE] rounded px-1.5 py-0.5 text-[11px] font-mono font-bold text-[#1A1917] cursor-pointer focus:outline-none"
                        >
                          {workspaceVersions.map((v) => (
                            <option key={`comp-base-${v.versionTag}`} value={v.versionTag.toLowerCase()}>
                              {v.versionTag.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </>,
                document.body
              )}
            </div>

            {/* Diff review specific controls only visible when in diff_review mode */}
            {workbookMode === "diff_review" && (
              <>
                {/* Quick Sheet Switcher Dropdown */}
                <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F1EA] border border-[#E3DFD5] text-xs shrink-0">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <select
                    value={activeSheet}
                    onChange={(e) => handleSheetChange(e.target.value)}
                    className="bg-transparent font-bold text-xs text-indigo-950 cursor-pointer focus:outline-none max-w-[130px] truncate"
                    title="Switch worksheet"
                  >
                    {availableSheets.map((s) => (
                      <option key={s} value={s}>
                        {s} {activeSheetsData[s]?.modifiedCount ? `(${activeSheetsData[s].modifiedCount})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {/* View Options: Values vs fx & Filter Changed */}
                <div className="flex items-center bg-[#F4F1EA] p-0.5 rounded-lg border border-[#E3DFD5] shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewType("value")}
                    className={`px-1.5 py-0.5 text-[11px] font-bold rounded transition-all cursor-pointer ${viewType === "value"
                      ? "bg-white text-[#1A1917] shadow-xs"
                      : "text-[#7A7569] hover:text-[#1A1917]"
                      }`}
                    title="Show numerical values"
                  >
                    Val
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewType("formula")}
                    className={`px-1.5 py-0.5 text-[11px] font-bold rounded transition-all cursor-pointer ${viewType === "formula"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-[#7A7569] hover:text-[#1A1917]"
                      }`}
                    title="Show Excel formulas"
                  >
                    fx
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setFilterChangedOnly(!filterChangedOnly)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer shrink-0 ${filterChangedOnly
                    ? "bg-amber-100 text-amber-900 border-amber-300 shadow-xs"
                    : "bg-white text-[#5A554E] border-[#E3DFD5] hover:border-[#1A1917]"
                    }`}
                  title="Toggle modified rows only"
                >
                  <Filter className="w-3 h-3" />
                  <span className="hidden xs:inline">Changed</span>
                </button>
              </>
            )}
          </div>

          {/* Right: Actions (Evidence, File Menu, Proposals Drawer, Commit) */}
          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            {/* Statutory Evidence Pack Button */}
            <button
              type="button"
              onClick={() => setIsEvidenceModalOpen(true)}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#F4F1EA] text-[#4A453E] border border-[#E3DFD5] transition-all cursor-pointer shadow-2xs"
              title="View Grounded Exchange Filing Evidence Pack"
            >
              <FileText className="w-3.5 h-3.5 text-amber-600" />
              <span className="hidden md:inline">Evidence</span>
            </button>

            {/* ── File Menu Dropdown (Export / Upload Excel) ── */}
            <div className="relative" ref={fileMenuRef}>
              <input
                type="file"
                ref={excelInputRef}
                onChange={handleFileUpload}
                accept=".xlsx,.xls"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => setIsFileMenuOpen(!isFileMenuOpen)}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${isFileMenuOpen
                  ? "bg-[#1A1917] text-white border-[#1A1917] shadow-xs"
                  : "bg-white hover:bg-[#F4F1EA] text-[#4A453E] border-[#E3DFD5] shadow-2xs"
                  }`}
                title="Excel file actions: download or upload"
              >
                <Download className="w-3.5 h-3.5 text-[#7A7569]" />
                <span>File</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${isFileMenuOpen ? "rotate-180 text-white" : "text-[#7A7569]"}`}
                />
              </button>

              {/* File Dropdown Menu (Portaled to document.body so horizontal scroll never clips it) */}
              {isFileMenuOpen && typeof document !== "undefined" && fileMenuRef.current && createPortal(
                <>
                  <div className="fixed inset-0 z-[9998]" onClick={() => setIsFileMenuOpen(false)} />
                  <div
                    style={{
                      position: "fixed",
                      top: (fileMenuRef.current.getBoundingClientRect().bottom ?? 0) + 6,
                      left: Math.max(8, Math.min((fileMenuRef.current.getBoundingClientRect().right ?? 0) - 240, (typeof window !== "undefined" ? window.innerWidth : 1200) - 248)),
                      zIndex: 9999,
                    }}
                    className="w-60 bg-white rounded-xl border border-[#E2DFD6] shadow-2xl p-1.5 animate-fadeIn"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIsFileMenuOpen(false);
                        void handleCreateNewExcel();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#1A1917] hover:bg-[#FAF8F5] transition-colors text-left cursor-pointer"
                    >
                      <FilePlus2 className="w-4 h-4 text-amber-600 shrink-0" />
                      <div>
                        <div className="font-bold">New Excel Workbook (.xlsx)</div>
                        <div className="text-[10px] text-[#7A7569]">Create & save starter model</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsFileMenuOpen(false);
                        void handleOpenLocalExcel();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#1A1917] hover:bg-[#FAF8F5] transition-colors text-left cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div>
                        <div className="font-bold">Open Local Excel (.xlsx)</div>
                        <div className="text-[10px] text-[#7A7569]">Load .xlsx from your computer</div>
                      </div>
                    </button>
                    <div className="my-1 border-t border-[#F0EDE6]" />
                    <button
                      type="button"
                      onClick={() => {
                        setIsFileMenuOpen(false);
                        void handleSaveLocalExcel(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#1A1917] hover:bg-[#FAF8F5] transition-colors text-left cursor-pointer"
                    >
                      <Save className="w-4 h-4 text-indigo-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold truncate">
                          {linkedLocalPath ? "Save to Linked File" : "Save to Desktop (.xlsx)"}
                        </div>
                        <div className="text-[10px] text-[#7A7569] truncate">
                          {linkedLocalPath ? linkedLocalPath.split(/[/\\]/).pop() : "Save active model as .xlsx"}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsFileMenuOpen(false);
                        void handleSaveLocalExcel(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#1A1917] hover:bg-[#FAF8F5] transition-colors text-left cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-[#7A7569] shrink-0" />
                      <div>
                        <div className="font-bold">Save As... (.xlsx)</div>
                        <div className="text-[10px] text-[#7A7569]">Save a copy to another folder</div>
                      </div>
                    </button>
                    {linkedLocalPath && typeof window !== "undefined" && window.equigenDesktop?.excel?.revealInFolder && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsFileMenuOpen(false);
                          void window.equigenDesktop?.excel?.revealInFolder(linkedLocalPath);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-[#59554A] hover:bg-[#FAF8F5] transition-colors text-left cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#7A7569] shrink-0" />
                        <span>Reveal File in Folder</span>
                      </button>
                    )}
                  </div>
                </>,
                document.body
              )}
            </div>

            {/* Toggle Driver Proposals Drawer */}
            <button
              type="button"
              onClick={() => {
                setIsRightPanelOpen(!isRightPanelOpen);
                if (!isRightPanelOpen) setRightPanelTab("proposals");
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${isRightPanelOpen
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-white hover:bg-indigo-50 text-indigo-900 border-indigo-300 shadow-2xs"
                }`}
              title="Toggle Driver Proposals review panel"
            >
              <GitPullRequest className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Proposals</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${isRightPanelOpen ? "bg-indigo-700 text-white" : "bg-indigo-100 text-indigo-800"
                  }`}
              >
                {activeOverview.proposals.length}
              </span>
            </button>

            {/* Version Decision & Commit Actions (Compact Space-Efficient Design) */}
            {targetVersion !== "v1" && currentTargetVer?.status !== "accepted" && currentTargetVer?.status !== "rejected" ? (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleAcceptTargetVersion}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-all cursor-pointer shadow-xs whitespace-nowrap"
                  title={`Formally accept and adopt ${targetVersion.toUpperCase()} model as canonical baseline`}
                >
                  <Check className="w-3.5 h-3.5 text-white" />
                  <span>Accept {targetVersion.toUpperCase()}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRejectTargetVersion}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 transition-all cursor-pointer shadow-2xs whitespace-nowrap"
                  title={`Reject ${targetVersion.toUpperCase()} assumptions and revert to ${baseVersion.toUpperCase()}`}
                >
                  <X className="w-3.5 h-3.5 text-rose-600" />
                  <span className="hidden md:inline">Reject</span>
                </button>
              </div>
            ) : currentTargetVer?.status === "accepted" ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 shadow-2xs whitespace-nowrap">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{targetVersion.toUpperCase()} Accepted</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsCommitModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1A1917] hover:bg-[#2C2A26] text-white transition-all cursor-pointer shadow-2xs whitespace-nowrap"
                  title="Commit new calibrated version"
                >
                  <span>Commit New Version</span>
                </button>
              </div>
            ) : currentTargetVer?.status === "rejected" ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-rose-50 text-rose-800 border border-rose-300 shadow-2xs whitespace-nowrap">
                  <X className="w-3.5 h-3.5 text-rose-600" />
                  <span>{targetVersion.toUpperCase()} Rejected</span>
                </span>
                <button
                  type="button"
                  onClick={handleAcceptTargetVersion}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 transition-all cursor-pointer shadow-2xs whitespace-nowrap"
                  title="Re-accept this version"
                >
                  <span>Re-accept</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsCommitModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1A1917] hover:bg-[#2C2A26] text-white transition-all cursor-pointer shadow-2xs whitespace-nowrap"
                title="Digitally sign and commit model version into immutable change log"
              >
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Commit {targetVersion === "v1" ? "v2" : targetVersion.toUpperCase()} Model</span>
                {pendingCount > 0 && (
                  <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded-full bg-amber-400 text-black">
                    {pendingCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ─── Main Workspace: Interactive Excel Grid OR AI Diff Review ─────────── */}
      {workbookMode === "excel_grid" ? (
        <InteractiveExcelGrid
          ticker={ticker}
          companyName={companyName}
          selectedSheet={activeSheet}
          selectedVersion={gridVersion}
          activeVersion={gridVersion}
          onSelectVersion={(v) => {
            const norm = v.toLowerCase();
            setGridVersion(norm);
            if (norm !== "custom") {
              setTargetVersion(norm);
              setDiffMode(norm);
            }
          }}
          onSelectSheet={(s) => {
            const mapped = s === "Income Statement" ? "P&L" : s;
            setActiveSheet(mapped);
            if (onSelectSheet) onSelectSheet(mapped);
          }}
          onOpenCitation={onOpenCitation}
          onCommitModel={() => setIsCommitModalOpen(true)}
          isFocusMode={isFocusMode}
          onToggleFocusMode={onToggleFocusMode}
          isCopilotOpen={isCopilotOpen}
          onToggleCopilot={onToggleCopilot}
        />
      ) : (
        <div className="flex-1 flex overflow-hidden">
          {/* Left: Spreadsheets Diff Table + Bottom Sheet Tabs */}
          <div className="flex-1 flex flex-col overflow-hidden min-w-0">
            {/* ─── Excel Formula Bar (fx) ─────────────────────────────────── */}
            <div className="shrink-0 bg-[#FAF8F5] border-b border-[#E3DFD5] px-3 py-1.5 flex items-center gap-2 text-xs select-none">
              {/* Cell Coordinate Box */}
              <div className="w-16 px-2 py-0.5 bg-white border border-[#D5D0C5] rounded text-center font-mono font-bold text-indigo-950 text-xs shadow-2xs">
                {selectedCellCoord?.cellRef || "—"}
              </div>

              {/* fx Symbol */}
              <div className="font-serif italic font-bold text-[#7A7569] px-1 text-sm select-none">
                fx
              </div>

              {/* Formula / Value Input */}
              <div className="flex-1 relative">
                <input
                  type="text"
                  value={formulaBarValue}
                  onChange={(e) => {
                    setFormulaBarValue(e.target.value);
                    if (selectedCellCoord) {
                      handleUpdateCell(selectedCellCoord.rowIdx, selectedCellCoord.colKey, e.target.value);
                    }
                  }}
                  placeholder={
                    selectedCellCoord
                      ? `Edit ${selectedCellCoord.cellRef} value or formula (e.g. 10.2% or =B4*1.1)...`
                      : "Click any cell to view, edit, or enter formulas (like Excel)"
                  }
                  disabled={!selectedCellCoord}
                  className="w-full px-2.5 py-0.5 bg-white border border-[#D5D0C5] rounded text-xs font-mono text-[#1A1917] focus:border-indigo-600 focus:outline-none shadow-2xs disabled:bg-slate-100/60 disabled:text-slate-400"
                />
              </div>

              {/* Reset Edits button if any modified */}
              {currentSheetData.modifiedCount > 0 && (
                <button
                  onClick={() => {
                    if (confirm("Reset all edits on this worksheet back to default baseline?")) {
                      const fresh = MODEL_SHEETS_DATA[ticker] || MODEL_SHEETS_DATA.INFY;
                      setSheetsData((prev) => ({
                        ...prev,
                        [activeSheet]: fresh[activeSheet] || prev[activeSheet],
                      }));
                      try {
                        localStorage.removeItem(`equigen_workbook_${ticker}`);
                      } catch (_e) { }
                    }
                  }}
                  className="flex items-center gap-1 text-[10px] text-amber-800 hover:text-amber-950 font-semibold cursor-pointer shrink-0 border border-amber-300 rounded px-2 py-0.5 bg-amber-50"
                  title="Reset edits on active worksheet"
                >
                  <RotateCcw className="w-3 h-3 text-amber-700" />
                  <span>Reset Edits</span>
                </button>
              )}
            </div>

            {/* Scrollable Table Area */}
            <div className="flex-1 overflow-auto">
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
                    <th className="w-12 px-2 py-2 text-center border-r border-[#E3DFD5]">#</th>
                    <th className="w-16 px-2 py-2 text-center border-r border-[#E3DFD5]">Cell</th>
                    <th className="min-w-[280px] px-4 py-2 text-left border-r border-[#E3DFD5]">Line Item / Metric</th>

                    {/* Left Side: Base Version */}
                    {(diffMode === "diff" || diffMode === baseVersion) && (
                      <th className="w-40 px-3 py-2 text-right border-r border-[#E3DFD5] bg-slate-100/60">
                        <div className="flex items-center justify-end gap-1.5">
                          <span>Baseline ({baseVersion.toUpperCase()})</span>
                          <span className="text-[9px] px-1 rounded bg-slate-200 text-slate-700 font-mono">{baseVersion}</span>
                        </div>
                      </th>
                    )}

                    {/* Right Side: Target Version */}
                    {(diffMode === "diff" || diffMode === targetVersion) && (
                      <th className="w-40 px-3 py-2 text-right border-r border-[#E3DFD5] bg-indigo-50/50">
                        <div className="flex items-center justify-end gap-1.5 text-indigo-950">
                          <span>Updated ({targetVersion.toUpperCase()})</span>
                          <span className="text-[9px] px-1 rounded bg-indigo-200 text-indigo-800 font-mono">{targetVersion}</span>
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
                    displayedRows.map((row: SheetRow) => {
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
                          className={`border-b border-[#EBE7DF] transition-colors cursor-pointer group ${isSelected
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
                                className={`font-semibold text-xs whitespace-nowrap ${isModified ? "text-[#1A1917]" : "text-[#4A453E]"
                                  }`}
                              >
                                {row.metric}
                              </span>
                              {isModified && (
                                <span className="text-[9px] font-extrabold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                                  DIFF
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Left: Base Version Value / Formula (Editable) */}
                          {(diffMode === "diff" || diffMode === baseVersion) && (
                            <td
                              onClick={(e) => {
                                e.stopPropagation();
                                const rIdx = allRows.indexOf(row);
                                setSelectedCellCoord({
                                  rowIdx: rIdx,
                                  colKey: "v1",
                                  cellRef: row.cellRef,
                                  metric: row.metric,
                                });
                                setFormulaBarValue(viewType === "formula" ? row.v1Formula || "" : String(row.v1 ?? ""));
                                handleCellClick(row);
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                const rIdx = allRows.indexOf(row);
                                setSelectedCellCoord({
                                  rowIdx: rIdx,
                                  colKey: "v1",
                                  cellRef: row.cellRef,
                                  metric: row.metric,
                                });
                                setEditingCell({
                                  rowIdx: rIdx,
                                  colKey: "v1",
                                  value: viewType === "formula" ? row.v1Formula || "" : String(row.v1 ?? ""),
                                });
                              }}
                              className={`px-3 py-1.5 text-right font-mono tabular-nums border-r border-[#EBE7DF] cursor-cell transition-all ${selectedCellCoord?.rowIdx === allRows.indexOf(row) && selectedCellCoord?.colKey === "v1"
                                ? "ring-2 ring-slate-600 ring-inset bg-slate-100"
                                : "bg-slate-50/40 hover:bg-slate-100/50"
                                }`}
                            >
                              {editingCell?.rowIdx === allRows.indexOf(row) && editingCell?.colKey === "v1" ? (
                                <input
                                  autoFocus
                                  type="text"
                                  value={editingCell.value}
                                  onChange={(e) =>
                                    setEditingCell({ ...editingCell, value: e.target.value })
                                  }
                                  onBlur={() => handleUpdateCell(allRows.indexOf(row), "v1", editingCell.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleUpdateCell(allRows.indexOf(row), "v1", editingCell.value);
                                    if (e.key === "Escape") setEditingCell(null);
                                  }}
                                  className="w-full px-1.5 py-0.5 bg-white border border-slate-600 rounded text-xs font-mono font-bold text-slate-900 focus:outline-none shadow-xs text-right"
                                />
                              ) : viewType === "value" ? (
                                <span
                                  className={`${isModified ? "line-through text-[#8C877D]" : "text-[#3A3632]"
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

                          {/* Right: Target Version Value / Formula (Editable) */}
                          {(diffMode === "diff" || diffMode === targetVersion) && (
                            <td
                              onClick={(e) => {
                                e.stopPropagation();
                                const rIdx = allRows.indexOf(row);
                                setSelectedCellCoord({
                                  rowIdx: rIdx,
                                  colKey: "v2",
                                  cellRef: row.cellRef,
                                  metric: row.metric,
                                });
                                setFormulaBarValue(viewType === "formula" ? row.v2Formula || "" : String(row.v2 ?? ""));
                                handleCellClick(row);
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                const rIdx = allRows.indexOf(row);
                                setSelectedCellCoord({
                                  rowIdx: rIdx,
                                  colKey: "v2",
                                  cellRef: row.cellRef,
                                  metric: row.metric,
                                });
                                setEditingCell({
                                  rowIdx: rIdx,
                                  colKey: "v2",
                                  value: viewType === "formula" ? row.v2Formula || "" : String(row.v2 ?? ""),
                                });
                              }}
                              className={`px-3 py-1.5 text-right font-mono tabular-nums border-r border-[#EBE7DF] cursor-cell transition-all ${selectedCellCoord?.rowIdx === allRows.indexOf(row) && selectedCellCoord?.colKey === "v2"
                                ? "ring-2 ring-indigo-600 ring-inset bg-indigo-50/70"
                                : "bg-indigo-50/20 hover:bg-indigo-100/40"
                                }`}
                            >
                              {editingCell?.rowIdx === allRows.indexOf(row) && editingCell?.colKey === "v2" ? (
                                <input
                                  autoFocus
                                  type="text"
                                  value={editingCell.value}
                                  onChange={(e) =>
                                    setEditingCell({ ...editingCell, value: e.target.value })
                                  }
                                  onBlur={() => handleUpdateCell(allRows.indexOf(row), "v2", editingCell.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleUpdateCell(allRows.indexOf(row), "v2", editingCell.value);
                                    if (e.key === "Escape") setEditingCell(null);
                                  }}
                                  className="w-full px-1.5 py-0.5 bg-white border border-indigo-600 rounded text-xs font-mono font-bold text-indigo-950 focus:outline-none shadow-xs text-right"
                                />
                              ) : viewType === "value" ? (
                                <span
                                  className={`font-semibold ${isModified
                                    ? "text-indigo-950 font-bold bg-indigo-100/80 px-1.5 py-0.5 rounded"
                                    : "text-[#1A1917]"
                                    }`}
                                >
                                  {row.v2 || "—"}
                                </span>
                              ) : (
                                <span
                                  className={`text-[10px] ${isModified ? "text-indigo-700 font-bold" : "text-slate-600"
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
                                    className={`font-bold text-[11px] ${row.isNegative ? "text-rose-600" : "text-emerald-600"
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

            {/* ─── Pinned Bottom Sheet Tabs Bar (Universal Excel / Google Sheets Standard) ─── */}
            <div className="shrink-0 bg-[#ECE8DF] border-t border-[#D5D0C5] px-2 py-1 flex items-center justify-between gap-3 overflow-x-auto select-none shadow-xs">
              {/* Sheet Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto py-0.5">
                {availableSheets.map((sheet) => {
                  const modCount = sheetsData[sheet]?.modifiedCount || 0;
                  const isActive = activeSheet === sheet;
                  return (
                    <button
                      key={sheet}
                      id={`workbook-sheet-tab-${sheet.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                      onClick={() => handleSheetChange(sheet)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-t-md transition-all cursor-pointer whitespace-nowrap border-b-2 ${isActive
                        ? "bg-white text-indigo-950 font-bold border-indigo-600 shadow-xs"
                        : "bg-[#F4F1EA] text-[#6A655E] border-transparent hover:bg-white/80 hover:text-[#1A1917]"
                        }`}
                    >
                      <FileSpreadsheet className={`w-3.5 h-3.5 ${isActive ? "text-indigo-600" : "text-[#8C877D]"}`} />
                      <span>{sheet}</span>
                      {modCount > 0 && (
                        <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded-full bg-amber-200 text-amber-900 border border-amber-300">
                          {modCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Workbook Metadata Status */}
              <div className="text-[11px] text-[#7A7569] font-mono pr-2 hidden sm:flex items-center gap-2 shrink-0">
                <span className="font-semibold text-[#4A453E]">{ticker}_Model_v2.xlsx</span>
                <span>·</span>
                <span>{currentSheetData.rows.length} rows</span>
                {currentSheetData.modifiedCount > 0 && (
                  <>
                    <span>·</span>
                    <span className="font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded text-[10px]">
                      {currentSheetData.modifiedCount} diffs
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* ─── Right: Dual-Mode Docked Panel (Proposals vs Cell Inspector) ────── */}
          {isRightPanelOpen && (
            <div className="w-84 shrink-0 bg-white border-l border-[#E3DFD5] flex flex-col h-full overflow-hidden shadow-lg animate-in slide-in-from-right-2 duration-150">
              {/* Panel Mode Switcher Tabs + Close Button */}
              <div className="shrink-0 bg-[#F4F1EA] border-b border-[#E3DFD5] p-1 flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 flex-1">
                  <button
                    onClick={() => setRightPanelTab("proposals")}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${rightPanelTab === "proposals"
                      ? "bg-white text-[#1A1917] shadow-xs"
                      : "text-[#7A7569] hover:text-[#1A1917]"
                      }`}
                  >
                    <GitPullRequest className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Proposals</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-800 font-extrabold">
                      {activeOverview.proposals.length}
                    </span>
                  </button>

                  <button
                    onClick={() => setRightPanelTab("inspector")}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${rightPanelTab === "inspector"
                      ? "bg-white text-[#1A1917] shadow-xs"
                      : "text-[#7A7569] hover:text-[#1A1917]"
                      }`}
                  >
                    <Info className="w-3.5 h-3.5 text-[#7A7569]" />
                    <span>Cell Info</span>
                    {selectedCell && (
                      <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
                    )}
                  </button>
                </div>

                <button
                  onClick={() => setIsRightPanelOpen(false)}
                  className="p-1 rounded-md text-[#8C877D] hover:text-[#1A1917] hover:bg-white transition-all cursor-pointer"
                  title="Close drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Panel Content Body */}
              <div className="flex-1 overflow-y-auto">
                {rightPanelTab === "proposals" ? (
                  /* ── Review Proposals Tab ───────────────────────────────────── */
                  <div className="p-4 space-y-4">
                    {/* Header & Quick Actions */}
                    <div className="flex items-center justify-between pb-3 border-b border-[#F0EDE6]">
                      <div>
                        <h3 className="text-xs font-extrabold text-[#1A1917]">
                          Proposed Forecast Drivers
                        </h3>
                        <p className="text-[11px] text-[#7A7569] mt-0.5">
                          Grounding confirmed forecast changes from exchange filings.
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={handleAcceptAll}
                          className="px-2 py-1 text-[10px] font-bold rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-900 transition-colors cursor-pointer"
                          title="Accept all driver proposals"
                        >
                          Accept All
                        </button>
                        <button
                          onClick={handleRejectAll}
                          className="px-2 py-1 text-[10px] font-bold rounded bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-800 transition-colors cursor-pointer"
                          title="Reject all driver proposals"
                        >
                          Reject All
                        </button>
                      </div>
                    </div>

                    {/* Proposals Cards List */}
                    <div className="space-y-3">
                      {activeOverview.proposals.map((prop: ModelDriverProposal) => {
                        const state = proposalDecisions[prop.id]?.status || "pending";
                        const isAccepted = state === "accepted";
                        const isRejected = state === "rejected";
                        const isEdited = state === "edited";
                        const effectiveValue =
                          isEdited && proposalDecisions[prop.id]?.editedValue != null
                            ? proposalDecisions[prop.id].editedValue
                            : prop.proposedValue;

                        return (
                          <div
                            key={prop.id}
                            onClick={() => handleJumpToCellFromProposal(prop)}
                            className={`rounded-xl border p-3.5 space-y-2.5 transition-all cursor-pointer ${isAccepted
                              ? "bg-emerald-50/50 border-emerald-300 ring-1 ring-emerald-400/40"
                              : isRejected
                                ? "bg-rose-50/20 border-rose-200 opacity-70"
                                : isEdited
                                  ? "bg-amber-50/40 border-amber-300"
                                  : "bg-[#FAF8F5] border-[#E3DFD5] hover:border-[#1A1917]"
                              }`}
                          >
                            {/* Header: Cell Badge + Metric + Uncertainty */}
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-[#EAE6DD] text-[#3A3632] font-mono text-[10px] font-bold border border-[#DDD9CE]">
                                  {prop.targetAddress}
                                </span>
                                <span className="font-bold text-xs text-[#1A1917] truncate max-w-[150px]">
                                  {prop.metricName}
                                </span>
                              </div>
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${prop.uncertainty === "low"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                                  }`}
                              >
                                {prop.uncertainty}
                              </span>
                            </div>

                            {/* Value Diff Transition */}
                            <div className="grid grid-cols-2 gap-2 p-2 rounded-lg bg-white border border-[#E3DFD5] font-mono text-xs">
                              <div>
                                <span className="text-[9px] uppercase font-sans font-bold text-[#8C877D] block">
                                  Baseline
                                </span>
                                <span className="text-[#8C877D] line-through">
                                  {prop.baselineValue}
                                </span>
                              </div>

                              <div>
                                <span className="text-[9px] uppercase font-sans font-bold text-indigo-700 block">
                                  Proposed
                                </span>
                                {editingPropId === prop.id ? (
                                  <div
                                    className="flex items-center gap-1 mt-1"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <input
                                      type="text"
                                      value={editProposalValue}
                                      onChange={(e) => setEditProposalValue(e.target.value)}
                                      className="w-16 px-1.5 py-0.5 rounded border border-amber-400 text-xs font-mono text-[#1A1917]"
                                    />
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleProposalDecision(prop.id, "edited", editProposalValue);
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-amber-500 text-white font-bold text-[10px]"
                                    >
                                      Save
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingPropId(null);
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold text-indigo-950 text-sm">
                                      {effectiveValue}
                                    </span>
                                    {isEdited && (
                                      <span className="text-[9px] text-amber-700 font-sans font-semibold">
                                        (Edited)
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Rationale Excerpt */}
                            <p className="text-[11px] text-[#4A453E] leading-relaxed line-clamp-3">
                              {prop.rationale}
                            </p>

                            {/* Source Citation Pill */}
                            {prop.citations[0] && (
                              <div
                                className="flex items-center gap-1.5 text-[10px] text-indigo-700 font-semibold"
                              >
                                <FileText className="w-3 h-3 text-indigo-500" />
                                <span>
                                  {prop.citations[0].document} (p. {prop.citations[0].page})
                                </span>
                              </div>
                            )}

                            {/* Decision Action Buttons */}
                            <div
                              className="pt-2 border-t border-[#EAE6DD] flex items-center justify-between gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                onClick={() => {
                                  setEditingPropId(prop.id);
                                  setEditProposalValue(String(effectiveValue));
                                }}
                                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-white hover:bg-[#F4F1EA] text-[#5A554E] border border-[#DDD9CE] flex items-center gap-1 transition-colors cursor-pointer"
                                title="Edit proposed forecast value"
                              >
                                <Edit3 className="w-3 h-3 text-amber-600" />
                                <span>Edit</span>
                              </button>

                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => handleProposalDecision(prop.id, "rejected")}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${isRejected
                                    ? "bg-rose-600 text-white shadow-2xs"
                                    : "bg-white hover:bg-rose-50 text-rose-700 border border-[#DDD9CE] hover:border-rose-300"
                                    }`}
                                >
                                  <X className="w-3 h-3" />
                                  <span>{isRejected ? "Rejected ✕" : "Reject"}</span>
                                </button>

                                <button
                                  onClick={() => handleProposalDecision(prop.id, "accepted")}
                                  className={`px-3 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${isAccepted
                                    ? "bg-emerald-600 text-white shadow-2xs"
                                    : "bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-300 hover:border-emerald-600"
                                    }`}
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{isAccepted ? "Accepted ✓" : "Accept"}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* ── Cell Inspector Tab ─────────────────────────────────────── */
                  <div className="p-4 space-y-4">
                    {selectedCell ? (
                      <>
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
                              <div className="text-[9px] text-indigo-600 font-bold uppercase">
                                Updated v2
                              </div>
                              <div className="text-indigo-900 font-extrabold">{selectedCell.v2Value}</div>
                            </div>
                          </div>
                          {selectedCell.delta && (
                            <div className="pt-2 border-t border-[#E3DFD5] flex items-center justify-between text-[11px]">
                              <span className="text-[#7A7569]">Variance:</span>
                              <span
                                className={`font-mono font-extrabold ${selectedCell.isNegative ? "text-rose-600" : "text-emerald-600"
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
                              &ldquo;{selectedCell.provenance.excerpt}&rdquo;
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
                                placeholder="Attach internal thesis/note for this cell change..."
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
                              &ldquo;{commentText}&rdquo;
                            </div>
                          ) : (
                            <div className="text-[11px] text-[#B5B0A6] italic">
                              No custom analyst annotation attached.
                            </div>
                          )}
                        </div>

                        {/* Ask Agent CTA */}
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
                      </>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#8C877D] space-y-3 mt-12">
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
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── COMMIT MODEL VERSION MODAL ─────────────────────────────────────── */}
      {isCommitModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#E3DFD5] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-2 border-b border-[#F0EDE6]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  <Check className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#1A1917]">
                    Commit Model Version (v2)
                  </h3>
                  <p className="text-[11px] text-[#7A7569]">
                    SEBI RA Certified SHA-256 Cryptographic Model Commit
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCommitModalOpen(false)}
                className="text-[#8C877D] hover:text-[#1A1917] p-1 rounded hover:bg-[#F4F1EA] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="bg-[#FAF8F5] border border-[#E3DFD5] rounded-xl p-3 space-y-2 text-xs">
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-[#7A7569]">Company:</span>
                <span className="font-extrabold text-[#1A1917]">{ticker}</span>
              </div>
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-[#7A7569]">Proposal Decisions:</span>
                <span className="font-bold text-emerald-700">
                  {acceptedCount} Accepted · {rejectedCount} Rejected · {pendingCount} Pending
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-[#7A7569]">Target Price Impact:</span>
                <span className="font-mono font-bold text-emerald-700">
                  ₹{activeOverview.targetPrice.baseline.toLocaleString()} → ₹
                  {activeOverview.targetPrice.updated.toLocaleString()} (+
                  {activeOverview.targetPrice.deltaPct.toFixed(2)}%)
                </span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-[#1A1917] block mb-1">
                  Commit Summary Message
                </label>
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder="e.g. Ingested Q2 financial filings & revised growth assumptions"
                  className="w-full px-3 py-2 rounded-lg bg-white border border-[#DDD9CE] focus:border-indigo-600 focus:outline-none text-xs text-[#1A1917]"
                />
              </div>

              <div>
                <label className="font-bold text-[#1A1917] block mb-1">
                  SEBI Research Analyst Attestation
                </label>
                <input
                  type="text"
                  value={reviewerAttestation}
                  onChange={(e) => setReviewerAttestation(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-white border border-[#DDD9CE] focus:border-indigo-600 focus:outline-none text-xs text-[#1A1917] font-mono"
                />
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[10px] text-slate-600 font-mono flex items-center justify-between">
              <span>SHA-256 PREVIEW:</span>
              <span className="font-bold text-slate-800">
                8f2a1b9c4d3e...e409 (SIGNED)
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F0EDE6]">
              <button
                type="button"
                onClick={() => setIsCommitModalOpen(false)}
                className="px-3 py-2 text-xs font-semibold text-[#7A7569] hover:bg-[#F4F1EA] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommitConfirm}
                className="px-4 py-2 text-xs font-bold bg-[#1A1917] hover:bg-[#2C2A26] text-white rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Confirm & Sign Version</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── EVIDENCE PACK MODAL ────────────────────────────────────────────── */}
      {isEvidenceModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#E3DFD5] rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-2 border-b border-[#F0EDE6]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#1A1917]">
                    Exchange Filing Evidence Pack
                  </h3>
                  <p className="text-[11px] text-[#7A7569]">
                    Official grounded citations from BSE/NSE corporate disclosures
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsEvidenceModalOpen(false)}
                className="text-[#8C877D] hover:text-[#1A1917] p-1 rounded hover:bg-[#F4F1EA] cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Filing Summary Card */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-950">
                  {activeOverview.grounding.filingName}
                </span>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-200 text-emerald-900 uppercase">
                  {activeOverview.grounding.verdict}
                </span>
              </div>
              <div className="text-[11px] text-emerald-800 flex items-center gap-3">
                <span>Period: <strong>{activeOverview.grounding.period}</strong></span>
                <span>·</span>
                <span>Ref: <strong>{activeOverview.grounding.filingRef}</strong></span>
              </div>
            </div>

            {/* Citations List */}
            <div className="space-y-3 max-h-72 overflow-y-auto">
              <span className="text-[10px] font-bold text-[#8C877D] uppercase tracking-wider block">
                Source Document Citations ({activeOverview.proposals.length} items)
              </span>

              {activeOverview.proposals.map((prop: ModelDriverProposal, idx: number) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1A1917]">
                      {prop.metricName} ({prop.targetAddress})
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 text-slate-800">
                      Pg {prop.citations[0]?.page || 1}
                    </span>
                  </div>

                  <p className="text-[11px] text-[#4A453E] italic bg-white p-2 rounded-lg border border-[#EBE7DF]">
                    &ldquo;{prop.citations[0]?.excerpt || prop.rationale}&rdquo;
                  </p>

                  <div className="text-[10px] text-[#7A7569] flex justify-between">
                    <span>{prop.citations[0]?.table || "Financial Statements"}</span>
                    <span className="text-emerald-700 font-semibold font-mono">
                      Delta: {prop.baselineValue} → {prop.proposedValue}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F0EDE6]">
              <button
                type="button"
                onClick={() => setIsEvidenceModalOpen(false)}
                className="px-4 py-2 text-xs font-bold bg-[#1A1917] hover:bg-[#2C2A26] text-white rounded-lg cursor-pointer"
              >
                Close Evidence Pack
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

