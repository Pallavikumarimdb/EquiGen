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
  Undo2,
  Redo2,
  Copy,
  ClipboardPaste,
  PaintBucket,
  Snowflake,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Maximize2,
  Minimize2,
  Trash2,
  BarChart3,
  BarChart2,
} from "lucide-react";
import {
  generateVersionedExcelWorkbook,
  getWorkbookStorageKey,
  normalizeWorkbookVersionKey,
  normalizeWorkbookModel,
  recalculateWorkbookFormulas,
  evaluateExcelFormula,
  formatExcelDisplayValue,
  parseNumericCellValue,
  buildChartFromGridSelection,
  indexToExcelCol,
  excelColToIndex,
  computeRangeStats,
  type ExcelWorkbookModel,
  type ExcelGridSheet,
  type ExcelCellData,
  type ExcelSheetChart,
} from "./financialModelData";
import {
  appendWorkspaceChangelogEvent,
  getWorkspaceVersions,
  type WorkspaceVersion,
} from "@/lib/workspace/workspaceManager";
import { calculateChangeDelta } from "@/lib/workspace/changelogChain";
import {
  isValidExcelWorkbookModel,
  persistUploadedExcelToWorkspace,
} from "./excelParser";
import { isDarkHexColor } from "./excelOoxmlUtils";
import { ExcelChartsPanel } from "./ExcelChartsPanel";
import {
  recordTelemetryCellEdit,
  updateLiveWorkspaceTelemetry,
} from "@/lib/workspace/liveWorkspaceTelemetry";

const MAX_UNDO_STEPS = 30;
const DEFAULT_ROW_HEIGHT = 23;
const BG_SWATCHES = [
  { label: "Clear Fill", color: "" },
  { label: "Scenario Yellow", color: "#FEF3C7" },
  { label: "Excel Input Yellow", color: "#FFF2CC" },
  { label: "Bright Yellow", color: "#FEF08A" },
  { label: "Section Slate", color: "#F1F5F9" },
  { label: "Verified Green", color: "#ECFDF5" },
  { label: "Highlight Blue", color: "#EFF6FF" },
  { label: "Flag Rose", color: "#FFF1F2" },
  { label: "Header Navy", color: "#1E293B" },
] as const;

const TEXT_SWATCHES = [
  { label: "Auto", color: "" },
  { label: "Dark Ink", color: "#1A1917" },
  { label: "Input Blue", color: "#1D4ED8" },
  { label: "Link Green", color: "#15803D" },
  { label: "Alert Red", color: "#DC2626" },
  { label: "White", color: "#FFFFFF" },
] as const;

function getEffectiveColWidth(sheet: ExcelGridSheet, colLetter: string): number {
  const custom = sheet.colWidths?.[colLetter];
  if (typeof custom === "number" && custom >= 60) return custom;
  return colLetter === "A" ? 280 : colLetter === "L" ? 320 : 125;
}

function getEffectiveRowHeight(sheet: ExcelGridSheet, rowNum: number): number {
  const custom = sheet.rowHeights?.[rowNum];
  if (typeof custom === "number" && custom >= 20) return custom;
  return DEFAULT_ROW_HEIGHT;
}

interface UploadedExcelMeta {
  fileName?: string;
}

function readUploadedExcelMeta(ticker: string): UploadedExcelMeta | null {
  try {
    const raw = localStorage.getItem(`equigen_uploaded_excel_meta_${ticker}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UploadedExcelMeta;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_e) {
    return null;
  }
}

function loadValidWorkbookModel(ticker: string, versionKey?: string): ExcelWorkbookModel {
  const storageKey = getWorkbookStorageKey(ticker, versionKey);
  try {
    const cached = localStorage.getItem(storageKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (isValidExcelWorkbookModel(parsed)) {
        return normalizeWorkbookModel(parsed);
      }
      // Discard malformed legacy/corrupted cache payloads (e.g. SheetData `{ rows }` accidentally written here)
      localStorage.removeItem(storageKey);
    }
  } catch (_e) {}
  return generateVersionedExcelWorkbook(ticker, versionKey);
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
  isFocusMode?: boolean;
  onToggleFocusMode?: (next?: boolean) => void;
  isCopilotOpen?: boolean;
  onToggleCopilot?: () => void;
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
  isFocusMode,
  onToggleFocusMode,
  isCopilotOpen,
  onToggleCopilot,
}: InteractiveExcelGridProps) {
  const versionKey = normalizeWorkbookVersionKey(selectedVersion || activeVersion);
  const storageKey = getWorkbookStorageKey(ticker, versionKey);

  // Load versions from unified workspace manager
  const [availableVersions, setAvailableVersions] = useState<WorkspaceVersion[]>(() => {
    return getWorkspaceVersions(ticker);
  });
  const [uploadedExcelMeta, setUploadedExcelMeta] = useState<UploadedExcelMeta | null>(() =>
    readUploadedExcelMeta(ticker)
  );

  // Load initial workbook model from local storage or generated versioned baseline
  const [workbook, setWorkbook] = useState<ExcelWorkbookModel>(() =>
    loadValidWorkbookModel(ticker, versionKey)
  );

  useEffect(() => {
    const reload = () => {
      setAvailableVersions(getWorkspaceVersions(ticker));
      setUploadedExcelMeta(readUploadedExcelMeta(ticker));
      setWorkbook(loadValidWorkbookModel(ticker, versionKey));
    };
    window.addEventListener("equigen:workspace-updated", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener("equigen:workspace-updated", reload);
      window.removeEventListener("storage", reload);
    };
  }, [ticker, versionKey]);

  // Re-generate or reload if ticker or selected version/custom file changes
  useEffect(() => {
    setUploadedExcelMeta(readUploadedExcelMeta(ticker));
    setWorkbook(loadValidWorkbookModel(ticker, versionKey));
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryMeta({ canUndo: false, canRedo: false });
  }, [ticker, versionKey]);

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
      colWidths: rawSheet?.colWidths,
      rowHeights: rawSheet?.rowHeights,
      frozenRows: rawSheet?.frozenRows,
      frozenCols: rawSheet?.frozenCols,
      charts: rawSheet?.charts,
      images: rawSheet?.images,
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

  // Selected cell coordinate & rectangular range anchor
  const [selectedCol, setSelectedCol] = useState<string>("B");
  const [selectedRow, setSelectedRow] = useState<number>(2);
  const [selectionAnchor, setSelectionAnchor] = useState<{ col: string; row: number }>({
    col: "B",
    row: 2,
  });
  const [isDraggingSelection, setIsDraggingSelection] = useState<boolean>(false);

  // Undo / Redo stacks
  const undoStackRef = useRef<ExcelWorkbookModel[]>([]);
  const redoStackRef = useRef<ExcelWorkbookModel[]>([]);
  const [historyMeta, setHistoryMeta] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });
  const internalClipboardRef = useRef<string>("");

  // Column & row resize drag state
  const resizingColRef = useRef<{ col: string; startX: number; startWidth: number } | null>(null);
  const resizingRowRef = useRef<{ row: number; startY: number; startHeight: number } | null>(null);

  // Freeze panes, viewport Focus mode & UI overlays
  const [freezeFirstRow, setFreezeFirstRow] = useState<boolean>(false);
  const [freezeFirstCol, setFreezeFirstCol] = useState<boolean>(false);
  const [localFocusMode, setLocalFocusMode] = useState<boolean>(false);
  const isFullscreen = isFocusMode ?? localFocusMode;
  const toggleFocusMode = useCallback(
    (nextVal?: boolean) => {
      const target = typeof nextVal === "boolean" ? nextVal : !isFullscreen;
      if (onToggleFocusMode) {
        onToggleFocusMode(target);
      } else {
        setLocalFocusMode(target);
      }
    },
    [isFullscreen, onToggleFocusMode]
  );
  const triggerToggleCopilot = useCallback(() => {
    if (onToggleCopilot) {
      onToggleCopilot();
    } else if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("equigen:open-copilot"));
    }
  }, [onToggleCopilot]);
  const [isToolbarCollapsed, setIsToolbarCollapsed] = useState<boolean>(false);
  const [showFillMenu, setShowFillMenu] = useState<boolean>(false);
  const [showChartsPanel, setShowChartsPanel] = useState<boolean>(false);
  const [chartNotice, setChartNotice] = useState<string | null>(null);
  const [cellContextMenu, setCellContextMenu] = useState<{
    x: number;
    y: number;
    col: string;
    row: number;
  } | null>(null);

  // Active cell edit state
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editValue, setEditValue] = useState<string>("");
  const editInputRef = useRef<HTMLInputElement>(null);

  // Formula bar state
  const [formulaInput, setFormulaInput] = useState<string>("");

  // Search filter
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Zoom scale: 75% - 150%
  const [zoomLevel, setZoomLevel] = useState<number>(100);

  // Grounded citation card modal / popover
  const [activeCitationCell, setActiveCitationCell] = useState<{
    coord: string;
    citation: NonNullable<ExcelCellData["aiCitation"]>;
    delta?: string;
  } | null>(null);

  // Refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const sheetTabsScrollRef = useRef<HTMLDivElement>(null);

  const selectedCoord = `${selectedCol}${selectedRow}`;
  const anchorCoord = `${selectionAnchor.col}${selectionAnchor.row}`;
  const selectedCell = currentSheet.data?.[selectedCoord];

  // Normalized selection bounding box
  const selectionBounds = useMemo(() => {
    const c1 = Math.min(excelColToIndex(selectionAnchor.col), excelColToIndex(selectedCol));
    const c2 = Math.max(excelColToIndex(selectionAnchor.col), excelColToIndex(selectedCol));
    const r1 = Math.min(selectionAnchor.row, selectedRow);
    const r2 = Math.max(selectionAnchor.row, selectedRow);
    return { c1, c2, r1, r2, isMulti: c1 !== c2 || r1 !== r2 };
  }, [selectionAnchor, selectedCol, selectedRow]);

  // Broadcast real-time grid telemetry (active sheet, range, cells, charts, version) to AI Chat & Copilot
  useEffect(() => {
    if (!ticker) return;
    const rangeLabel = selectionBounds.isMulti
      ? `${indexToExcelCol(selectionBounds.c1)}${selectionBounds.r1}:${indexToExcelCol(selectionBounds.c2)}${selectionBounds.r2}`
      : selectedCoord;

    const previewCells: Array<{
      coord: string;
      value: string | number | undefined;
      formula?: string;
      numFmt?: string;
      fillHex?: string;
    }> = [];

    for (let r = selectionBounds.r1; r <= selectionBounds.r2 && previewCells.length < 40; r++) {
      for (let c = selectionBounds.c1; c <= selectionBounds.c2 && previewCells.length < 40; c++) {
        const coord = `${indexToExcelCol(c)}${r}`;
        const cell = currentSheet.data?.[coord];
        if (!cell && selectionBounds.isMulti) continue;
        previewCells.push({
          coord,
          value: cell?.value,
          formula: cell?.formula,
          numFmt: cell?.numFmt,
          fillHex: cell?.bgColor,
        });
      }
    }

    updateLiveWorkspaceTelemetry(ticker, {
      activeVersionTag: versionKey || "v2",
      activeSubTab: "workbook",
      activeSheetName,
      selectedRange: rangeLabel,
      selectedCellValues: previewCells,
      activeSheetCharts: (currentSheet.charts || []).map((ch) => ({
        id: ch.id,
        title: ch.title,
        type: ch.type,
        categoriesRef: ch.series?.[0]?.categoriesFormula,
      })),
    });
  }, [ticker, versionKey, activeSheetName, selectionBounds, selectedCoord, currentSheet.data, currentSheet.charts]);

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
      }, 10);
    }
  }, [isEditing]);

  // Global mouse listeners for range drag + column/row resizing + dismiss context menu
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (resizingColRef.current) {
        const { col, startX, startWidth } = resizingColRef.current;
        const delta = (e.clientX - startX) / (zoomLevel / 100);
        const nextWidth = Math.max(64, Math.min(640, Math.round(startWidth + delta)));
        setWorkbook((prev) => {
          const sheet = prev[activeSheetName];
          if (!sheet) return prev;
          return {
            ...prev,
            [activeSheetName]: {
              ...sheet,
              colWidths: { ...(sheet.colWidths || {}), [col]: nextWidth },
            },
          };
        });
      } else if (resizingRowRef.current) {
        const { row, startY, startHeight } = resizingRowRef.current;
        const delta = (e.clientY - startY) / (zoomLevel / 100);
        const nextHeight = Math.max(22, Math.min(240, Math.round(startHeight + delta)));
        setWorkbook((prev) => {
          const sheet = prev[activeSheetName];
          if (!sheet) return prev;
          return {
            ...prev,
            [activeSheetName]: {
              ...sheet,
              rowHeights: { ...(sheet.rowHeights || {}), [row]: nextHeight },
            },
          };
        });
      }
    };

    const handleMouseUp = () => {
      if (resizingColRef.current || resizingRowRef.current) {
        resizingColRef.current = null;
        resizingRowRef.current = null;
        setWorkbook((latest) => {
          try {
            localStorage.setItem(storageKey, JSON.stringify(latest));
          } catch (_e) {}
          return latest;
        });
      }
      setIsDraggingSelection(false);
    };

    const handleWindowClick = () => {
      setCellContextMenu(null);
      setShowFillMenu(false);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("click", handleWindowClick);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("click", handleWindowClick);
    };
  }, [activeSheetName, storageKey, zoomLevel]);

  // Persist edits to localStorage and push onto undo stack
  const saveWorkbook = useCallback(
    (newWb: ExcelWorkbookModel, recordUndo = true) => {
      setWorkbook((prev) => {
        if (recordUndo && prev !== newWb) {
          undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_STEPS - 1)), prev];
          redoStackRef.current = [];
          setHistoryMeta({ canUndo: true, canRedo: false });
        }
        try {
          localStorage.setItem(storageKey, JSON.stringify(newWb));
        } catch (_e) {}
        return newWb;
      });
    },
    [storageKey]
  );

  const handleUndo = useCallback(() => {
    const prevSnapshot = undoStackRef.current.pop();
    if (!prevSnapshot) return;
    setWorkbook((curr) => {
      redoStackRef.current.push(curr);
      setHistoryMeta({
        canUndo: undoStackRef.current.length > 0,
        canRedo: true,
      });
      try {
        localStorage.setItem(storageKey, JSON.stringify(prevSnapshot));
      } catch (_e) {}
      return prevSnapshot;
    });
  }, [storageKey]);

  const handleRedo = useCallback(() => {
    const nextSnapshot = redoStackRef.current.pop();
    if (!nextSnapshot) return;
    setWorkbook((curr) => {
      undoStackRef.current.push(curr);
      setHistoryMeta({
        canUndo: true,
        canRedo: redoStackRef.current.length > 0,
      });
      try {
        localStorage.setItem(storageKey, JSON.stringify(nextSnapshot));
      } catch (_e) {}
      return nextSnapshot;
    });
  }, [storageKey]);

  // Double-click column border to auto-fit width to cell contents
  const handleAutoFitColumn = useCallback(
    (colLetter: string) => {
      const sheet = workbook[activeSheetName];
      if (!sheet) return;
      let maxLen = (sheet.columnHeaders?.[colLetter] || "").length;
      for (let r = 1; r <= sheet.rowCount; r++) {
        const cell = sheet.data?.[`${colLetter}${r}`];
        if (!cell || cell.mergedInto || (cell.colSpan && cell.colSpan > 1)) continue;
        const textLen = String(cell.value ?? "").length;
        if (textLen > maxLen) maxLen = textLen;
      }
      const optimalWidth = Math.max(84, Math.min(480, Math.round(maxLen * 7.6 + 28)));
      saveWorkbook({
        ...workbook,
        [activeSheetName]: {
          ...sheet,
          colWidths: { ...(sheet.colWidths || {}), [colLetter]: optimalWidth },
        },
      });
    },
    [workbook, activeSheetName, saveWorkbook]
  );

  // Double-click row border to reset row height to default
  const handleAutoFitRow = useCallback(
    (rowNum: number) => {
      const sheet = workbook[activeSheetName];
      if (!sheet) return;
      const nextHeights = { ...(sheet.rowHeights || {}) };
      delete nextHeights[rowNum];
      saveWorkbook({
        ...workbook,
        [activeSheetName]: {
          ...sheet,
          rowHeights: nextHeights,
        },
      });
    },
    [workbook, activeSheetName, saveWorkbook]
  );

  // Move active cell and optionally extend selection range
  const selectCoord = useCallback(
    (col: string, row: number, extendRange = false) => {
      setSelectedCol(col);
      setSelectedRow(row);
      if (!extendRange) {
        setSelectionAnchor({ col, row });
      }
    },
    []
  );

  // Listen for direct cell-jump events from Change Log Timeline or Diff Inspector
  useEffect(() => {
    const handleFocusCell = (e: Event) => {
      const detail = (e as CustomEvent<{ ticker?: string; sheet?: string; coord?: string }>).detail;
      if (!detail?.coord) return;
      if (detail.ticker && detail.ticker.toUpperCase() !== ticker.toUpperCase()) return;
      if (detail.sheet && workbook[detail.sheet]) {
        setActiveSheetName(detail.sheet);
      }
      const match = detail.coord.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
      if (match) {
        setSelectedCol(match[1]);
        setSelectedRow(Number(match[2]));
      }
    };
    window.addEventListener("equigen:focus-workspace-cell", handleFocusCell);
    return () => window.removeEventListener("equigen:focus-workspace-cell", handleFocusCell);
  }, [ticker, workbook]);

  // Update a single cell's value or formula
  const updateCell = useCallback(
    (col: string, row: number, rawInput: string) => {
      const coord = `${col}${row}`;
      const isFormula = rawInput.trim().startsWith("=");
      const currentSheetSnapshot = workbook[activeSheetName];
      const currentCell = currentSheetSnapshot?.data?.[coord] || { value: "" };

      let computedValue: string | number = rawInput;
      if (currentSheetSnapshot) {
        if (isFormula) {
          computedValue = evaluateExcelFormula(rawInput, currentSheetSnapshot.data, workbook);
        } else {
          const cleanNum = rawInput.replace(/,/g, "").trim();
          if (cleanNum !== "" && !isNaN(Number(cleanNum))) {
            computedValue = Number(cleanNum);
          }
        }
      }

      const oldStr = currentCell.value != null ? String(currentCell.value) : "";
      const newStr = String(computedValue);
      const nextFormula = isFormula ? rawInput : undefined;
      const didChange = oldStr !== newStr || (currentCell.formula || undefined) !== nextFormula;

      if (currentSheetSnapshot) {
        undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_STEPS - 1)), workbook];
        redoStackRef.current = [];
        setHistoryMeta({ canUndo: true, canRedo: false });

        const updatedCell: ExcelCellData = {
          ...currentCell,
          value: computedValue,
          formula: nextFormula,
        };

        const updatedSheet: ExcelGridSheet = {
          ...currentSheetSnapshot,
          data: {
            ...currentSheetSnapshot.data,
            [coord]: updatedCell,
          },
        };

        const newWb = recalculateWorkbookFormulas({
          ...workbook,
          [activeSheetName]: updatedSheet,
        });

        try {
          localStorage.setItem(storageKey, JSON.stringify(newWb));
        } catch (_e) {}

        setWorkbook(newWb);
      }

      if (didChange) {
        recordTelemetryCellEdit(ticker, activeSheetName, coord, oldStr, newStr);
        const rowLabel = currentSheetSnapshot?.data?.[`A${row}`]?.value;
        const metricName =
          rowLabel != null && String(rowLabel).trim()
            ? String(rowLabel).trim()
            : `${activeSheetName}!${coord}`;
        const { delta, isNegative } = calculateChangeDelta(oldStr, newStr);

        appendWorkspaceChangelogEvent(ticker, {
          eventType: "manual_edit",
          title: `Manual Cell Edit: ${metricName} (${coord})`,
          triggerType: "manual",
          triggerSource: `Direct Spreadsheet Edit on ${activeSheetName}!${coord}`,
          exchange: "Analyst Workbook",
          actorName: "Research Analyst (Direct Edit)",
          actorRole: "Equity Research Analyst",
          changes: [
            {
              cellId: `${activeSheetName}!${coord}`,
              metric: metricName,
              sheet: activeSheetName,
              oldValue: oldStr || "—",
              newValue: newStr || "—",
              oldFormula: currentCell.formula,
              newFormula: nextFormula,
              delta,
              isNegative,
              reason: nextFormula
                ? `Updated cell formula to ${nextFormula}`
                : `Analyst edited ${coord} directly in grid`,
              citation: `${activeSheetName}!${coord}`,
            },
          ],
        });
      }
    },
    [activeSheetName, storageKey, ticker, workbook]
  );

  // Clear all cells inside selected range
  const clearSelectedRange = useCallback(() => {
    const sheet = workbook[activeSheetName];
    if (!sheet) return;
    const nextData = { ...sheet.data };
    for (let r = selectionBounds.r1; r <= selectionBounds.r2; r++) {
      for (let c = selectionBounds.c1; c <= selectionBounds.c2; c++) {
        const coord = `${indexToExcelCol(c)}${r}`;
        const existing = nextData[coord];
        if (existing && !existing.mergedInto) {
          nextData[coord] = { ...existing, value: "", formula: undefined };
        }
      }
    }
    saveWorkbook({
      ...workbook,
      [activeSheetName]: { ...sheet, data: nextData },
    });
  }, [workbook, activeSheetName, selectionBounds, saveWorkbook]);

  // Copy selected range as TSV
  const handleCopyRange = useCallback(() => {
    const lines: string[] = [];
    for (let r = selectionBounds.r1; r <= selectionBounds.r2; r++) {
      const cols: string[] = [];
      for (let c = selectionBounds.c1; c <= selectionBounds.c2; c++) {
        const coord = `${indexToExcelCol(c)}${r}`;
        const cell = currentSheet.data?.[coord];
        cols.push(cell?.formula || (cell?.value != null ? String(cell.value) : ""));
      }
      lines.push(cols.join("\t"));
    }
    const tsv = lines.join("\n");
    internalClipboardRef.current = tsv;
    navigator.clipboard?.writeText(tsv).catch(() => {});
  }, [selectionBounds, currentSheet.data]);

  // Paste TSV matrix starting at selected cell
  const handlePasteTsv = useCallback(
    (tsvText: string) => {
      if (!tsvText) return;
      const sheet = workbook[activeSheetName];
      if (!sheet) return;

      const rows = tsvText.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
      const startColIdx = excelColToIndex(selectedCol);
      const nextData = { ...sheet.data };
      let maxNeededRow = sheet.rowCount;
      let maxNeededCol = sheet.colCount;

      rows.forEach((line, rOff) => {
        const targetRow = selectedRow + rOff;
        if (targetRow > maxNeededRow) maxNeededRow = targetRow;
        const cells = line.split("\t");
        cells.forEach((rawCell, cOff) => {
          const targetColIdx = startColIdx + cOff;
          if (targetColIdx + 1 > maxNeededCol) maxNeededCol = targetColIdx + 1;
          const coord = `${indexToExcelCol(targetColIdx)}${targetRow}`;
          const trimmed = rawCell.trim();
          const isFormula = trimmed.startsWith("=");
          const val = isFormula
            ? evaluateExcelFormula(trimmed, nextData, workbook)
            : trimmed !== "" && !isNaN(Number(trimmed.replace(/,/g, "")))
            ? Number(trimmed.replace(/,/g, ""))
            : rawCell;
          nextData[coord] = {
            ...(nextData[coord] || { value: "" }),
            value: val,
            formula: isFormula ? trimmed : undefined,
          };
        });
      });

      const nextColumns = [...sheet.columns];
      while (nextColumns.length < maxNeededCol) {
        nextColumns.push(indexToExcelCol(nextColumns.length));
      }

      saveWorkbook({
        ...workbook,
        [activeSheetName]: {
          ...sheet,
          columns: nextColumns,
          colCount: nextColumns.length,
          rowCount: maxNeededRow,
          data: nextData,
        },
      });
    },
    [workbook, activeSheetName, selectedCol, selectedRow, saveWorkbook]
  );

  // Commit inline edit
  const commitEdit = useCallback(() => {
    if (isEditing) {
      updateCell(selectedCol, selectedRow, editValue);
      setIsEditing(false);
    }
  }, [isEditing, selectedCol, selectedRow, editValue, updateCell]);

  // Formatting operations applied across full selected range
  const applyCellFormat = useCallback(
    (
      type: "bold" | "italic" | "alignLeft" | "alignCenter" | "alignRight" | "bgColor" | "textColor",
      colorValue?: string
    ) => {
      const sheet = workbook[activeSheetName];
      if (!sheet) return;
      const nextData = { ...sheet.data };
      const anchorCell = sheet.data?.[selectedCoord];
      const nextBold = !anchorCell?.isBold;
      const nextItalic = !anchorCell?.isItalic;

      for (let r = selectionBounds.r1; r <= selectionBounds.r2; r++) {
        for (let c = selectionBounds.c1; c <= selectionBounds.c2; c++) {
          const coord = `${indexToExcelCol(c)}${r}`;
          const cell = nextData[coord] || { value: "" };
          const updated: ExcelCellData = { ...cell };
          if (type === "bold") updated.isBold = nextBold;
          if (type === "italic") updated.isItalic = nextItalic;
          if (type === "alignLeft") updated.align = "left";
          if (type === "alignCenter") updated.align = "center";
          if (type === "alignRight") updated.align = "right";
          if (type === "bgColor") updated.bgColor = colorValue || undefined;
          if (type === "textColor") updated.textColor = colorValue || undefined;
          nextData[coord] = updated;
        }
      }

      saveWorkbook({
        ...workbook,
        [activeSheetName]: {
          ...sheet,
          data: nextData,
        },
      });
    },
    [workbook, activeSheetName, selectedCoord, selectionBounds, saveWorkbook]
  );

  const applyCellBorderPreset = useCallback(
    (preset: "all" | "bottom" | "total" | "none") => {
      const sheet = workbook[activeSheetName];
      if (!sheet) return;
      const nextData = { ...sheet.data };
      const thin = "1px solid #475569";
      const dbl = "3px double #1E293B";

      for (let r = selectionBounds.r1; r <= selectionBounds.r2; r++) {
        for (let c = selectionBounds.c1; c <= selectionBounds.c2; c++) {
          const coord = `${indexToExcelCol(c)}${r}`;
          const cell = nextData[coord] || { value: "" };
          const updated: ExcelCellData = { ...cell };
          if (preset === "none") {
            delete updated.borders;
          } else if (preset === "all") {
            updated.borders = { top: thin, bottom: thin, left: thin, right: thin };
          } else if (preset === "bottom") {
            updated.borders = { ...(updated.borders || {}), bottom: thin };
          } else if (preset === "total") {
            updated.borders = { top: thin, bottom: dbl };
          }
          nextData[coord] = updated;
        }
      }

      saveWorkbook({
        ...workbook,
        [activeSheetName]: { ...sheet, data: nextData },
      });
    },
    [workbook, activeSheetName, selectionBounds, saveWorkbook]
  );

  const handleToggleDataBars = useCallback(() => {
    const sheet = workbook[activeSheetName];
    if (!sheet) return;
    const nextData = { ...sheet.data };
    const numericCells: Array<{ coord: string; absVal: number }> = [];
    let anyHasBar = false;

    for (let r = selectionBounds.r1; r <= selectionBounds.r2; r++) {
      for (let c = selectionBounds.c1; c <= selectionBounds.c2; c++) {
        const coord = `${indexToExcelCol(c)}${r}`;
        const cell = nextData[coord];
        if (!cell) continue;
        if (typeof cell.dataBarPct === "number" && cell.dataBarPct > 0) {
          anyHasBar = true;
        }
        const parsedNum = parseNumericCellValue(cell.value);
        if (parsedNum !== null) {
          numericCells.push({ coord, absVal: Math.abs(parsedNum) });
        }
      }
    }

    if (anyHasBar) {
      for (let r = selectionBounds.r1; r <= selectionBounds.r2; r++) {
        for (let c = selectionBounds.c1; c <= selectionBounds.c2; c++) {
          const coord = `${indexToExcelCol(c)}${r}`;
          if (nextData[coord]) {
            const copy = { ...nextData[coord] };
            delete copy.dataBarPct;
            delete copy.dataBarColor;
            nextData[coord] = copy;
          }
        }
      }
    } else if (numericCells.length > 0) {
      const maxVal = Math.max(1e-9, ...numericCells.map((item) => item.absVal));
      for (const item of numericCells) {
        const pct = Math.max(6, Math.min(100, Math.round((item.absVal / maxVal) * 100)));
        const raw = parseNumericCellValue(nextData[item.coord].value) ?? 0;
        nextData[item.coord] = {
          ...nextData[item.coord],
          dataBarPct: pct,
          dataBarColor: raw < 0 ? "rgba(225, 29, 72, 0.16)" : "rgba(16, 124, 65, 0.16)",
        };
      }
    }

    saveWorkbook({
      ...workbook,
      [activeSheetName]: { ...sheet, data: nextData },
    });
  }, [workbook, activeSheetName, selectionBounds, saveWorkbook]);

  const handleCreateChartFromSelection = useCallback(
    (chartType: ExcelSheetChart["type"] = "column") => {
      const sheet = workbook[activeSheetName] || currentSheet;
      if (!sheet) {
        setShowChartsPanel(true);
        setChartNotice("Active worksheet is not ready yet. Select a numeric table range and try again.");
        return;
      }

      const { chart, error } = buildChartFromGridSelection(
        sheet,
        activeSheetName,
        selectionBounds,
        selectedRow,
        chartType
      );

      setShowChartsPanel(true);
      if (!chart) {
        setChartNotice(
          error || "Select a range containing numeric values to generate a chart."
        );
        return;
      }

      setChartNotice(null);
      saveWorkbook({
        ...workbook,
        [activeSheetName]: {
          ...sheet,
          charts: [...(sheet.charts || []), chart],
        },
      });
    },
    [workbook, activeSheetName, currentSheet, selectionBounds, selectedRow, saveWorkbook]
  );

  const handleChangeChartType = useCallback(
    (chartId: string, nextType: ExcelSheetChart["type"]) => {
      const sheet = workbook[activeSheetName];
      if (!sheet?.charts) return;
      saveWorkbook({
        ...workbook,
        [activeSheetName]: {
          ...sheet,
          charts: sheet.charts.map((c) => (c.id === chartId ? { ...c, type: nextType } : c)),
        },
      });
    },
    [workbook, activeSheetName, saveWorkbook]
  );

  const handleDeleteChart = useCallback(
    (chartId: string) => {
      const sheet = workbook[activeSheetName];
      if (!sheet?.charts) return;
      saveWorkbook({
        ...workbook,
        [activeSheetName]: {
          ...sheet,
          charts: sheet.charts.filter((c) => c.id !== chartId),
        },
      });
    },
    [workbook, activeSheetName, saveWorkbook]
  );

  // Keyboard navigation & cell shortcuts
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Allow typing normally inside Search / Rename / Formula Bar inputs
      const targetTag = (e.target as HTMLElement)?.tagName;
      if (targetTag === "INPUT" && !isEditing) return;

      if (isEditing) {
        if (e.key === "Enter") {
          e.preventDefault();
          commitEdit();
          selectCoord(selectedCol, Math.min(selectedRow + 1, currentSheet.rowCount));
        } else if (e.key === "Tab") {
          e.preventDefault();
          commitEdit();
          const currIdx = excelColToIndex(selectedCol);
          const nextCol = e.shiftKey
            ? indexToExcelCol(Math.max(0, currIdx - 1))
            : indexToExcelCol(Math.min(currentSheet.colCount - 1, currIdx + 1));
          selectCoord(nextCol, selectedRow);
        } else if (e.key === "Escape") {
          e.preventDefault();
          setIsEditing(false);
          const cell = currentSheet.data[selectedCoord];
          setEditValue(cell?.formula || (cell?.value != null ? String(cell.value) : ""));
        }
        return;
      }

      const isMod = e.ctrlKey || e.metaKey;
      if (isMod && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFocusMode();
        return;
      }
      if (e.key === "Escape" && isFullscreen) {
        e.preventDefault();
        toggleFocusMode(false);
        return;
      }
      if (isMod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (isMod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (isMod && e.key.toLowerCase() === "c") {
        e.preventDefault();
        handleCopyRange();
        return;
      }
      if (isMod && e.key.toLowerCase() === "v") {
        e.preventDefault();
        if (navigator.clipboard?.readText) {
          navigator.clipboard
            .readText()
            .then((txt) => handlePasteTsv(txt || internalClipboardRef.current))
            .catch(() => handlePasteTsv(internalClipboardRef.current));
        } else {
          handlePasteTsv(internalClipboardRef.current);
        }
        return;
      }
      if (isMod && e.key.toLowerCase() === "b") {
        e.preventDefault();
        applyCellFormat("bold");
        return;
      }
      if (isMod && e.key.toLowerCase() === "i") {
        e.preventDefault();
        applyCellFormat("italic");
        return;
      }

      // Navigation mode
      if (e.key === "ArrowUp") {
        e.preventDefault();
        selectCoord(selectedCol, Math.max(1, selectedRow - 1), e.shiftKey);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        selectCoord(selectedCol, Math.min(currentSheet.rowCount, selectedRow + 1), e.shiftKey);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const currIdx = excelColToIndex(selectedCol);
        selectCoord(indexToExcelCol(Math.max(0, currIdx - 1)), selectedRow, e.shiftKey);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const currIdx = excelColToIndex(selectedCol);
        selectCoord(
          indexToExcelCol(Math.min(currentSheet.colCount - 1, currIdx + 1)),
          selectedRow,
          e.shiftKey
        );
      } else if (e.key === "Tab") {
        e.preventDefault();
        const currIdx = excelColToIndex(selectedCol);
        const nextCol = e.shiftKey
          ? indexToExcelCol(Math.max(0, currIdx - 1))
          : indexToExcelCol(Math.min(currentSheet.colCount - 1, currIdx + 1));
        selectCoord(nextCol, selectedRow);
      } else if (e.key === "Enter" || e.key === "F2") {
        e.preventDefault();
        setIsEditing(true);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        clearSelectedRange();
      } else if (e.key.length === 1 && !isMod && !e.altKey) {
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
      selectCoord,
      handleUndo,
      handleRedo,
      handleCopyRange,
      handlePasteTsv,
      applyCellFormat,
      clearSelectedRange,
      isFullscreen,
      toggleFocusMode,
    ]
  );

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
    const nextLetter = indexToExcelCol(sheet.columns.length);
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
        localStorage.removeItem(storageKey);
      } catch (_e) {}
      const fresh = generateVersionedExcelWorkbook(ticker, versionKey);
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
        onSelectVersion?.("custom");
        setWorkbook(gridModel);
        const first = Object.keys(gridModel)[0];
        setActiveSheetName(first);
        onSelectSheet?.(first);
        const firstSheet = gridModel[first];
        if ((firstSheet?.charts && firstSheet.charts.length > 0) || (firstSheet?.images && firstSheet.images.length > 0)) {
          setShowChartsPanel(true);
        }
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

            if (cellData.isBold || cellData.isHeader || cellData.isItalic || cellData.textColor) {
              excelCell.font = {
                bold: Boolean(cellData.isBold || cellData.isHeader),
                italic: Boolean(cellData.isItalic),
                ...(cellData.textColor
                  ? { color: { argb: `FF${cellData.textColor.replace("#", "")}` } }
                  : {}),
              };
            }

            if (cellData.bgColor) {
              excelCell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: `FF${cellData.bgColor.replace("#", "")}` },
              };
            } else if (cellData.isHeader) {
              excelCell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFF4F1EA" },
              };
            }

            if (cellData.numFmt) {
              excelCell.numFmt = cellData.numFmt;
            }

            if (cellData.borders) {
              const mapEdge = (css?: string) => {
                if (!css) return undefined;
                const style = css.includes("double")
                  ? "double"
                  : css.includes("3px")
                  ? "thick"
                  : css.includes("2px")
                  ? "medium"
                  : css.includes("dashed")
                  ? "dashed"
                  : css.includes("dotted")
                  ? "dotted"
                  : "thin";
                const hex = css.match(/#([0-9A-Fa-f]{6})/)?.[1];
                return {
                  style: style as "thin" | "medium" | "thick" | "double" | "dashed" | "dotted",
                  ...(hex ? { color: { argb: `FF${hex.toUpperCase()}` } } : {}),
                };
              };
              excelCell.border = {
                ...(cellData.borders.top ? { top: mapEdge(cellData.borders.top) } : {}),
                ...(cellData.borders.bottom ? { bottom: mapEdge(cellData.borders.bottom) } : {}),
                ...(cellData.borders.left ? { left: mapEdge(cellData.borders.left) } : {}),
                ...(cellData.borders.right ? { right: mapEdge(cellData.borders.right) } : {}),
              };
            }

            if ((cellData.colSpan && cellData.colSpan > 1) || (cellData.rowSpan && cellData.rowSpan > 1)) {
              const startColIdx = excelColToIndex(col);
              const endColLetter = indexToExcelCol(startColIdx + (cellData.colSpan || 1) - 1);
              const endRow = r + (cellData.rowSpan || 1) - 1;
              try {
                ws.mergeCells(`${coord}:${endColLetter}${endRow}`);
              } catch (_e) {}
            }

            if (cellData.isAiModified) {
              excelCell.note = cellData.aiCitation
                ? `EquiGen AI Verified: ${cellData.aiCitation.filingRef} (p. ${cellData.aiCitation.page})\n${cellData.aiCitation.quote}`
                : "EquiGen AI Swarm Driver Update";
            }
          });

          const rowH = sheet.rowHeights?.[r];
          if (rowH && rowH !== DEFAULT_ROW_HEIGHT) {
            ws.getRow(r).height = Math.round(rowH / 1.33);
          }
        }

        // Persist user-resized column widths
        sheet.columns.forEach((col, idx) => {
          const px = getEffectiveColWidth(sheet, col);
          ws.getColumn(idx + 1).width = Math.max(8, Math.round((px - 16) / 7.5));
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

  // Status bar calculations: compute native Excel summary for active cell or selected range
  const rangeStats = useMemo(
    () => computeRangeStats(currentSheet, anchorCoord, selectedCoord),
    [currentSheet, anchorCoord, selectedCoord]
  );

  const totalTableWidth = useMemo(() => {
    const colsTotal = currentSheet.columns.reduce(
      (sum, col) => sum + getEffectiveColWidth(currentSheet, col),
      0
    );
    return 48 + colsTotal;
  }, [currentSheet]);

  const scrollSheetTabs = (direction: "left" | "right") => {
    if (!sheetTabsScrollRef.current) return;
    sheetTabsScrollRef.current.scrollBy({
      left: direction === "left" ? -180 : 180,
      behavior: "smooth",
    });
  };

  return (
    <div
      className={`${
        isFullscreen && !onToggleFocusMode
          ? "fixed inset-y-0 right-0 left-0 z-50 h-screen"
          : "flex-1 h-full relative"
      } flex flex-col min-h-0 min-w-0 w-full bg-[#FAF8F5] select-none text-[#1A1917] outline-none overflow-hidden`}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      ref={gridContainerRef}
    >
      {/* ─── 1. Compact Native Single-Row Excel Ribbon ───────────────────────── */}
      <div className="shrink-0 bg-[#F4F1EA] border-b border-[#D5D0C5] shadow-2xs">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          accept=".xlsx,.xls"
          className="hidden"
        />

        {!isToolbarCollapsed && (
          <div className="flex flex-col">
            {/* Row 1: File I/O, Version Selector | Search, Reset, Collapse, Copilot (Focus Mode), Focus Toggle */}
            <div className="px-2.5 h-9 flex items-center justify-between gap-2 border-b border-[#EAE5DC] overflow-x-auto no-scrollbar whitespace-nowrap">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-2 h-7 text-[11px] font-semibold rounded bg-white hover:bg-emerald-50 text-[#1A1917] border border-[#D5D0C5] hover:border-emerald-500 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  title="Import Excel (.xlsx)"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="hidden sm:inline font-sans">Import Excel</span>
                </button>

                <button
                  onClick={handleExportExcel}
                  className="flex items-center gap-1.5 px-2 h-7 text-[11px] font-semibold rounded bg-white hover:bg-indigo-50 text-[#1A1917] border border-[#D5D0C5] hover:border-indigo-500 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  title="Export .xlsx workbook"
                >
                  <Download className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="hidden sm:inline font-sans">Export .xlsx</span>
                </button>

                <div className="h-4 w-px bg-[#D5D0C5] mx-0.5 shrink-0" />

                <div className="flex items-center gap-1 px-2 h-7 bg-white border border-[#D5D0C5] rounded text-[11px] font-mono whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-[#7A7569] font-normal hidden xl:inline">VER:</span>
                  <select
                    value={versionKey}
                    onChange={(e) => {
                      if (onSelectVersion) onSelectVersion(e.target.value);
                    }}
                    className="bg-transparent font-bold text-[11px] text-indigo-950 cursor-pointer focus:outline-none max-w-[125px] sm:max-w-[155px] truncate"
                    title="Switch active model version or uploaded spreadsheet"
                  >
                    {uploadedExcelMeta?.fileName && (
                      <option value="custom">Uploaded: {uploadedExcelMeta.fileName}</option>
                    )}
                    {availableVersions.map((v) => (
                      <option key={`grid-ver-${v.versionTag}`} value={v.versionTag.toLowerCase()}>
                        {v.versionTag.toUpperCase()} {v.status === "accepted" ? "(Accepted)" : v.status === "rejected" ? "(Rejected)" : v.versionTag === "v1" ? "(Baseline)" : "(Active)"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Right Group: Search, Reset, Ribbon Collapse, Copilot (Focus Mode only) & Focus Toggle */}
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="relative">
                  <Search className="w-3 h-3 text-[#7A7569] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Find metric or formula..."
                    className="pl-7 pr-2.5 h-7 text-[11px] bg-white border border-[#D5D0C5] rounded w-48 md:w-56 2xl:w-64 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <button
                  onClick={handleResetModel}
                  className="flex items-center gap-1 px-2 h-7 text-[11px] font-semibold rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Reset to authoritative baseline"
                >
                  <RotateCcw className="w-3 h-3 text-amber-700 shrink-0" />
                  <span className="hidden sm:inline">Reset</span>
                </button>

                <button
                  onClick={() => setIsToolbarCollapsed(true)}
                  className="p-1 h-7 w-7 flex items-center justify-center rounded hover:bg-white text-[#6A655E] hover:text-[#1A1917] transition-colors cursor-pointer shrink-0"
                  title="Collapse toolbar for more grid rows"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>

                {isFullscreen && (
                  <button
                    type="button"
                    onClick={triggerToggleCopilot}
                    className={`flex items-center gap-1 px-2 h-7 text-[11px] font-bold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isCopilotOpen
                        ? "bg-[#1A1917] text-white border-[#1A1917]"
                        : "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300"
                    }`}
                    title="Toggle AI Research Copilot (⌘J)"
                  >
                    <Sparkles className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                    <span>Copilot</span>
                    <kbd
                      className={`hidden sm:inline text-[9px] font-mono px-1 rounded border ${
                        isCopilotOpen
                          ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                          : "bg-white text-amber-900 border-amber-300"
                      }`}
                    >
                      ⌘J
                    </kbd>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => toggleFocusMode()}
                  className={`flex items-center gap-1 px-2 h-7 text-[11px] font-bold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isFullscreen
                      ? "bg-[#1A1917] text-white border-[#1A1917] hover:bg-[#2C2A26]"
                      : "bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300"
                  }`}
                  title={isFullscreen ? "Exit Full-Screen Excel Focus Mode (Esc)" : "Expand Excel to Full-Screen Focus Mode (Ctrl+Shift+F)"}
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="w-3 h-3 shrink-0" />
                      <span>Exit Focus</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3 h-3 shrink-0" />
                      <span className="hidden md:inline">Focus</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Row 2: Formatting, Alignment, Financial Formulas, Freeze & Insert */}
            <div className="px-2.5 h-8 flex items-center gap-1 whitespace-nowrap">
              {/* History & Clipboard */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={handleUndo}
                  disabled={!historyMeta.canUndo}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-white text-[#5A554E] disabled:opacity-35 transition-colors cursor-pointer"
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleRedo}
                  disabled={!historyMeta.canRedo}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-white text-[#5A554E] disabled:opacity-35 transition-colors cursor-pointer"
                  title="Redo (Ctrl+Y)"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleCopyRange}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-white text-[#5A554E] transition-colors cursor-pointer"
                  title="Copy Selection (Ctrl+C)"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handlePasteTsv(internalClipboardRef.current)}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-white text-[#5A554E] transition-colors cursor-pointer"
                  title="Paste (Ctrl+V)"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="h-4 w-px bg-[#D5D0C5] mx-0.5 shrink-0" />

              {/* Text Styling & Fill Color */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => applyCellFormat("bold")}
                  className={`w-7 h-7 flex items-center justify-center rounded text-xs font-bold border transition-colors cursor-pointer ${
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
                  className={`w-7 h-7 flex items-center justify-center rounded text-xs border transition-colors cursor-pointer ${
                    selectedCell?.isItalic
                      ? "bg-white text-indigo-950 border-indigo-500 shadow-2xs"
                      : "bg-transparent hover:bg-white text-[#5A554E] border-transparent"
                  }`}
                  title="Italic (Ctrl+I)"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>

                <div className="relative">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowFillMenu((s) => !s);
                    }}
                    className="w-7 h-7 flex items-center justify-center rounded hover:bg-white text-[#5A554E] transition-colors cursor-pointer"
                    title="Cell Fill, Font Color & Borders"
                  >
                    <PaintBucket className="w-3.5 h-3.5 text-amber-600" />
                  </button>
                  {showFillMenu && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute left-0 top-full mt-1 z-50 bg-white border border-[#D5D0C5] rounded-lg shadow-xl p-2 flex flex-col gap-2 w-60"
                    >
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A7569] mb-1">
                          Cell Fill Color
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {BG_SWATCHES.map((swatch) => (
                            <button
                              key={swatch.label}
                              onClick={() => {
                                applyCellFormat("bgColor", swatch.color);
                                setShowFillMenu(false);
                              }}
                              title={swatch.label}
                              style={{ backgroundColor: swatch.color || "#FFFFFF" }}
                              className="w-5 h-5 rounded border border-[#C8C2B6] hover:scale-110 transition-transform cursor-pointer"
                            />
                          ))}
                          <label
                            title="Pick custom fill color"
                            className="w-5 h-5 rounded border border-[#C8C2B6] cursor-pointer overflow-hidden relative bg-gradient-to-br from-amber-200 via-emerald-200 to-sky-300"
                          >
                            <input
                              type="color"
                              value={selectedCell?.bgColor || "#FEF3C7"}
                              onChange={(e) => applyCellFormat("bgColor", e.target.value)}
                              className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                            />
                          </label>
                        </div>
                      </div>

                      <div className="border-t border-[#F0ECE3] pt-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A7569] mb-1">
                          Font Text Color
                        </div>
                        <div className="flex items-center gap-1">
                          {TEXT_SWATCHES.map((swatch) => (
                            <button
                              key={swatch.label}
                              onClick={() => {
                                applyCellFormat("textColor", swatch.color);
                                setShowFillMenu(false);
                              }}
                              title={swatch.label}
                              className="w-5 h-5 rounded border border-[#C8C2B6] flex items-center justify-center text-[10px] font-bold hover:bg-[#F4F1EA] cursor-pointer"
                              style={{
                                backgroundColor: swatch.color === "#FFFFFF" ? "#1E293B" : "#FFFFFF",
                                color: swatch.color || "#1A1917",
                              }}
                            >
                              A
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="border-t border-[#F0ECE3] pt-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A7569] mb-1">
                          Cell Borders
                        </div>
                        <div className="grid grid-cols-4 gap-1 text-[10px]">
                          {(
                            [
                              { id: "all", label: "All" },
                              { id: "bottom", label: "Bottom" },
                              { id: "total", label: "Total =" },
                              { id: "none", label: "Clear" },
                            ] as const
                          ).map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => {
                                applyCellBorderPreset(b.id);
                                setShowFillMenu(false);
                              }}
                              className="px-1.5 py-1 rounded border border-[#D5D0C5] hover:bg-[#F4F1EA] font-medium cursor-pointer"
                            >
                              {b.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="h-4 w-px bg-[#D5D0C5] mx-0.5 shrink-0" />

              {/* Alignment */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => applyCellFormat("alignLeft")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-white text-[#5A554E] transition-colors cursor-pointer"
                  title="Align Left"
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => applyCellFormat("alignCenter")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-white text-[#5A554E] transition-colors cursor-pointer"
                  title="Align Center"
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => applyCellFormat("alignRight")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-white text-[#5A554E] transition-colors cursor-pointer"
                  title="Align Right"
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="h-4 w-px bg-[#D5D0C5] mx-0.5 shrink-0" />

              {/* Financial Formats & Functions */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => {
                    const val = selectedCell?.value;
                    if (typeof val === "number") {
                      updateCell(selectedCol, selectedRow, `₹ ${val.toLocaleString("en-IN")}`);
                    }
                  }}
                  className="w-7 h-7 flex items-center justify-center text-xs font-mono font-bold hover:bg-white text-[#5A554E] rounded transition-colors cursor-pointer"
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
                  className="w-7 h-7 flex items-center justify-center text-xs font-mono font-bold hover:bg-white text-[#5A554E] rounded transition-colors cursor-pointer"
                  title="Format as Percentage (%)"
                >
                  <Percent className="w-3.5 h-3.5 text-indigo-700" />
                </button>

                <button
                  onClick={handleAutoSum}
                  className="flex items-center gap-1 px-1.5 h-7 text-[11px] font-semibold rounded hover:bg-white text-[#5A554E] border border-transparent hover:border-[#D5D0C5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="AutoSum (Σ)"
                >
                  <Sigma className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="hidden sm:inline font-mono">AutoSum</span>
                </button>
              </div>

              <div className="h-4 w-px bg-[#D5D0C5] mx-0.5 shrink-0" />

              {/* Panes & Row/Col Insert */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => {
                    setFreezeFirstRow((prev) => !prev);
                    setFreezeFirstCol((prev) => !prev);
                  }}
                  className={`flex items-center gap-1 px-1.5 h-7 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    freezeFirstRow || freezeFirstCol
                      ? "bg-sky-50 text-sky-900 border-sky-300"
                      : "hover:bg-white text-[#5A554E] border-transparent"
                  }`}
                  title="Toggle Freeze Top Row & Column A"
                >
                  <Snowflake className="w-3 h-3 text-sky-600 shrink-0" />
                  <span className="hidden sm:inline">Freeze</span>
                </button>

                <button
                  onClick={handleInsertRow}
                  className="px-1.5 h-7 flex items-center text-[11px] font-medium rounded hover:bg-white text-[#5A554E] border border-transparent hover:border-[#D5D0C5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Insert new row"
                >
                  + Row
                </button>
                <button
                  onClick={handleInsertCol}
                  className="px-1.5 h-7 flex items-center text-[11px] font-medium rounded hover:bg-white text-[#5A554E] border border-transparent hover:border-[#D5D0C5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Insert new column"
                >
                  + Col
                </button>
              </div>

              <div className="h-4 w-px bg-[#D5D0C5] mx-0.5 shrink-0" />

              {/* Visuals: Conditional Data Bars & Charts */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleDataBars}
                  className="flex items-center gap-1 px-1.5 h-7 text-[11px] font-medium rounded hover:bg-white text-[#5A554E] border border-transparent hover:border-[#D5D0C5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Toggle Excel conditional Data Bars on selected numeric cells"
                >
                  <BarChart2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="hidden sm:inline">Data Bars</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowChartsPanel((prev) => !prev)}
                  className={`flex items-center gap-1 px-2 h-7 text-[11px] font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    showChartsPanel
                      ? "bg-[#107C41] text-white border-[#107C41]"
                      : "bg-white hover:bg-emerald-50 text-[#1A1917] border-[#D5D0C5] hover:border-emerald-500"
                  }`}
                  title="Open Charts & Visuals panel (embedded .xlsx charts or create from selection)"
                >
                  <BarChart3
                    className={`w-3.5 h-3.5 shrink-0 ${
                      showChartsPanel ? "text-white" : "text-indigo-600"
                    }`}
                  />
                  <span className="hidden sm:inline">Charts</span>
                  {((currentSheet.charts?.length || 0) + (currentSheet.images?.length || 0)) > 0 && (
                    <span
                      className={`text-[9px] font-bold px-1 rounded-full ${
                        showChartsPanel
                          ? "bg-white/20 text-white"
                          : "bg-indigo-100 text-indigo-800"
                      }`}
                    >
                      {(currentSheet.charts?.length || 0) + (currentSheet.images?.length || 0)}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ─── 2. Compact Excel Formula Bar (fx) ─────────────────────────────── */}
      <div className="shrink-0 bg-[#FAF8F5] border-b border-[#D5D0C5] px-2.5 py-0.5 flex items-center gap-1.5 text-xs select-none">
        {isToolbarCollapsed && (
          <button
            onClick={() => setIsToolbarCollapsed(false)}
            className="p-1 rounded hover:bg-[#ECE8DF] text-[#5A554E] hover:text-[#1A1917] cursor-pointer shrink-0"
            title="Show Excel Formatting Ribbon"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}
        {/* Name Box (Active Cell or Selected Range) */}
        <div className="min-w-16 px-2 py-0.5 bg-white border border-[#D5D0C5] rounded text-center font-mono font-bold text-emerald-900 text-[11px] shadow-2xs">
          {selectionBounds.isMulti ? `${anchorCoord}:${selectedCoord}` : selectedCoord}
        </div>

        {/* fx symbol */}
        <div className="font-serif italic font-bold text-[#7A7569] px-0.5 text-xs select-none">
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
                e.preventDefault();
                commitEdit();
                selectCoord(selectedCol, Math.min(selectedRow + 1, currentSheet.rowCount));
                gridContainerRef.current?.focus();
              } else if (e.key === "Escape") {
                e.preventDefault();
                const cell = currentSheet.data?.[selectedCoord];
                setFormulaInput(cell?.formula || (cell?.value != null ? String(cell.value) : ""));
                gridContainerRef.current?.focus();
              }
            }}
            placeholder={`Enter value or formula for ${selectedCoord} (e.g. 40986, =B5*1.15, =SUM(B2:B10))`}
            className="w-full px-2 py-0.5 bg-white border border-[#D5D0C5] rounded text-xs font-mono text-[#1A1917] focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500 focus:outline-none shadow-2xs"
          />
        </div>

        {/* Copilot (Focus Mode only) + Focus shortcut buttons when ribbon collapsed */}
        {isToolbarCollapsed && (
          <div className="flex items-center gap-1 shrink-0">
            {isFullscreen && (
              <button
                type="button"
                onClick={triggerToggleCopilot}
                className={`flex items-center gap-1 px-2 h-6 text-[11px] font-bold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isCopilotOpen
                    ? "bg-[#1A1917] text-white border-[#1A1917]"
                    : "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300"
                }`}
                title="Toggle AI Research Copilot (⌘J)"
              >
                <Sparkles className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                <span>Copilot</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => toggleFocusMode()}
              className={`flex items-center gap-1 px-2 h-6 text-[11px] font-bold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isFullscreen
                  ? "bg-[#1A1917] text-white border-[#1A1917]"
                  : "bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300"
              }`}
              title={isFullscreen ? "Exit Full-Screen Focus Mode (Esc)" : "Full-Screen Focus Mode"}
            >
              {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              <span>{isFullscreen ? "Exit Focus" : "Focus"}</span>
            </button>
          </div>
        )}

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
        <table
          className="border-collapse table-fixed select-text"
          style={{ width: `${totalTableWidth}px` }}
        >
          <colgroup>
            <col style={{ width: "48px" }} />
            {currentSheet.columns.map((colLetter) => (
              <col
                key={`col-${colLetter}`}
                style={{ width: `${getEffectiveColWidth(currentSheet, colLetter)}px` }}
              />
            ))}
          </colgroup>

          {/* Top Column Letter Headers */}
          <thead className="sticky top-0 z-20 bg-[#F4F1EA] shadow-xs">
            <tr className="h-6 text-[11px] font-mono font-semibold text-[#6A655E]">
              {/* Top-Left Select All Corner */}
              <th
                onClick={() => {
                  setSelectionAnchor({ col: "A", row: 1 });
                  setSelectedCol(
                    currentSheet.columns[currentSheet.columns.length - 1] || "A"
                  );
                  setSelectedRow(currentSheet.rowCount);
                }}
                title="Select entire worksheet"
                className="w-12 bg-[#ECE8DF] hover:bg-[#E0DBD0] border-b border-r border-[#D5D0C5] text-center sticky left-0 z-30 select-none cursor-pointer"
              >
                <span className="text-[10px] text-[#8C877D]">◢</span>
              </th>

              {/* Column Headers (A, B, C, D...) with drag resize & double-click autofit */}
              {currentSheet.columns.map((colLetter) => {
                const colIdx = excelColToIndex(colLetter);
                const isColActive =
                  colIdx >= selectionBounds.c1 && colIdx <= selectionBounds.c2;
                const customHeader = currentSheet.columnHeaders[colLetter];
                const widthPx = getEffectiveColWidth(currentSheet, colLetter);

                return (
                  <th
                    key={colLetter}
                    onClick={() => {
                      setSelectionAnchor({ col: colLetter, row: 1 });
                      setSelectedCol(colLetter);
                      setSelectedRow(currentSheet.rowCount);
                    }}
                    style={{ width: `${widthPx}px` }}
                    className={`relative border-b border-r border-[#D5D0C5] px-2 py-1 text-center cursor-pointer transition-colors ${
                      isColActive
                        ? "bg-[#E8F5E9] text-[#107C41] font-bold border-b-2 border-b-[#107C41]"
                        : "bg-[#F4F1EA] hover:bg-[#EAE6DE]"
                    }`}
                  >
                    <div className="flex flex-col items-center pr-1 overflow-hidden">
                      <span className="text-xs">{colLetter}</span>
                      {customHeader && (
                        <span className="text-[10px] font-sans font-normal text-[#5A554E] truncate max-w-full">
                          {customHeader}
                        </span>
                      )}
                    </div>

                    {/* Right-edge Column Resize Handle */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        resizingColRef.current = {
                          col: colLetter,
                          startX: e.clientX,
                          startWidth: widthPx,
                        };
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleAutoFitColumn(colLetter);
                      }}
                      title="Drag to resize column · Double-click to auto-fit"
                      className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize hover:bg-[#107C41]/60 z-30"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>

          {/* Grid Rows */}
          <tbody>
            {Array.from({ length: currentSheet.rowCount }, (_, rIdx) => {
              const rowNum = rIdx + 1;
              const isRowActive =
                rowNum >= selectionBounds.r1 && rowNum <= selectionBounds.r2;
              const rowHeightPx = getEffectiveRowHeight(currentSheet, rowNum);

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

              const isStickyFirstRow = freezeFirstRow && rowNum === 1;

              return (
                <tr
                  key={rowNum}
                  style={{ height: `${rowHeightPx}px` }}
                  className={`hover:bg-[#F9F8F5] transition-colors ${
                    isStickyFirstRow ? "sticky top-6 z-15 shadow-2xs" : ""
                  }`}
                >
                  {/* Sticky Row Number (1, 2, 3...) with bottom-edge resize handle */}
                  <td
                    onClick={() => {
                      setSelectionAnchor({ col: "A", row: rowNum });
                      setSelectedCol(
                        currentSheet.columns[currentSheet.columns.length - 1] || "A"
                      );
                      setSelectedRow(rowNum);
                    }}
                    className={`relative w-12 border-b border-r border-[#D5D0C5] text-center font-mono text-[11px] select-none sticky left-0 z-10 cursor-pointer ${
                      isRowActive
                        ? "bg-[#E8F5E9] text-[#107C41] font-bold border-r-2 border-r-[#107C41]"
                        : "bg-[#F4F1EA] text-[#6A655E] hover:bg-[#EAE6DE]"
                    }`}
                  >
                    <span>{rowNum}</span>

                    {/* Bottom-edge Row Height Resize Handle */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        resizingRowRef.current = {
                          row: rowNum,
                          startY: e.clientY,
                          startHeight: rowHeightPx,
                        };
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleAutoFitRow(rowNum);
                      }}
                      title="Drag to resize row height · Double-click to reset"
                      className="absolute bottom-0 left-0 w-full h-1.5 cursor-row-resize hover:bg-[#107C41]/60 z-20"
                    />
                  </td>

                  {/* Row Cells */}
                  {currentSheet.columns.map((colLetter, colArrIdx) => {
                    const coord = `${colLetter}${rowNum}`;
                    const cell = currentSheet.data[coord];

                    // Skip slave cells covered by a merged master cell
                    if (cell?.mergedInto) {
                      return null;
                    }

                    const isSelected = selectedCol === colLetter && selectedRow === rowNum;
                    const inSelectionRange =
                      colArrIdx >= selectionBounds.c1 &&
                      colArrIdx <= selectionBounds.c2 &&
                      rowNum >= selectionBounds.r1 &&
                      rowNum <= selectionBounds.r2;
                    const isAi = cell?.isAiModified;

                    const alignClass =
                      cell?.align === "right"
                        ? "text-right"
                        : cell?.align === "center"
                        ? "text-center"
                        : "text-left";

                    const fontClass = `${cell?.isBold ? "font-bold" : "font-normal"} ${
                      cell?.isItalic ? "italic" : ""
                    }`;
                    const isHeaderCell = cell?.isHeader;
                    const isStickyColA = freezeFirstCol && colLetter === "A";

                    const effectiveTextColor =
                      cell?.textColor ||
                      (cell?.bgColor && isDarkHexColor(cell.bgColor) ? "#FFFFFF" : undefined);

                    const cellBgStyle: React.CSSProperties = {
                      ...(cell?.bgColor && !isSelected && !inSelectionRange
                        ? { backgroundColor: cell.bgColor }
                        : {}),
                      ...(effectiveTextColor ? { color: effectiveTextColor } : {}),
                      ...(cell?.fontSize ? { fontSize: `${Math.max(10, Math.min(20, cell.fontSize))}px` } : {}),
                      ...(cell?.borders?.top ? { borderTop: cell.borders.top } : {}),
                      ...(cell?.borders?.bottom
                        ? { borderBottom: cell.borders.bottom }
                        : cell?.isTotal
                        ? { borderTop: "1px solid #94A3B8", borderBottom: "3px double #475569" }
                        : {}),
                      ...(cell?.borders?.left ? { borderLeft: cell.borders.left } : {}),
                      ...(cell?.borders?.right ? { borderRight: cell.borders.right } : {}),
                      height: `${rowHeightPx}px`,
                    };

                    const displayValue = formatExcelDisplayValue(
                      cell?.value,
                      cell?.numFmt,
                      cell?.format
                    );

                    return (
                      <td
                        key={coord}
                        id={`excel-cell-${coord}`}
                        colSpan={cell?.colSpan && cell.colSpan > 1 ? cell.colSpan : undefined}
                        rowSpan={cell?.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          if (isEditing && (selectedCol !== colLetter || selectedRow !== rowNum)) {
                            commitEdit();
                          }
                          if (e.shiftKey) {
                            setSelectedCol(colLetter);
                            setSelectedRow(rowNum);
                          } else {
                            setSelectionAnchor({ col: colLetter, row: rowNum });
                            setSelectedCol(colLetter);
                            setSelectedRow(rowNum);
                            setIsDraggingSelection(true);
                          }
                        }}
                        onMouseEnter={() => {
                          if (isDraggingSelection) {
                            setSelectedCol(colLetter);
                            setSelectedRow(rowNum);
                          }
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!inSelectionRange) {
                            selectCoord(colLetter, rowNum);
                          }
                          setCellContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            col: colLetter,
                            row: rowNum,
                          });
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          selectCoord(colLetter, rowNum);
                          setEditValue(
                            cell?.formula || (cell?.value != null ? String(cell.value) : "")
                          );
                          setFormulaInput(
                            cell?.formula || (cell?.value != null ? String(cell.value) : "")
                          );
                          setIsEditing(true);
                        }}
                        style={cellBgStyle}
                        className={`border-b border-r border-[#E0DCD3] px-2 py-0.5 text-xs relative cursor-cell tabular-nums transition-colors ${alignClass} ${fontClass} ${
                          isStickyColA ? "sticky left-12 z-10 shadow-2xs" : ""
                        } ${
                          isHeaderCell
                            ? `${!cell?.bgColor ? "bg-[#F7F5F0]" : ""} ${!effectiveTextColor ? "text-[#1A1917]" : ""} font-bold`
                            : !effectiveTextColor
                            ? "text-[#1A1917]"
                            : ""
                        } ${
                          isSelected
                            ? "outline-2 outline-[#107C41] -outline-offset-2 z-10 bg-emerald-50/40 shadow-xs"
                            : inSelectionRange
                            ? "bg-emerald-50/70"
                            : !cell?.bgColor
                            ? "hover:bg-[#FAF8F4]"
                            : ""
                        }`}
                      >
                        {/* Conditional Formatting Data Bar */}
                        {typeof cell?.dataBarPct === "number" && cell.dataBarPct > 0 && (
                          <div
                            className="absolute inset-y-0.5 left-0.5 rounded-2xs pointer-events-none z-0"
                            style={{
                              width: `calc(${Math.min(100, Math.max(0, cell.dataBarPct))}% - 4px)`,
                              backgroundColor: cell.dataBarColor || "rgba(16, 124, 65, 0.16)",
                            }}
                          />
                        )}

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
                                selectCoord(
                                  selectedCol,
                                  Math.min(selectedRow + 1, currentSheet.rowCount)
                                );
                              } else if (e.key === "Tab") {
                                e.preventDefault();
                                commitEdit();
                                const currIdx = excelColToIndex(selectedCol);
                                const nextCol = e.shiftKey
                                  ? indexToExcelCol(Math.max(0, currIdx - 1))
                                  : indexToExcelCol(
                                      Math.min(currentSheet.colCount - 1, currIdx + 1)
                                    );
                                selectCoord(nextCol, selectedRow);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setIsEditing(false);
                                setEditValue(
                                  cell?.formula || (cell?.value != null ? String(cell.value) : "")
                                );
                              }
                            }}
                            className="w-full h-full bg-white text-xs font-mono text-[#1A1917] border border-emerald-600 rounded-2xs px-1 py-0.5 outline-none shadow-inner relative z-10"
                          />
                        ) : (
                          <div className="flex items-center justify-between gap-1 overflow-hidden w-full relative z-1">
                            <span
                              className={`${
                                cell?.wrapText ? "whitespace-normal break-words leading-tight" : "truncate"
                              } block font-inherit select-text ${
                                alignClass === "text-right" ? "w-full text-right" : ""
                              }`}
                            >
                              {displayValue}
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

      {/* Right-Click Native Spreadsheet Context Menu */}
      {cellContextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            left: `${Math.min(cellContextMenu.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 210)}px`,
            top: `${Math.min(cellContextMenu.y, (typeof window !== "undefined" ? window.innerHeight : 800) - 260)}px`,
          }}
          className="z-50 w-48 bg-white border border-[#D5D0C5] rounded-xl shadow-2xl py-1 text-xs text-[#1A1917] select-none"
        >
          <button
            onClick={() => {
              handleCopyRange();
              setCellContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F4F1EA] flex items-center justify-between cursor-pointer"
          >
            <span>Copy</span>
            <span className="text-[10px] text-[#8C877D] font-mono">Ctrl+C</span>
          </button>
          <button
            onClick={() => {
              handlePasteTsv(internalClipboardRef.current);
              setCellContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F4F1EA] flex items-center justify-between cursor-pointer"
          >
            <span>Paste</span>
            <span className="text-[10px] text-[#8C877D] font-mono">Ctrl+V</span>
          </button>
          <button
            onClick={() => {
              clearSelectedRange();
              setCellContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F4F1EA] flex items-center justify-between text-rose-700 cursor-pointer"
          >
            <span>Clear Contents</span>
            <Trash2 className="w-3 h-3" />
          </button>
          <div className="my-1 border-t border-[#E6E2D8]" />
          <button
            onClick={() => {
              applyCellFormat("bold");
              setCellContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F4F1EA] flex items-center justify-between cursor-pointer"
          >
            <span>Toggle Bold</span>
            <span className="text-[10px] text-[#8C877D] font-mono">Ctrl+B</span>
          </button>
          <button
            onClick={() => {
              applyCellFormat("bgColor", "#FEF3C7");
              setCellContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F4F1EA] flex items-center justify-between cursor-pointer"
          >
            <span>Mark Input (Yellow)</span>
            <span className="w-3 h-3 rounded bg-amber-100 border border-amber-300" />
          </button>
          <button
            onClick={() => {
              handleAutoFitColumn(cellContextMenu.col);
              setCellContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F4F1EA] cursor-pointer"
          >
            Auto-fit Column {cellContextMenu.col}
          </button>
          <div className="my-1 border-t border-[#E6E2D8]" />
          <button
            onClick={() => {
              handleInsertRow();
              setCellContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F4F1EA] cursor-pointer"
          >
            + Insert Row
          </button>
          <button
            onClick={() => {
              handleInsertCol();
              setCellContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F4F1EA] cursor-pointer"
          >
            + Insert Column
          </button>
        </div>
      )}

      {/* ─── Dockable Charts & Visuals Panel ──────────────────────────────── */}
      {showChartsPanel && (
        <ExcelChartsPanel
          sheetName={activeSheetName}
          workbook={workbook}
          charts={currentSheet.charts || []}
          images={currentSheet.images}
          selectionLabel={
            selectionBounds.isMulti
              ? `${indexToExcelCol(selectionBounds.c1)}${selectionBounds.r1}:${indexToExcelCol(selectionBounds.c2)}${selectionBounds.r2}`
              : selectedCoord
          }
          notice={chartNotice}
          onCreateChartFromSelection={handleCreateChartFromSelection}
          onChangeChartType={handleChangeChartType}
          onDeleteChart={handleDeleteChart}
          onClose={() => setShowChartsPanel(false)}
        />
      )}

      {/* ─── 4. Excel Bottom Multi-Sheet Tab Strip ─────────────────────────── */}
      <div className="shrink-0 bg-[#ECE8DF] border-t border-[#D5D0C5] px-2 py-0.5 flex items-center justify-between gap-2 select-none shadow-xs">
        {/* Sheet navigation arrows (< >) + scrollable tabs */}
        <div className="flex items-center gap-1 min-w-0 flex-1">
          <div className="flex items-center shrink-0 border-r border-[#D5D0C5] pr-1 mr-1">
            <button
              type="button"
              onClick={() => scrollSheetTabs("left")}
              className="p-1 rounded hover:bg-white text-[#6A655E] hover:text-[#1A1917] cursor-pointer"
              title="Scroll sheet tabs left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scrollSheetTabs("right")}
              className="p-1 rounded hover:bg-white text-[#6A655E] hover:text-[#1A1917] cursor-pointer"
              title="Scroll sheet tabs right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            ref={sheetTabsScrollRef}
            className="flex items-center gap-1 overflow-x-auto py-0.5 min-w-0"
          >
            {sheetNames.map((sheetName) => {
              const isActive = activeSheetName === sheetName;
              const sheet = workbook[sheetName];
              const modCount = sheet?.modifiedCount || 0;
              const isRenamingThis = renamingSheet === sheetName;

              return (
                <div
                  key={sheetName}
                  className={`group flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-t-md transition-all whitespace-nowrap shrink-0 border-b-2 ${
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
                        setChartNotice(null);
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
              className="p-1 rounded hover:bg-white text-[#6A655E] hover:text-[#1A1917] transition-all cursor-pointer shrink-0"
              title="Insert new worksheet"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right: Excel Live Range Stats (COUNT, AVG, SUM) & Zoom Slider */}
        <div className="flex items-center gap-2 text-xs text-[#6A655E] font-mono shrink-0 pr-1">
          {selectionBounds.isMulti && rangeStats.numericCount > 0 ? (
            <div className="flex items-center gap-2.5 bg-white px-2.5 py-0.5 rounded border border-[#D5D0C5] text-[11px]">
              <span>
                <span className="text-[#8C877D]">AVG:</span>{" "}
                <strong className="text-[#1A1917]">{rangeStats.avg.toLocaleString("en-IN")}</strong>
              </span>
              <span>
                <span className="text-[#8C877D]">COUNT:</span>{" "}
                <strong className="text-[#1A1917]">{rangeStats.numericCount}</strong>
              </span>
              <span>
                <span className="text-[#8C877D]">SUM:</span>{" "}
                <strong className="text-emerald-800">{rangeStats.sum.toLocaleString("en-IN")}</strong>
              </span>
            </div>
          ) : rangeStats.numericCount === 1 ? (
            <div className="flex items-center gap-1.5 bg-white px-2 py-0.5 rounded border border-[#D5D0C5] text-[11px]">
              <span className="text-[#8C877D]">VAL:</span>
              <span className="font-bold text-[#1A1917]">
                {selectedCell?.format === "currency" ? "₹ " : ""}
                {rangeStats.sum.toLocaleString("en-IN")}
                {selectedCell?.format === "percent" ? "%" : ""}
              </span>
            </div>
          ) : null}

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
