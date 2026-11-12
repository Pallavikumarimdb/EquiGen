"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  FileCheck,
  StickyNote,
  Edit3,
  Plus,
  GitCompare,
  Hash,
  Check,
  X,
} from "lucide-react";

// ─── Data model ──────────────────────────────────────────────────────────────

export type NodeKind =
  | "folder"
  | "workbook"
  | "sheet"
  | "filing"
  | "doc"
  | "note";

export interface FileTreeNode {
  id: string;
  name: string;
  kind: NodeKind;
  /** v1 = baseline, v2 = updated, etc. */
  version?: string;
  versionStatus?: "baseline" | "committed" | "active" | "pending_review" | "accepted" | "rejected";
  /** sheets / child files inside this node */
  children?: FileTreeNode[];
  modified?: boolean;   // cell-level changes detected
  added?: boolean;      // new sheet / new file
  deleted?: boolean;    // sheet removed in newer version
  /** ISO date string */
  updatedAt?: string;
  /** True if this is an institutional starter template file */
  isTemplate?: boolean;
  /** True if this node was created/uploaded by the user */
  isCustom?: boolean;
}

export interface WorkspaceSidebarProps {
  ticker: string;
  companyName: string;
  tree: FileTreeNode[];
  activeNodeId: string | null;
  widthPx?: number;
  onSelectNode: (node: FileTreeNode) => void;
  onCompareVersions?: () => void;
  onAddNote?: () => void;
  onUploadFile?: () => void;
  onCreateDoc?: (docName: string) => void;
  onCreateFolder?: (folderName: string) => void;
  onReplaceFile?: (nodeId: string, file: File) => void;
  onRenameNode?: (nodeId: string, newName: string) => void;
  onDeleteNode?: (nodeId: string) => void;
  onMoveNode?: (sourceNodeId: string, targetFolderId: string) => void;
  onDropExternalFiles?: (targetFolderId: string, files: FileList | File[]) => void;
}

// ─── Icons per node kind ─────────────────────────────────────────────────────

function NodeIcon({
  node,
  expanded,
}: {
  node: FileTreeNode;
  expanded: boolean;
}) {
  const cls = "w-3.5 h-3.5 shrink-0";
  switch (node.kind) {
    case "folder":
      return expanded ? (
        <FolderOpen className={`${cls} text-amber-500`} />
      ) : (
        <Folder className={`${cls} text-amber-500`} />
      );
    case "workbook":
      return (
        <FileSpreadsheet
          className={`${cls} ${
            node.version === "v1" ? "text-indigo-400" : "text-emerald-400"
          }`}
        />
      );
    case "sheet":
      return <Hash className={`${cls} text-[#7A7569]`} />;
    case "filing":
      return <FileCheck className={`${cls} text-rose-400`} />;
    case "doc":
      return <FileText className={`${cls} text-blue-400`} />;
    case "note":
      return <StickyNote className={`${cls} text-amber-400`} />;
  }
}

// ─── Badges ──────────────────────────────────────────────────────────────────

function StatusBadge({ node }: { node: FileTreeNode }) {
  if (node.isTemplate)
    return (
      <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-amber-950/70 text-amber-300 border border-amber-700/50 shrink-0">
        Template
      </span>
    );
  if (node.added)
    return (
      <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-emerald-900/60 text-emerald-300 border border-emerald-700/50 shrink-0">
        +NEW
      </span>
    );
  if (node.deleted)
    return (
      <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-rose-900/60 text-rose-300 border border-rose-700/50 shrink-0">
        DEL
      </span>
    );
  if (node.modified)
    return (
      <Edit3 className="w-2.5 h-2.5 text-amber-400 shrink-0" />
    );
  return null;
}

// ─── Single tree row ─────────────────────────────────────────────────────────

function TreeRow({
  node,
  depth,
  activeNodeId,
  onSelectNode,
  onReplaceFile,
  onRenameNode,
  onDeleteNode,
  onMoveNode,
  onDropExternalFiles,
}: {
  node: FileTreeNode;
  depth: number;
  activeNodeId: string | null;
  onSelectNode: (n: FileTreeNode) => void;
  onReplaceFile?: (nodeId: string, file: File) => void;
  onRenameNode?: (nodeId: string, newName: string) => void;
  onDeleteNode?: (nodeId: string) => void;
  onMoveNode?: (sourceNodeId: string, targetFolderId: string) => void;
  onDropExternalFiles?: (targetFolderId: string, files: FileList | File[]) => void;
}) {
  const hasChildren = (node.children?.length ?? 0) > 0;
  const [expanded, setExpanded] = useState(
    // auto-expand top-level folders and modified workbooks
    node.kind === "folder" || (node.kind === "workbook" && !!node.modified)
  );
  const [isDragOver, setIsDragOver] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(node.name);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const dismiss = () => setContextMenu(null);
    window.addEventListener("click", dismiss);
    return () => window.removeEventListener("click", dismiss);
  }, [contextMenu]);

  const isActive = activeNodeId === node.id;
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const isFolder = node.kind === "folder";
  const isSheet = node.kind === "sheet";
  const canReplace = node.kind === "workbook" || node.kind === "filing" || node.kind === "doc";
  const isDraggable = !isFolder && !isSheet && !isRenaming;

  const commitRename = () => {
    const trimmed = renameDraft.trim();
    if (trimmed && trimmed !== node.name && onRenameNode) {
      onRenameNode(node.id, trimmed);
    }
    setIsRenaming(false);
  };

  const acceptTypes =
    node.kind === "workbook"
      ? ".xlsx,.xls"
      : node.kind === "filing"
      ? ".pdf"
      : ".docx,.doc,.md,.txt,.csv";

  const handleClick = () => {
    if (hasChildren) setExpanded((e) => !e);
    onSelectNode(node);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onReplaceFile) {
      onReplaceFile(node.id, file);
    }
    if (e.target) e.target.value = "";
  };

  return (
    <>
      {/* Hidden file input for one-click file replacement */}
      {canReplace && (
        <input
          ref={replaceInputRef}
          type="file"
          accept={acceptTypes}
          onChange={handleFileChange}
          className="hidden"
        />
      )}

      <div
        id={`sidebar-node-${node.id}`}
        onClick={handleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setContextMenu({ x: e.clientX, y: e.clientY });
        }}
        draggable={isDraggable}
        onDragStart={(e) => {
          if (isDraggable) {
            e.dataTransfer.setData("text/plain", node.id);
            e.dataTransfer.effectAllowed = "move";
          }
        }}
        onDragOver={(e) => {
          if (isFolder) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "move";
            setIsDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (isFolder) {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(false);
          }
        }}
        onDrop={(e) => {
          if (isFolder) {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropExternalFiles) {
              onDropExternalFiles(node.id, e.dataTransfer.files);
              return;
            }
            const draggedId = e.dataTransfer.getData("text/plain");
            if (draggedId && draggedId !== node.id && onMoveNode) {
              onMoveNode(draggedId, node.id);
            }
          }
        }}
        className={`group w-full h-7 flex items-center gap-1.5 pr-2 rounded-lg text-left transition-colors duration-100 cursor-pointer select-none ${
          isDragOver
            ? "bg-amber-500/20 ring-1 ring-amber-400 text-white"
            : isActive
            ? "bg-white/10 text-white"
            : "text-[#A09890] hover:text-white hover:bg-white/[0.06]"
        } ${isDraggable ? "cursor-grab active:cursor-grabbing" : ""}`}
        style={{ paddingLeft: `${10 + depth * 14}px` }}
        title={isDraggable ? `${node.name} · Right-click for options · Drag to move` : `${node.name} · Right-click for options`}
      >
        {/* Expand chevron or spacer */}
        {hasChildren ? (
          <span className="shrink-0 text-[#5C5652]">
            {expanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </span>
        ) : (
          <span className="w-3 shrink-0" />
        )}

        <NodeIcon node={node} expanded={expanded} />

        {/* Label or Inline Rename Input */}
        {isRenaming ? (
          <input
            ref={renameInputRef}
            type="text"
            value={renameDraft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") {
                setRenameDraft(node.name);
                setIsRenaming(false);
              }
            }}
            onBlur={commitRename}
            className="flex-1 min-w-0 bg-[#141210] text-white text-[11px] px-1.5 py-0.5 rounded border border-amber-400 focus:outline-none"
          />
        ) : (
          <span
            className={`flex-1 min-w-0 truncate text-[11px] font-medium leading-none ${
              node.deleted ? "line-through opacity-50" : ""
            } ${node.modified || node.added ? "text-white" : ""}`}
          >
            {node.name}
          </span>
        )}

        {/* Drag over indicator */}
        {isDragOver && (
          <span className="text-[8px] font-bold px-1.5 py-0.2 rounded bg-amber-400 text-black shrink-0">
            Drop here
          </span>
        )}

        {/* Status / Template Badges */}
        <StatusBadge node={node} />

        {/* Version pill */}
        {node.version && (
          <span
            className={`text-[8px] font-bold px-1 py-0.5 rounded border shrink-0 ${
              node.versionStatus === "accepted"
                ? "bg-emerald-950/80 text-emerald-300 border-emerald-700/60"
                : node.versionStatus === "rejected"
                ? "bg-rose-950/80 text-rose-300 border-rose-700/60"
                : node.versionStatus === "baseline"
                ? "bg-amber-950/40 text-amber-300 border-amber-700/50"
                : "bg-[#2A2724] text-[#8C877D] border-[#3A3532]"
            }`}
          >
            {node.version}
            {node.versionStatus === "accepted" ? " ✓" : node.versionStatus === "rejected" ? " ✗" : ""}
          </span>
        )}
      </div>

      {/* Children */}
      {expanded && hasChildren && (
        <div>
          {node.children!.map((child) => (
            <TreeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              activeNodeId={activeNodeId}
              onSelectNode={onSelectNode}
              onReplaceFile={onReplaceFile}
              onRenameNode={onRenameNode}
              onDeleteNode={onDeleteNode}
              onMoveNode={onMoveNode}
              onDropExternalFiles={onDropExternalFiles}
            />
          ))}
        </div>
      )}

      {/* Desktop Right-Click Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ position: "fixed", left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="z-50 w-44 bg-[#25221E] border border-[#3A3532] rounded-xl shadow-2xl py-1 text-xs text-[#E5DFD7] select-none"
        >
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              handleClick();
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-white/10 cursor-pointer"
          >
            Open {isFolder ? (expanded ? "(Collapse)" : "(Expand)") : ""}
          </button>
          {onRenameNode && !isSheet && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                setRenameDraft(node.name);
                setIsRenaming(true);
                setTimeout(() => renameInputRef.current?.select(), 20);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-white/10 cursor-pointer"
            >
              Rename
            </button>
          )}
          {canReplace && onReplaceFile && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                replaceInputRef.current?.click();
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-white/10 text-amber-300 cursor-pointer"
            >
              Replace with File...
            </button>
          )}
          {onDeleteNode && !isSheet && (
            <>
              <div className="my-1 border-t border-[#3A3532]" />
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  if (confirm(`Delete "${node.name}" from workspace?`)) {
                    onDeleteNode(node.id);
                  }
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-rose-950/60 text-rose-400 cursor-pointer"
              >
                Delete
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

// ─── Main sidebar ─────────────────────────────────────────────────────────────

export function WorkspaceFileSidebar({
  ticker,
  companyName,
  tree,
  activeNodeId,
  widthPx = 260,
  onSelectNode,
  onCompareVersions,
  onAddNote: _onAddNote,
  onUploadFile,
  onCreateDoc,
  onCreateFolder,
  onReplaceFile,
  onRenameNode,
  onDeleteNode,
  onMoveNode,
  onDropExternalFiles,
}: WorkspaceSidebarProps) {
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [folderName, setFolderName] = useState("");
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [isCreatingDoc, setIsCreatingDoc] = useState(false);
  const [docNameDraft, setDocNameDraft] = useState("");
  const docInputRef = useRef<HTMLInputElement | null>(null);

  const handleStartCreateFolder = () => {
    setIsCreatingDoc(false);
    setIsCreatingFolder(true);
    setTimeout(() => folderInputRef.current?.focus(), 50);
  };

  const handleConfirmCreateFolder = () => {
    const cleanName = folderName
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
      .slice(0, 50);

    if (cleanName && onCreateFolder) {
      onCreateFolder(cleanName);
    }
    setFolderName("");
    setIsCreatingFolder(false);
  };

  const handleCancelCreateFolder = () => {
    setFolderName("");
    setIsCreatingFolder(false);
  };

  const handleStartCreateDoc = () => {
    setIsCreatingFolder(false);
    setIsCreatingDoc(true);
    setTimeout(() => docInputRef.current?.focus(), 50);
  };

  const handleConfirmCreateDoc = () => {
    const cleanName = docNameDraft
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
      .slice(0, 64);

    if (cleanName && onCreateDoc) {
      const normalized = /\.(docx|md|txt)$/i.test(cleanName) ? cleanName : `${cleanName}.docx`;
      onCreateDoc(normalized);
    }
    setDocNameDraft("");
    setIsCreatingDoc(false);
  };

  const handleCancelCreateDoc = () => {
    setDocNameDraft("");
    setIsCreatingDoc(false);
  };

  return (
    <aside
      style={{ width: `${widthPx}px` }}
      className="shrink-0 flex flex-col h-full bg-[#1C1A18] border-r border-[#2E2B27] overflow-hidden"
      aria-label="File explorer"
    >
      {/* ── Company Header ───────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 py-3.5 border-b border-[#2E2B27]">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#2A2724] border border-[#3A3532] flex items-center justify-center shrink-0">
            <span className="text-[9px] font-black text-amber-400">
              {ticker.slice(0, 2)}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate leading-tight">
              {ticker}
            </div>
            <div className="text-[10px] text-[#6B6560] truncate leading-tight mt-0.5">
              {companyName}
            </div>
          </div>
        </div>

        {/* Diff shortcut */}
        <button
          id={`sidebar-diff-${ticker.toLowerCase()}`}
          onClick={onCompareVersions}
          className="mt-2.5 w-full flex items-center gap-2 px-2.5 py-1.5 bg-[#24211E] border border-[#3A3532] rounded-lg text-[10px] font-semibold text-[#8C877D] hover:text-white hover:border-[#5C5652] transition-all cursor-pointer"
          title="Compare Baseline (v1) vs Updated (v2) models with AI diffs"
        >
          <GitCompare className="w-3 h-3 text-violet-400" />
          Compare versions
        </button>
      </div>

      {/* ── File Tree ────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5 scrollbar-thin scrollbar-thumb-[#3A3532] scrollbar-track-transparent">
        {/* Inline Folder Creation Prompt */}
        {isCreatingFolder && (
          <div className="mb-2 p-2 bg-[#25221E] border border-[#3A3532] rounded-lg flex items-center gap-1.5 animate-fadeIn">
            <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <input
              ref={folderInputRef}
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleConfirmCreateFolder();
                if (e.key === "Escape") handleCancelCreateFolder();
              }}
              placeholder="Folder name..."
              className="flex-1 bg-transparent text-xs text-white placeholder-[#7A7569] focus:outline-none min-w-0"
            />
            <button
              onClick={handleConfirmCreateFolder}
              className="p-1 rounded text-emerald-400 hover:text-emerald-300 hover:bg-white/10"
              title="Create"
            >
              <Check className="w-3 h-3" />
            </button>
            <button
              onClick={handleCancelCreateFolder}
              className="p-1 rounded text-[#7A7569] hover:text-white hover:bg-white/10"
              title="Cancel"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Inline New Word/Doc Creation Prompt */}
        {isCreatingDoc && (
          <div className="mb-2 p-2 bg-[#25221E] border border-[#3A3532] rounded-lg flex items-center gap-1.5 animate-fadeIn">
            <FilePlus2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <input
              ref={docInputRef}
              type="text"
              value={docNameDraft}
              onChange={(e) => setDocNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleConfirmCreateDoc();
                if (e.key === "Escape") handleCancelCreateDoc();
              }}
              placeholder="Memo name (.docx/.md)..."
              className="flex-1 bg-transparent text-xs text-white placeholder-[#7A7569] focus:outline-none min-w-0"
            />
            <button
              onClick={handleConfirmCreateDoc}
              className="p-1 rounded text-emerald-400 hover:text-emerald-300 hover:bg-white/10 cursor-pointer"
              title="Create document"
            >
              <Check className="w-3 h-3" />
            </button>
            <button
              onClick={handleCancelCreateDoc}
              className="p-1 rounded text-[#7A7569] hover:text-white hover:bg-white/10 cursor-pointer"
              title="Cancel"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {tree.map((node) => (
          <TreeRow
            key={node.id}
            node={node}
            depth={0}
            activeNodeId={activeNodeId}
            onSelectNode={onSelectNode}
            onReplaceFile={onReplaceFile}
            onRenameNode={onRenameNode}
            onDeleteNode={onDeleteNode}
            onMoveNode={onMoveNode}
            onDropExternalFiles={onDropExternalFiles}
          />
        ))}
      </div>

      {/* Hint */}
      <div className="px-2 py-1 text-[9px] text-[#6B6560] text-center font-sans border-t border-[#25221E]">
        Right-click for options · Drag files to move
      </div>

      {/* ── Footer Actions (+ Upload, + Doc, + Folder) ────────────── */}
      <div className="shrink-0 p-2 border-t border-[#2E2B27] flex gap-1.5">
        <button
          id={`sidebar-upload-${ticker.toLowerCase()}`}
          onClick={onUploadFile}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 px-1.5 text-[10px] font-semibold text-[#8C877D] hover:text-white bg-[#24211E] hover:bg-[#2E2B27] border border-[#3A3532] rounded-lg transition-all cursor-pointer whitespace-nowrap"
          title="Upload Excel, PDF, or Word file"
        >
          <Plus className="w-3 h-3 shrink-0" />
          Upload
        </button>
        {onCreateDoc && (
          <button
            id={`sidebar-newdoc-${ticker.toLowerCase()}`}
            onClick={handleStartCreateDoc}
            className="flex-1 flex items-center justify-center gap-1 py-1.5 px-1.5 text-[10px] font-semibold text-[#8C877D] hover:text-white bg-[#24211E] hover:bg-[#2E2B27] border border-[#3A3532] rounded-lg transition-all cursor-pointer whitespace-nowrap"
            title="Create New Editable Word / Markdown Document"
          >
            <FilePlus2 className="w-3 h-3 text-blue-400 shrink-0" />
            Doc
          </button>
        )}
        <button
          id={`sidebar-folder-${ticker.toLowerCase()}`}
          onClick={handleStartCreateFolder}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 px-1.5 text-[10px] font-semibold text-[#8C877D] hover:text-white bg-[#24211E] hover:bg-[#2E2B27] border border-[#3A3532] rounded-lg transition-all cursor-pointer whitespace-nowrap"
          title="Create New Folder"
        >
          <FolderPlus className="w-3 h-3 text-amber-400 shrink-0" />
          Folder
        </button>
      </div>
    </aside>
  );
}
