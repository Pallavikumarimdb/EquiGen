"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  FileSpreadsheet,
  Upload,
  Download,
  RotateCcw,
  Plus,
  Search,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Percent,
  IndianRupee,
  Sigma,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  Sparkles,
} from "lucide-react";
import {
  generateCompanyExcelWorkbook,
  evaluateExcelFormula,
  type ExcelWorkbookModel,
  type ExcelGridSheet,
  type ExcelCellData,
} from "./financialModelData";
import {
  getWorkspaceVersions,
  type WorkspaceVersion,
} from "@/lib/workspace/workspaceManager";
import {
  isValidExcelWorkbookModel,
  persistUploadedExcelToWorkspace,
} from "./excelParser";

function loadValidWorkbookModel(ticker: string): ExcelWorkbookModel {
  try {
    const cached = localStorage.getItem(`equigen_excel_grid_${ticker}`);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (isValidExcelWorkbookModel(parsed)) {
        return parsed;
      }
      // Discard malformed legacy/corrupted cache payloads (e.g. SheetData `{ rows }` accidentally written here)
      localStorage.removeItem(`equigen_excel_grid_${ticker}`);
    }
  } catch (_e) {}
  return generateCompanyExcelWorkbook(ticker);
}

interface InteractiveExcelGridProps {
  ticker: string;
  companyName: string;
  onOpenCitation?: (filingRef: string, page: number) => void;
  onCommitModel?: () => void;
  selectedSheet?: string;
  onSelectSheet?: (sheet: string) => void;
  selectedVersion?: string;
  activeVersion?: string;
  onSelectVersion?: (version: string) => void;
}

// Convert column index (0-based) to Excel letter: 0 -> A, 25 -> Z, 26 -> AA
function colIndexToLetter(idx: number): string {
  let temp = idx;
  let letter = "";
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
}

// Convert Excel letter to column index (0-based): A -> 0, Z -> 25, AA -> 26
function letterToColIndex(letter: string): number {
  let col = 0;
  for (let i = 0; i < letter.length; i++) {
    col = col * 26 + (letter.charCodeAt(i) - 64);
  }
  return col - 1;
}

export function InteractiveExcelGrid({
  ticker,
  companyName,
  onOpenCitation,
  onCommitModel: _onCommitModel,
  selectedSheet,
  onSelectSheet,
  selectedVersion,
  activeVersion,
  onSelectVersion,
}: InteractiveExcelGridProps) {
  // Load versions from unified workspace manager
  const [availableVersions, setAvailableVersions] = useState<WorkspaceVersion[]>(() => {
    return getWorkspaceVersions(ticker);
  });

  // Load initial workbook model from local storage or generated baseline
  const [workbook, setWorkbook] = useState<ExcelWorkbookModel>(() =>
    loadValidWorkbookModel(ticker)
  );

  useEffect(() => {
    const reload = () => {
      setAvailableVersions(getWorkspaceVersions(ticker));
      setWorkbook(loadValidWorkbookModel(ticker));
    };
    window.addEventListener("equigen:workspace-updated", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener("equigen:workspace-updated", reload);
      window.removeEventListener("storage", reload);
    };
  }, [ticker]);

  // Re-generate or reload if ticker changes
  useEffect(() => {
    setWorkbook(loadValidWorkbookModel(ticker));
  }, [ticker]);

  // Available sheets
  const sheetNames = useMemo(() => Object.keys(workbook), [workbook]);

  // Normalize sheet names between "Income Statement" and "P&L"
  const resolveSheetName = useCallback((name: string | undefined): string => {
    if (!name) return sheetNames[0] || "P&L";
    if (workbook[name]) return name;
    if (name === "Income Statement" && workbook["P&L"]) return "P&L";
    if (name === "P&L" && workbook["Income Statement"]) return "Income Statement";
    return sheetNames[0] || "P&L";
  }, [workbook, sheetNames]);

  const [activeSheetName, setActiveSheetName] = useState<string>(() => resolveSheetName(selectedSheet));

  // Keep activeSheetName valid if sheets change or selectedSheet prop changes
  useEffect(() => {
    if (selectedSheet) {
      const resolved = resolveSheetName(selectedSheet);
      if (resolved && resolved !== activeSheetName) {
        setActiveSheetName(resolved);
        return;
      }
    }
    if (!workbook[activeSheetName] && sheetNames.length > 0) {
      setActiveSheetName(sheetNames[0]);
    }
  }, [selectedSheet, resolveSheetName, activeSheetName, sheetNames, workbook]);

  const currentSheet: ExcelGridSheet = useMemo(() => {
    const rawSheet = workbook[activeSheetName];
    const sheet: ExcelGridSheet = {
      name: rawSheet?.name || activeSheetName,
      columns:
        Array.isArray(rawSheet?.columns) && rawSheet.columns.length > 0
          ? rawSheet.columns
          : ["A", "B", "C", "D", "E", "F", "G", "H"],
      columnHeaders: rawSheet?.columnHeaders || {},
      data: rawSheet?.data || {},
      rowCount: rawSheet?.rowCount || 30,
      colCount: rawSheet?.colCount || rawSheet?.columns?.length || 8,
      modifiedCount: rawSheet?.modifiedCount || 0,
    };

    if (activeSheetName === "Assumptions") {
      const isStarterAssumptions =
        rawSheet?.columnHeaders && Object.keys(rawSheet.columnHeaders).length > 0;
      const vTag = (selectedVersion || activeVersion || "v2").toLowerCase();
      if (isStarterAssumptions && vTag === "v3") {
        return {
          ...sheet,
          columnHeaders: {
            ...sheet.columnHeaders,
            B: "v2 Prior",
            C: "v3 Calibrated",
          },
        };
      }
    }

    return sheet;
  }, [workbook, activeSheetName, selectedVersion, activeVersion]);

  // Selected cell coordinate: colLetter and rowNumber
  const [selectedCol, setSelectedCol] = useState<string>("B");
  const [selectedRow, setSelectedRow] = useState<number>(2);

  // Active cell edit state
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editValue, setEditValue] = useState<string>("");
  const editInputRef = useRef<HTMLInputElement>(null);

  // Formula bar state
  const [formulaInput, setFormulaInput] = useState<string>("");

  // Search filter
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Zoom scale: 85%, 100%, 115%, 125%
  const [zoomLevel, setZoomLevel] = useState<number>(100);

  // Grounded citation card modal / popover
  const [activeCitationCell, setActiveCitationCell] = useState<{
    coord: string;
    citation: NonNullable<ExcelCellData["aiCitation"]>;
    delta?: string;
  } | null>(null);

  // File upload input ref
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);

  const selectedCoord = `${selectedCol}${selectedRow}`;
  const selectedCell = currentSheet.data?.[selectedCoord];

  // Sync formula bar when selection changes
  useEffect(() => {
    const cell = currentSheet.data?.[selectedCoord];
    const raw = cell?.formula || (cell?.value != null ? String(cell.value) : "");
    setFormulaInput(raw);
    setEditValue(raw);
  }, [selectedCoord, currentSheet.data]);

  // Auto-focus inline edit input when editing starts
  useEffect(() => {
    if (isEditing) {
      setTimeout(() => {
        editInputRef.current?.focus();
        editInputRef.current?.select();
      }, 20);
    }
  }, [isEditing]);

  // Persist edits to localStorage
  const saveWorkbook = useCallback(
    (newWb: ExcelWorkbookModel) => {
      setWorkbook(newWb);
      try {
        localStorage.setItem(`equigen_excel_grid_${ticker}`, JSON.stringify(newWb));
      } catch (_e) {}
    },
    [ticker]
  );

  // Update a single cell's value or formula
  const updateCell = useCallback(
    (col: string, row: number, rawInput: string) => {
      const coord = `${col}${row}`;
      const isFormula = rawInput.trim().startsWith("=");

      setWorkbook((prevWb) => {
        const sheet = prevWb[activeSheetName];
        if (!sheet) return prevWb;

        const currentCell = sheet.data[coord] || { value: "" };
        let computedValue: string | number = rawInput;

        if (isFormula) {
          computedValue = evaluateExcelFormula(rawInput, sheet.data);
        } else {
          // Attempt numeric conversion if valid
          const cleanNum = rawInput.replace(/,/g, "").trim();
          if (cleanNum !== "" && !isNaN(Number(cleanNum))) {
            computedValue = Number(cleanNum);
          }
        }

        const updatedCell: ExcelCellData = {
          ...currentCell,
          value: computedValue,
          formula: isFormula ? rawInput : undefined,
        };

        const updatedSheet: ExcelGridSheet = {
          ...sheet,
          data: {
            ...sheet.data,
            [coord]: updatedCell,
          },
        };

        const newWb = {
          ...prevWb,
          [activeSheetName]: updatedSheet,
        };

        try {
          localStorage.setItem(`equigen_excel_grid_${ticker}`, JSON.stringify(newWb));
        } catch (_e) {}

        return newWb;
      });
    },
    [activeSheetName, ticker]
  );

  // Commit inline edit
  const commitEdit = useCallback(() => {
    if (isEditing) {
      updateCell(selectedCol, selectedRow, editValue);
      setIsEditing(false);
    }
  }, [isEditing, selectedCol, selectedRow, editValue, updateCell]);

  // Keyboard navigation & cell shortcuts
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (isEditing) {
        if (e.key === "Enter") {
          e.preventDefault();
          commitEdit();
          setSelectedRow((r) => Math.min(r + 1, currentSheet.rowCount));
        } else if (e.key === "Tab") {
          e.preventDefault();
          commitEdit();
          const currIdx = letterToColIndex(selectedCol);
          if (e.shiftKey) {
            setSelectedCol(colIndexToLetter(Math.max(0, currIdx - 1)));
          } else {
            setSelectedCol(colIndexToLetter(Math.min(currentSheet.colCount - 1, currIdx + 1)));
          }
        } else if (e.key === "Escape") {
          e.preventDefault();
          setIsEditing(false);
          const cell = currentSheet.data[selectedCoord];
          setEditValue(cell?.formula || (cell?.value != null ? String(cell.value) : ""));
        }
        return;
      }

      // Not editing - navigation mode
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedRow((r) => Math.max(1, r - 1));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedRow((r) => Math.min(r + 1, currentSheet.rowCount));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const currIdx = letterToColIndex(selectedCol);
        setSelectedCol(colIndexToLetter(Math.max(0, currIdx - 1)));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const currIdx = letterToColIndex(selectedCol);
        setSelectedCol(colIndexToLetter(Math.min(currentSheet.colCount - 1, currIdx + 1)));
      } else if (e.key === "Tab") {
        e.preventDefault();
        const currIdx = letterToColIndex(selectedCol);
        if (e.shiftKey) {
          setSelectedCol(colIndexToLetter(Math.max(0, currIdx - 1)));
        } else {
          setSelectedCol(colIndexToLetter(Math.min(currentSheet.colCount - 1, currIdx + 1)));
        }
      } else if (e.key === "Enter" || e.key === "F2") {
        e.preventDefault();
        setIsEditing(true);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        updateCell(selectedCol, selectedRow, "");
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Typing alphanumeric starts editing with typed char
        setIsEditing(true);
        setEditValue(e.key);
      }
    },
    [
      isEditing,
      commitEdit,
      selectedCol,
      selectedRow,
      currentSheet.rowCount,
      currentSheet.colCount,
      currentSheet.data,
      selectedCoord,
      updateCell,
    ]
  );

  // Formatting operations
  const applyCellFormat = (type: "bold" | "italic" | "alignLeft" | "alignCenter" | "alignRight") => {
    setWorkbook((prevWb) => {
      const sheet = prevWb[activeSheetName];
      if (!sheet) return prevWb;
      const cell = sheet.data[selectedCoord] || { value: "" };

      const updated = { ...cell };
      if (type === "bold") updated.isBold = !cell.isBold;
      if (type === "italic") updated.format = cell.format === "text" ? undefined : "text";
      if (type === "alignLeft") updated.align = "left";
      if (type === "alignCenter") updated.align = "center";
      if (type === "alignRight") updated.align = "right";

      const newWb = {
        ...prevWb,
        [activeSheetName]: {
          ...sheet,
          data: { ...sheet.data, [selectedCoord]: updated },
        },
      };
      saveWorkbook(newWb);
      return newWb;
    });
  };

  // AutoSum Σ shortcut
  const handleAutoSum = () => {
    if (selectedRow <= 1) return;
    const formulaStr = `=SUM(${selectedCol}1:${selectedCol}${selectedRow - 1})`;
    updateCell(selectedCol, selectedRow, formulaStr);
  };

  // Add Row
  const handleInsertRow = () => {
    const sheet = workbook[activeSheetName];
    if (!sheet) return;
    saveWorkbook({
      ...workbook,
      [activeSheetName]: {
        ...sheet,
        rowCount: sheet.rowCount + 1,
      },
    });
  };

  // Add Column
  const handleInsertCol = () => {
    const sheet = workbook[activeSheetName];
    if (!sheet) return;
    const nextLetter = colIndexToLetter(sheet.columns.length);
    saveWorkbook({
      ...workbook,
      [activeSheetName]: {
        ...sheet,
        columns: [...sheet.columns, nextLetter],
        colCount: sheet.colCount + 1,
      },
    });
  };

  // Sheet Rename & Delete State
  const [renamingSheet, setRenamingSheet] = useState<string | null>(null);
  const [renameSheetDraft, setRenameSheetDraft] = useState<string>("");

  const handleCommitSheetRename = (oldName: string) => {
    const trimmed = renameSheetDraft.trim();
    if (!trimmed || trimmed === oldName || workbook[trimmed]) {
      setRenamingSheet(null);
      return;
    }
    const nextWb: ExcelWorkbookModel = {};
    for (const [key, sheet] of Object.entries(workbook)) {
      if (key === oldName) {
        nextWb[trimmed] = { ...sheet, name: trimmed };
      } else {
        nextWb[key] = sheet;
      }
    }
    saveWorkbook(nextWb);
    if (activeSheetName === oldName) {
      setActiveSheetName(trimmed);
      onSelectSheet?.(trimmed);
    }
    setRenamingSheet(null);
  };

  const handleDeleteSheet = (targetName: string) => {
    if (sheetNames.length <= 1) return;
    if (!confirm(`Delete worksheet "${targetName}"?`)) return;
    const nextWb = { ...workbook };
    delete nextWb[targetName];
    saveWorkbook(nextWb);
    if (activeSheetName === targetName) {
      const remaining = Object.keys(nextWb)[0];
      if (remaining) {
        setActiveSheetName(remaining);
        onSelectSheet?.(remaining);
      }
    }
  };

  // Add New Sheet
  const handleAddSheet = () => {
    const baseName = "Sheet";
    let counter = sheetNames.length + 1;
    let newName = `${baseName} ${counter}`;
    while (workbook[newName]) {
      counter++;
      newName = `${baseName} ${counter}`;
    }

    const newSheet: ExcelGridSheet = {
      name: newName,
      columns: ["A", "B", "C", "D", "E", "F", "G", "H"],
      columnHeaders: {
        A: "Line Item",
        B: "FY24",
        C: "FY25",
        D: "FY26E",
        E: "FY27E",
        F: "Notes",
      },
      data: {
        A1: { value: `${newName.toUpperCase()} SCHEDULE`, isHeader: true, isBold: true },
      },
      rowCount: 25,
      colCount: 8,
      modifiedCount: 0,
    };

    const newWb = {
      ...workbook,
      [newName]: newSheet,
    };
    saveWorkbook(newWb);
    setActiveSheetName(newName);
  };

  // Reset Model to baseline
  const handleResetModel = () => {
    if (
      confirm(
        `Reset ${ticker} financial workbook back to authoritative baseline models from registry? All custom in-cell edits will be re-initialized.`
      )
    ) {
      try {
        localStorage.removeItem(`equigen_excel_grid_${ticker}`);
      } catch (_e) {}
      const fresh = generateCompanyExcelWorkbook(ticker);
      setWorkbook(fresh);
      const defaultSheet = resolveSheetName(selectedSheet);
      setActiveSheetName(defaultSheet);
      onSelectSheet?.(defaultSheet);
    }
  };

  // Real Excel (.xlsx) file upload handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const { gridModel } = await persistUploadedExcelToWorkspace(ticker, file);

      if (Object.keys(gridModel).length > 0) {
        saveWorkbook(gridModel);
        const first = Object.keys(gridModel)[0];
        setActiveSheetName(first);
        onSelectSheet?.(first);
        alert(`Successfully parsed and loaded "${file.name}" with ${Object.keys(gridModel).length} worksheets!`);
      }
    } catch (err) {
      console.error("Failed to parse Excel file:", err);
      alert("Failed to parse Excel spreadsheet. Please ensure it is a valid .xlsx file.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Real Excel (.xlsx) file export handler
  const handleExportExcel = async () => {
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "EquiGen Research Swarm";
      wb.created = new Date();

      Object.values(workbook).forEach((sheet) => {
        const ws = wb.addWorksheet(sheet.name);

        // Header style
        for (let r = 1; r <= sheet.rowCount; r++) {
          sheet.columns.forEach((col) => {
            const coord = `${col}${r}`;
            const cellData = sheet.data[coord];
            if (!cellData) return;

            const excelCell = ws.getCell(coord);
            if (cellData.formula) {
              excelCell.value = {
                formula: cellData.formula.replace(/^=/, ""),
                result: typeof cellData.value === "number" ? cellData.value : undefined,
              };
            } else {
              excelCell.value = cellData.value;
            }

            if (cellData.isBold || cellData.isHeader) {
              excelCell.font = { bold: true };
            }

            if (cellData.isHeader) {
              excelCell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFF4F1EA" },
              };
            }

            if (cellData.isAiModified) {
              excelCell.note = cellData.aiCitation
                ? `EquiGen AI Verified: ${cellData.aiCitation.filingRef} (p. ${cellData.aiCitation.page})\n${cellData.aiCitation.quote}`
                : "EquiGen AI Swarm Driver Update";
            }
          });
        }

        // Auto width
        sheet.columns.forEach((col, idx) => {
          ws.getColumn(idx + 1).width = col === "A" ? 38 : 16;
        });
      });

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${ticker}_Financial_Model_${new Date().toISOString().split("T")[0]}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Export error:", err);
      alert("Failed to export Excel file. Please try again.");
    }
  };

  // Status bar calculations: calculate numeric summary for selected cell or column
  const statsSummary = useMemo(() => {
    const val = selectedCell?.value;
    if (typeof val === "number") {
      return {
        hasValue: true,
        val: val.toLocaleString("en-IN"),
      };
    }
    return { hasValue: false, val: "" };
  }, [selectedCell]);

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
            onChange={handleFileUpload}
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
            onClick={handleExportExcel}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-white hover:bg-indigo-50 text-[#1A1917] border border-[#D5D0C5] hover:border-indigo-500 shadow-2xs cursor-pointer transition-all"
            title="Download real multi-sheet Microsoft Excel (.xlsx) model"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600" />
            <span className="font-sans">Export .xlsx</span>
          </button>

          {/* Active Model Version Selector */}
          <div className="flex items-center gap-1 px-2 py-0.5 bg-white border border-[#D5D0C5] rounded text-xs font-mono shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[10px] text-[#7A7569] font-sans font-bold uppercase">Ver:</span>
            <select
              value={(selectedVersion || activeVersion || "v2").toLowerCase()}
              onChange={(e) => {
                if (onSelectVersion) onSelectVersion(e.target.value);
              }}
              className="bg-transparent font-bold text-xs text-indigo-950 cursor-pointer focus:outline-none"
              title="Switch active model version in spreadsheet"
            >
              {availableVersions.map((v) => (
                <option key={`grid-ver-${v.versionTag}`} value={v.versionTag.toLowerCase()}>
                  {v.versionTag.toUpperCase()} {v.status === "accepted" ? "(Accepted)" : v.status === "rejected" ? "(Rejected)" : v.versionTag === "v1" ? "(Baseline)" : "(Active)"}
                </option>
              ))}
            </select>
          </div>

          <div className="h-4 w-px bg-[#D5D0C5] mx-1" />

          {/* Text Styling */}
          <button
            onClick={() => applyCellFormat("bold")}
            className={`p-1 rounded text-xs font-bold border transition-all cursor-pointer ${
              selectedCell?.isBold
                ? "bg-white text-indigo-950 border-indigo-500 shadow-2xs"
                : "bg-transparent hover:bg-white text-[#5A554E] border-transparent"
            }`}
            title="Bold (Ctrl+B)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => applyCellFormat("italic")}
            className="p-1 rounded text-xs border border-transparent hover:bg-white text-[#5A554E] transition-all cursor-pointer"
            title="Italic (Ctrl+I)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-[#D5D0C5] mx-1" />

          {/* Alignment */}
          <button
            onClick={() => applyCellFormat("alignLeft")}
            className="p-1 rounded hover:bg-white text-[#5A554E] transition-all cursor-pointer"
            title="Align Left"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => applyCellFormat("alignCenter")}
            className="p-1 rounded hover:bg-white text-[#5A554E] transition-all cursor-pointer"
            title="Align Center"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => applyCellFormat("alignRight")}
            className="p-1 rounded hover:bg-white text-[#5A554E] transition-all cursor-pointer"
            title="Align Right"
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-[#D5D0C5] mx-1" />

          {/* Financial Formats */}
          <button
            onClick={() => {
              const val = selectedCell?.value;
              if (typeof val === "number") {
                updateCell(selectedCol, selectedRow, `₹ ${val.toLocaleString("en-IN")}`);
              }
            }}
            className="flex items-center gap-0.5 px-1.5 py-1 text-xs font-mono font-bold hover:bg-white text-[#5A554E] rounded transition-all cursor-pointer"
            title="Format as Indian Rupee (₹)"
          >
            <IndianRupee className="w-3.5 h-3.5 text-emerald-700" />
          </button>

          <button
            onClick={() => {
              const val = selectedCell?.value;
              if (typeof val === "number") {
                updateCell(selectedCol, selectedRow, `${val}%`);
              }
            }}
            className="flex items-center gap-0.5 px-1.5 py-1 text-xs font-mono font-bold hover:bg-white text-[#5A554E] rounded transition-all cursor-pointer"
            title="Format as Percentage (%)"
          >
            <Percent className="w-3.5 h-3.5 text-indigo-700" />
          </button>

          <button
            onClick={handleAutoSum}
            className="flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded hover:bg-white text-[#5A554E] border border-transparent hover:border-[#D5D0C5] transition-all cursor-pointer"
            title="AutoSum (Σ)"
          >
            <Sigma className="w-3.5 h-3.5 text-indigo-600" />
            <span className="font-mono text-[11px]">AutoSum</span>
          </button>

          <div className="h-4 w-px bg-[#D5D0C5] mx-1" />

          {/* Grid Operations */}
          <button
            onClick={handleInsertRow}
            className="px-2 py-1 text-[11px] font-medium rounded hover:bg-white text-[#5A554E] transition-all cursor-pointer"
            title="Insert new row"
          >
            + Row
          </button>
          <button
            onClick={handleInsertCol}
            className="px-2 py-1 text-[11px] font-medium rounded hover:bg-white text-[#5A554E] transition-all cursor-pointer"
            title="Insert new column"
          >
            + Col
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
          {selectedCoord}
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
              updateCell(selectedCol, selectedRow, e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitEdit();
                setSelectedRow((r) => Math.min(r + 1, currentSheet.rowCount));
              }
            }}
            placeholder={`Enter value or formula for ${selectedCoord} (e.g. 40986, =B5*1.15, =SUM(B2:B10))` }
            className="w-full px-2.5 py-1 bg-white border border-[#D5D0C5] rounded text-xs font-mono text-[#1A1917] focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500 focus:outline-none shadow-2xs"
          />
        </div>

        {/* AI Citation pill if active cell has provenance */}
        {selectedCell?.isAiModified && selectedCell.aiCitation && (
          <button
            onClick={() =>
              setActiveCitationCell({
                coord: selectedCoord,
                citation: selectedCell.aiCitation!,
                delta: selectedCell.aiDelta,
              })
            }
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
        <table className="border-collapse table-fixed min-w-full select-text">
          {/* Top Column Letter Headers */}
          <thead className="sticky top-0 z-20 bg-[#F4F1EA] shadow-xs">
            <tr className="h-7 text-xs font-mono font-semibold text-[#6A655E]">
              {/* Top-Left Select All Corner */}
              <th className="w-12 bg-[#ECE8DF] border-b border-r border-[#D5D0C5] text-center sticky left-0 z-30 select-none">
                <span className="text-[10px] text-[#8C877D]">◢</span>
              </th>

              {/* Column Headers (A, B, C, D...) */}
              {currentSheet.columns.map((colLetter) => {
                const isColActive = selectedCol === colLetter;
                const customHeader = currentSheet.columnHeaders[colLetter];
                const widthPx = colLetter === "A" ? 300 : colLetter === "L" ? 340 : 130;

                return (
                  <th
                    key={colLetter}
                    onClick={() => setSelectedCol(colLetter)}
                    style={{ minWidth: widthPx, width: widthPx }}
                    className={`border-b border-r border-[#D5D0C5] px-2 py-1 text-center cursor-pointer transition-colors ${
                      isColActive
                        ? "bg-[#E8F5E9] text-[#107C41] font-bold border-b-2 border-b-[#107C41]"
                        : "bg-[#F4F1EA] hover:bg-[#EAE6DE]"
                    }`}
                  >
                    <div className="flex flex-col items-center">
                      <span className="text-xs">{colLetter}</span>
                      {customHeader && (
                        <span className="text-[10px] font-sans font-normal text-[#5A554E] truncate max-w-full">
                          {customHeader}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          {/* Grid Rows */}
          <tbody>
            {Array.from({ length: currentSheet.rowCount }, (_, rIdx) => {
              const rowNum = rIdx + 1;
              const isRowActive = selectedRow === rowNum;

              // Check if row matches search query
              const matchesSearch =
                !searchQuery ||
                currentSheet.columns.some((c) => {
                  const cell = currentSheet.data[`${c}${rowNum}`];
                  return (
                    cell &&
                    String(cell.value).toLowerCase().includes(searchQuery.toLowerCase())
                  );
                });

              if (!matchesSearch) return null;

              return (
                <tr key={rowNum} className="h-7 hover:bg-[#F9F8F5] transition-colors">
                  {/* Sticky Row Number (1, 2, 3...) */}
                  <td
                    onClick={() => setSelectedRow(rowNum)}
                    className={`w-12 border-b border-r border-[#D5D0C5] text-center font-mono text-[11px] select-none sticky left-0 z-10 cursor-pointer ${
                      isRowActive
                        ? "bg-[#E8F5E9] text-[#107C41] font-bold border-r-2 border-r-[#107C41]"
                        : "bg-[#F4F1EA] text-[#6A655E]"
                    }`}
                  >
                    {rowNum}
                  </td>

                  {/* Row Cells */}
                  {currentSheet.columns.map((colLetter) => {
                    const coord = `${colLetter}${rowNum}`;
                    const cell = currentSheet.data[coord];
                    const isSelected = selectedCol === colLetter && selectedRow === rowNum;
                    const isAi = cell?.isAiModified;

                    const alignClass =
                      cell?.align === "right"
                        ? "text-right"
                        : cell?.align === "center"
                        ? "text-center"
                        : "text-left";

                    const fontClass = cell?.isBold ? "font-bold" : "font-normal";
                    const isHeaderCell = cell?.isHeader;

                    const widthPx = colLetter === "A" ? 300 : colLetter === "L" ? 340 : 130;

                    return (
                      <td
                        key={coord}
                        id={`excel-cell-${coord}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isEditing && (selectedCol !== colLetter || selectedRow !== rowNum)) {
                            commitEdit();
                          }
                          setSelectedCol(colLetter);
                          setSelectedRow(rowNum);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setSelectedCol(colLetter);
                          setSelectedRow(rowNum);
                          setEditValue(cell?.formula || (cell?.value != null ? String(cell.value) : ""));
                          setFormulaInput(cell?.formula || (cell?.value != null ? String(cell.value) : ""));
                          setIsEditing(true);
                        }}
                        style={{ minWidth: widthPx, width: widthPx }}
                        className={`border-b border-r border-[#E0DCD3] px-2 py-1 text-xs relative cursor-cell tabular-nums transition-colors ${alignClass} ${fontClass} ${
                          isHeaderCell ? "bg-[#F7F5F0] text-[#1A1917] font-bold" : "text-[#1A1917]"
                        } ${
                          isSelected
                            ? "outline-2 outline-[#107C41] -outline-offset-2 z-10 bg-emerald-50/30 shadow-xs"
                            : "hover:bg-[#FAF8F4]"
                        }`}
                      >
                        {/* Cell Contents: Inline Input or Formatted Display */}
                        {isSelected && isEditing ? (
                          <input
                            ref={editInputRef}
                            autoFocus
                            type="text"
                            value={editValue}
                            onChange={(e) => {
                              setEditValue(e.target.value);
                              setFormulaInput(e.target.value);
                            }}
                            onBlur={commitEdit}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitEdit();
                                setSelectedRow((r) => Math.min(r + 1, currentSheet.rowCount));
                              } else if (e.key === "Tab") {
                                e.preventDefault();
                                commitEdit();
                                const currIdx = letterToColIndex(selectedCol);
                                if (e.shiftKey) {
                                  setSelectedCol(colIndexToLetter(Math.max(0, currIdx - 1)));
                                } else {
                                  setSelectedCol(colIndexToLetter(Math.min(currentSheet.colCount - 1, currIdx + 1)));
                                }
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setIsEditing(false);
                                setEditValue(cell?.formula || (cell?.value != null ? String(cell.value) : ""));
                              }
                            }}
                            className="w-full h-full bg-white text-xs font-mono text-[#1A1917] border border-emerald-600 rounded-2xs px-1 py-0.5 outline-none shadow-inner"
                          />
                        ) : (
                          <div className="flex items-center justify-between gap-1 overflow-hidden w-full">
                            <span className="truncate block font-inherit select-text">
                              {cell?.value != null ? String(cell.value) : ""}
                            </span>

                            {/* AI Provenance Marker */}
                            {isAi && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (cell.aiCitation) {
                                    setActiveCitationCell({
                                      coord,
                                      citation: cell.aiCitation,
                                      delta: cell.aiDelta,
                                    });
                                  }
                                }}
                                className="inline-flex items-center px-1 rounded text-[9px] font-extrabold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition-all shrink-0 cursor-pointer"
                                title="Click to view BSE/NSE filing citation"
                              >
                                ✦ AI
                              </button>
                            )}
                          </div>
                        )}

                        {/* Selected Cell Bottom-Right Fill Handle */}
                        {isSelected && !isEditing && (
                          <div className="absolute -bottom-1 -right-1 w-2 h-2 bg-[#107C41] border border-white z-20 pointer-events-auto cursor-crosshair" />
                        )}
                      </td>
                    );
                  })}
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
            const sheet = workbook[sheetName];
            const modCount = sheet?.modifiedCount || 0;
            const isRenamingThis = renamingSheet === sheetName;

            return (
              <div
                key={sheetName}
                className={`group flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-t-md transition-all whitespace-nowrap border-b-2 ${
                  isActive
                    ? "bg-white text-emerald-950 font-bold border-[#107C41] shadow-xs"
                    : "bg-[#F4F1EA] text-[#6A655E] border-transparent hover:bg-white/80 hover:text-[#1A1917]"
                }`}
              >
                {isRenamingThis ? (
                  <input
                    type="text"
                    autoFocus
                    value={renameSheetDraft}
                    onChange={(e) => setRenameSheetDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCommitSheetRename(sheetName);
                      if (e.key === "Escape") setRenamingSheet(null);
                    }}
                    onBlur={() => handleCommitSheetRename(sheetName)}
                    className="w-24 bg-[#FAF8F5] text-xs font-bold text-[#1A1917] px-1 py-0.2 rounded border border-[#107C41] focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      commitEdit();
                      setActiveSheetName(sheetName);
                      onSelectSheet?.(sheetName);
                    }}
                    onDoubleClick={() => {
                      setRenameSheetDraft(sheetName);
                      setRenamingSheet(sheetName);
                    }}
                    className="flex items-center gap-1.5 cursor-pointer"
                    title="Click to open sheet · Double-click to rename"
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
                )}

                {sheetNames.length > 1 && !isRenamingThis && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSheet(sheetName);
                    }}
                    className="opacity-0 group-hover:opacity-70 hover:!opacity-100 text-[#8C877D] hover:text-rose-600 text-[11px] font-bold leading-none px-0.5 cursor-pointer"
                    title={`Delete ${sheetName}`}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}

          {/* + Add Sheet Button */}
          <button
            onClick={handleAddSheet}
            className="p-1 rounded hover:bg-white text-[#6A655E] hover:text-[#1A1917] transition-all cursor-pointer"
            title="Insert new worksheet"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Quick Stats & Zoom Slider */}
        <div className="flex items-center gap-3 text-xs text-[#6A655E] font-mono shrink-0 pr-2">
          {statsSummary.hasValue && (
            <div className="flex items-center gap-2 bg-white px-2 py-0.5 rounded border border-[#D5D0C5]">
              <span className="text-[#8C877D]">SELECTED:</span>
              <span className="font-bold text-[#1A1917]">₹ {statsSummary.val}</span>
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

      {/* ─── 5. Grounded Citation Inspector Modal ──────────────────────────── */}
      {activeCitationCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-2xs p-4 animate-in fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-[#D5D0C5] max-w-lg w-full overflow-hidden animate-in zoom-in-95">
            {/* Header */}
            <div className="bg-emerald-800 text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-300" />
                <h3 className="font-bold text-sm">
                  Grounded Filing Evidence — Cell {activeCitationCell.coord}
                </h3>
              </div>
              <button
                onClick={() => setActiveCitationCell(null)}
                className="text-white/80 hover:text-white cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3 text-xs text-[#1A1917]">
              <div>
                <span className="text-[#7A7569] font-semibold">Statutory Document:</span>
                <p className="font-bold text-sm text-[#1A1917] mt-0.5">
                  {activeCitationCell.citation.document}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-[#F4F1EA] p-2.5 rounded-lg border border-[#E3DFD5]">
                <div>
                  <span className="text-[#7A7569] block text-[10px]">Exchange Filing Ref</span>
                  <span className="font-mono font-bold text-emerald-950">
                    {activeCitationCell.citation.filingRef}
                  </span>
                </div>
                <div>
                  <span className="text-[#7A7569] block text-[10px]">Verified Document Page</span>
                  <span className="font-mono font-bold text-emerald-950">
                    Page {activeCitationCell.citation.page}
                  </span>
                </div>
              </div>

              <div>
                <span className="text-[#7A7569] font-semibold">Verbatim Statutory Excerpt:</span>
                <blockquote className="mt-1 p-2.5 bg-amber-50/70 border-l-4 border-amber-500 rounded text-amber-950 font-serif italic text-xs leading-relaxed">
                  &ldquo;{activeCitationCell.citation.quote}&rdquo;
                </blockquote>
              </div>

              {activeCitationCell.delta && (
                <div className="flex items-center justify-between bg-emerald-50 p-2 rounded border border-emerald-200">
                  <span className="font-semibold text-emerald-900">Model Variance:</span>
                  <span className="font-mono font-bold text-emerald-800">
                    {activeCitationCell.delta}
                  </span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="bg-[#FAF8F5] px-4 py-3 border-t border-[#E3DFD5] flex items-center justify-between">
              <button
                onClick={() => setActiveCitationCell(null)}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-white border border-[#D5D0C5] hover:bg-[#F4F1EA] cursor-pointer"
              >
                Close
              </button>

              {onOpenCitation && (
                <button
                  onClick={() => {
                    const filing = activeCitationCell.citation.filingRef;
                    const pg = activeCitationCell.citation.page;
                    setActiveCitationCell(null);
                    onOpenCitation(filing, pg);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer shadow-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Document Viewer (Page {activeCitationCell.citation.page})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
