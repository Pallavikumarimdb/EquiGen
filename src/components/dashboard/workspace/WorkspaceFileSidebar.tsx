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
  FolderInput,
  FileCheck,
  StickyNote,
  Edit3,
  Plus,
  GitCompare,
  Hash,
  Check,
  X,
  RotateCcw,
  History,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import {
  ROOT_FOLDER_TARGET,
  wouldCreateFolderCycle,
  type DeletedWorkspaceSnapshot,
} from "@/lib/workspace/workspaceManager";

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
  deletedSnapshots?: DeletedWorkspaceSnapshot[];
  onRestoreNode?: (snapshotId: string) => void;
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

// ─── Tree lookup helpers ────────────────────────────────────────────────────

function findParentFolderId(
  nodes: FileTreeNode[],
  targetId: string,
  parentId: string | null = null
): string | null {
  for (const n of nodes) {
    if (n.id === targetId) return parentId;
    if (n.children) {
      const found = findParentFolderId(
        n.children,
        targetId,
        n.kind === "folder" ? n.id : parentId
      );
      if (found !== undefined && found !== null) return found;
      // Direct child of root or non-folder
      if (n.children.some((c) => c.id === targetId)) {
        return n.kind === "folder" ? n.id : parentId;
      }
    }
  }
  return null;
}

function collectDestinationFolders(
  nodes: FileTreeNode[],
  depth = 0
): Array<{ id: string; name: string; depth: number }> {
  const out: Array<{ id: string; name: string; depth: number }> = [];
  for (const n of nodes) {
    if (n.kind === "folder") {
      out.push({ id: n.id, name: n.name, depth });
      if (n.children) {
        out.push(...collectDestinationFolders(n.children, depth + 1));
      }
    }
  }
  return out;
}

// ─── Single tree row ─────────────────────────────────────────────────────────

function TreeRow({
  node,
  depth,
  parentFolderId,
  fullTree,
  activeNodeId,
  draggingNodeId,
  onStartDragNode,
  onEndDragNode,
  onSelectNode,
  onReplaceFile,
  onRenameNode,
  onDeleteNode,
  onMoveNode,
  onDropExternalFiles,
  treeControlSignal,
}: {
  node: FileTreeNode;
  depth: number;
  parentFolderId: string | null;
  fullTree: FileTreeNode[];
  activeNodeId: string | null;
  draggingNodeId: string | null;
  onStartDragNode: (nodeId: string) => void;
  onEndDragNode: () => void;
  onSelectNode: (n: FileTreeNode) => void;
  onReplaceFile?: (nodeId: string, file: File) => void;
  onRenameNode?: (nodeId: string, newName: string) => void;
  onDeleteNode?: (nodeId: string) => void;
  onMoveNode?: (sourceNodeId: string, targetFolderId: string) => void;
  onDropExternalFiles?: (targetFolderId: string, files: FileList | File[]) => void;
  treeControlSignal?: { action: "expand" | "collapse"; nonce: number } | null;
}) {
  const hasChildren = (node.children?.length ?? 0) > 0;
  const [expanded, setExpanded] = useState(
    // auto-expand top-level folders and modified workbooks
    node.kind === "folder" || (node.kind === "workbook" && !!node.modified)
  );

  useEffect(() => {
    if (!treeControlSignal) return;
    if (node.kind === "folder" || hasChildren) {
      setExpanded(treeControlSignal.action === "expand");
    }
  }, [treeControlSignal, node.kind, hasChildren]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(node.name);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; showMoveList?: boolean } | null>(null);
  const dragEnterCountRef = useRef(0);
  const hoverExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!draggingNodeId) {
      dragEnterCountRef.current = 0;
      setIsDragOver(false);
      if (hoverExpandTimerRef.current) {
        clearTimeout(hoverExpandTimerRef.current);
        hoverExpandTimerRef.current = null;
      }
    }
  }, [draggingNodeId]);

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
  // Both files AND folders can be dragged into other folders (or root); only sheets stay tied to their workbook
  const isDraggable = !isSheet && !isRenaming;
  const isBeingDragged = draggingNodeId === node.id;

  // Dropping onto a folder moves into that folder; dropping onto a sibling file moves into that file's parent folder
  const dropTargetFolderId = isFolder ? node.id : !isSheet ? parentFolderId : null;

  const canAcceptInternalDrag = (dragId: string | null): boolean => {
    if (!dragId || !dropTargetFolderId) return false;
    if (dragId === dropTargetFolderId) return false;
    const draggedParentId = findParentFolderId(fullTree, dragId);
    if (draggedParentId === dropTargetFolderId) return false;
    return !wouldCreateFolderCycle(fullTree, dragId, dropTargetFolderId);
  };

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
    if (hasChildren || isFolder) setExpanded((e) => !e);
    onSelectNode(node);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onReplaceFile) {
      onReplaceFile(node.id, file);
    }
    if (e.target) e.target.value = "";
  };

  const clearHoverTimers = () => {
    if (hoverExpandTimerRef.current) {
      clearTimeout(hoverExpandTimerRef.current);
      hoverExpandTimerRef.current = null;
    }
  };

  const validMoveDestinations = contextMenu?.showMoveList
    ? collectDestinationFolders(fullTree).filter(
        (dest) =>
          dest.id !== node.id &&
          dest.id !== parentFolderId &&
          !wouldCreateFolderCycle(fullTree, node.id, dest.id)
      )
    : [];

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
          setContextMenu({ x: e.clientX, y: e.clientY, showMoveList: false });
        }}
        draggable={isDraggable}
        onDragStart={(e) => {
          if (!isDraggable) return;
          e.stopPropagation();
          e.dataTransfer.setData("text/plain", node.id);
          e.dataTransfer.setData("application/x-equigen-node", node.id);
          e.dataTransfer.effectAllowed = "move";
          onStartDragNode(node.id);
        }}
        onDragEnd={() => {
          dragEnterCountRef.current = 0;
          setIsDragOver(false);
          clearHoverTimers();
          onEndDragNode();
        }}
        onDragEnter={(e) => {
          if (!dropTargetFolderId) return;
          const isExternalFileDrag = Array.from(e.dataTransfer.types || []).includes("Files");
          if (!isExternalFileDrag && !canAcceptInternalDrag(draggingNodeId)) return;
          e.preventDefault();
          e.stopPropagation();
          dragEnterCountRef.current += 1;
          setIsDragOver(true);
          if (isFolder && !expanded && !hoverExpandTimerRef.current) {
            hoverExpandTimerRef.current = setTimeout(() => {
              setExpanded(true);
              hoverExpandTimerRef.current = null;
            }, 450);
          }
        }}
        onDragOver={(e) => {
          if (!dropTargetFolderId) return;
          const isExternalFileDrag = Array.from(e.dataTransfer.types || []).includes("Files");
          if (!isExternalFileDrag && draggingNodeId && !canAcceptInternalDrag(draggingNodeId)) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          if (!isDragOver) setIsDragOver(true);
        }}
        onDragLeave={(e) => {
          if (!dropTargetFolderId) return;
          e.preventDefault();
          e.stopPropagation();
          dragEnterCountRef.current = Math.max(0, dragEnterCountRef.current - 1);
          if (dragEnterCountRef.current === 0) {
            setIsDragOver(false);
            clearHoverTimers();
          }
        }}
        onDrop={(e) => {
          dragEnterCountRef.current = 0;
          setIsDragOver(false);
          clearHoverTimers();
          if (!dropTargetFolderId) return;
          e.preventDefault();
          e.stopPropagation();

          if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropExternalFiles) {
            onDropExternalFiles(dropTargetFolderId, e.dataTransfer.files);
            if (isFolder) setExpanded(true);
            onEndDragNode();
            return;
          }

          const draggedId =
            e.dataTransfer.getData("application/x-equigen-node") ||
            e.dataTransfer.getData("text/plain") ||
            draggingNodeId;
          if (draggedId && canAcceptInternalDrag(draggedId) && onMoveNode) {
            onMoveNode(draggedId, dropTargetFolderId);
            if (isFolder) setExpanded(true);
          }
          onEndDragNode();
        }}
        className={`group w-full h-7 flex items-center gap-1.5 pr-2 rounded-lg text-left transition-colors duration-100 select-none ${
          isBeingDragged ? "opacity-45" : ""
        } ${
          isDragOver
            ? "bg-amber-500/20 ring-1 ring-amber-400 text-white"
            : isActive
            ? "bg-white/10 text-white"
            : "text-[#A09890] hover:text-white hover:bg-white/[0.06]"
        } ${isDraggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
        style={{ paddingLeft: `${10 + depth * 14}px` }}
        title={isDraggable ? `${node.name} · Drag to move · Right-click for options` : `${node.name} · Right-click for options`}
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
              parentFolderId={isFolder ? node.id : parentFolderId}
              fullTree={fullTree}
              activeNodeId={activeNodeId}
              draggingNodeId={draggingNodeId}
              onStartDragNode={onStartDragNode}
              onEndDragNode={onEndDragNode}
              onSelectNode={onSelectNode}
              onReplaceFile={onReplaceFile}
              onRenameNode={onRenameNode}
              onDeleteNode={onDeleteNode}
              onMoveNode={onMoveNode}
              onDropExternalFiles={onDropExternalFiles}
              treeControlSignal={treeControlSignal}
            />
          ))}
        </div>
      )}

      {/* Desktop Right-Click Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            left: `${typeof window !== "undefined" ? Math.max(8, Math.min(contextMenu.x, window.innerWidth - 208)) : contextMenu.x}px`,
            top: `${typeof window !== "undefined" ? Math.max(8, Math.min(contextMenu.y, window.innerHeight - (contextMenu.showMoveList ? 340 : 220))) : contextMenu.y}px`,
          }}
          className="z-[9999] w-48 max-h-[calc(100vh-16px)] overflow-y-auto bg-[#25221E] border border-[#3A3532] rounded-xl shadow-2xl py-1 text-xs text-[#E5DFD7] select-none"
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
          {onMoveNode && !isSheet && (
            <>
              <button
                type="button"
                onClick={() =>
                  setContextMenu((prev) =>
                    prev ? { ...prev, showMoveList: !prev.showMoveList } : null
                  )
                }
                className="w-full px-3 py-1.5 text-left hover:bg-white/10 cursor-pointer flex items-center justify-between"
              >
                <span className="flex items-center gap-1.5">
                  <FolderInput className="w-3.5 h-3.5 text-amber-400" />
                  Move to...
                </span>
                <ChevronRight
                  className={`w-3 h-3 text-[#8C877D] transition-transform ${
                    contextMenu.showMoveList ? "rotate-90" : ""
                  }`}
                />
              </button>
              {contextMenu.showMoveList && (
                <div className="mx-1.5 my-1 max-h-36 overflow-y-auto rounded-lg bg-[#1A1816] border border-[#3A3532] py-1">
                  {parentFolderId && (
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        onMoveNode(node.id, ROOT_FOLDER_TARGET);
                      }}
                      className="w-full px-2.5 py-1 text-left text-[11px] hover:bg-amber-500/20 text-amber-300 cursor-pointer"
                    >
                      Top Level (Root)
                    </button>
                  )}
                  {validMoveDestinations.map((dest) => (
                    <button
                      key={`move-dest-${dest.id}`}
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        onMoveNode(node.id, dest.id);
                      }}
                      style={{ paddingLeft: `${10 + dest.depth * 10}px` }}
                      className="w-full pr-2.5 py-1 text-left text-[11px] hover:bg-white/10 truncate cursor-pointer"
                    >
                      {dest.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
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
  deletedSnapshots = [],
  onRestoreNode,
}: WorkspaceSidebarProps) {
  const [treeControlSignal, setTreeControlSignal] = useState<{ action: "expand" | "collapse"; nonce: number } | null>(null);
  const [isTrashOpen, setIsTrashOpen] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [folderName, setFolderName] = useState("");
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [isCreatingDoc, setIsCreatingDoc] = useState(false);
  const [docNameDraft, setDocNameDraft] = useState("");
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [isRootDragOver, setIsRootDragOver] = useState(false);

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

        {/* VS Code-style Explorer bar: Expand All / Collapse All */}
        <div className="mt-2.5 pt-2 border-t border-[#282522] flex items-center justify-between">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8C877D]">
            Explorer
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTreeControlSignal((s) => ({ action: "expand", nonce: (s?.nonce ?? 0) + 1 }))}
              className="p-1 rounded text-[#8C877D] hover:text-white hover:bg-[#2A2724] transition-colors cursor-pointer"
              title="Expand All Folders"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTreeControlSignal((s) => ({ action: "collapse", nonce: (s?.nonce ?? 0) + 1 }))}
              className="p-1 rounded text-[#8C877D] hover:text-white hover:bg-[#2A2724] transition-colors cursor-pointer"
              title="Collapse All Folders"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ── File Tree ────────────────────────────────────────────────────── */}
      <div
        onDragOver={(e) => {
          if (draggingNodeId && findParentFolderId(tree, draggingNodeId)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (!isRootDragOver) setIsRootDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) {
            setIsRootDragOver(false);
          }
        }}
        onDrop={(e) => {
          const draggedId =
            e.dataTransfer.getData("application/x-equigen-node") ||
            e.dataTransfer.getData("text/plain") ||
            draggingNodeId;
          setIsRootDragOver(false);
          setDraggingNodeId(null);
          if (draggedId && findParentFolderId(tree, draggedId) && onMoveNode) {
            e.preventDefault();
            onMoveNode(draggedId, ROOT_FOLDER_TARGET);
          }
        }}
        className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5 scrollbar-thin scrollbar-thumb-[#3A3532] scrollbar-track-transparent"
      >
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
            parentFolderId={null}
            fullTree={tree}
            activeNodeId={activeNodeId}
            draggingNodeId={draggingNodeId}
            onStartDragNode={(id) => setDraggingNodeId(id)}
            onEndDragNode={() => {
              setDraggingNodeId(null);
              setIsRootDragOver(false);
            }}
            onSelectNode={onSelectNode}
            onReplaceFile={onReplaceFile}
            onRenameNode={onRenameNode}
            onDeleteNode={onDeleteNode}
            onMoveNode={onMoveNode}
            onDropExternalFiles={onDropExternalFiles}
            treeControlSignal={treeControlSignal}
          />
        ))}

        {/* Root Drop Zone: shown when dragging any file/folder inside a nested folder */}
        {draggingNodeId && findParentFolderId(tree, draggingNodeId) && onMoveNode && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setIsRootDragOver(true);
            }}
            onDragLeave={() => setIsRootDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const draggedId =
                e.dataTransfer.getData("application/x-equigen-node") ||
                e.dataTransfer.getData("text/plain") ||
                draggingNodeId;
              setIsRootDragOver(false);
              setDraggingNodeId(null);
              if (draggedId) {
                onMoveNode(draggedId, ROOT_FOLDER_TARGET);
              }
            }}
            className={`mt-2 mx-1 px-2 py-2 rounded-lg border border-dashed text-center text-[10px] font-semibold transition-colors ${
              isRootDragOver
                ? "border-amber-400 bg-amber-500/20 text-amber-200"
                : "border-[#3A3532] bg-[#24211E]/70 text-[#8C877D]"
            }`}
          >
            Drop here to move to top level (Root)
          </div>
        )}
      </div>

      {/* Git History / Recoverable Deleted Files & Folders */}
      {deletedSnapshots.length > 0 && (
        <div className="shrink-0 border-t border-[#2E2B27] bg-[#181614]">
          <button
            type="button"
            onClick={() => setIsTrashOpen((v) => !v)}
            className="w-full px-3 py-1.5 flex items-center justify-between text-[10px] font-bold text-[#9C978B] hover:text-white cursor-pointer"
            title="View & restore deleted files or folders from immutable history"
          >
            <span className="flex items-center gap-1.5">
              <History className="w-3 h-3 text-amber-400" />
              <span>Deleted History ({deletedSnapshots.length})</span>
            </span>
            {isTrashOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </button>
          {isTrashOpen && (
            <div className="max-h-32 overflow-y-auto px-2 pb-2 space-y-1">
              {deletedSnapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#221F1C] border border-[#322E2A] text-[10px]"
                >
                  <div className="min-w-0">
                    <div className="text-[#E8E4DA] font-semibold truncate">{snap.name}</div>
                    <div className="text-[9px] text-[#7A7569] font-mono">
                      {snap.recordHash.slice(0, 8)} · {new Date(snap.deletedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>
                  {onRestoreNode && (
                    <button
                      type="button"
                      onClick={() => onRestoreNode(snap.id)}
                      className="px-1.5 py-0.5 rounded bg-emerald-900/60 hover:bg-emerald-800 text-emerald-300 font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      title="Restore file/folder to workspace"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Hint */}
      <div className="px-2 py-1 text-[9px] text-[#6B6560] text-center font-sans border-t border-[#25221E]">
        Right-click or drag files & folders to move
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
