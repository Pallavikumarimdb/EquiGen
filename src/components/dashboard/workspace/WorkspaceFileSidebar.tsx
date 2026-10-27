"use client";

import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FileCheck,
  StickyNote,
  Edit3,
  Plus,
  GitCompare,
  Hash,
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
  /** sheets / child files inside this node */
  children?: FileTreeNode[];
  modified?: boolean;   // cell-level changes detected
  added?: boolean;      // new sheet / new file
  deleted?: boolean;    // sheet removed in newer version
  /** ISO date string */
  updatedAt?: string;
}

export interface WorkspaceSidebarProps {
  ticker: string;
  companyName: string;
  tree: FileTreeNode[];
  activeNodeId: string | null;
  onSelectNode: (node: FileTreeNode) => void;
  onAddNote?: () => void;
  onUploadFile?: () => void;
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
  if (node.added)
    return (
      <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-emerald-900/60 text-emerald-300 border border-emerald-700/50 ml-auto shrink-0">
        +NEW
      </span>
    );
  if (node.deleted)
    return (
      <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-rose-900/60 text-rose-300 border border-rose-700/50 ml-auto shrink-0">
        DEL
      </span>
    );
  if (node.modified)
    return (
      <Edit3 className="w-2.5 h-2.5 text-amber-400 ml-auto shrink-0" />
    );
  return null;
}

// ─── Single tree row ─────────────────────────────────────────────────────────

function TreeRow({
  node,
  depth,
  activeNodeId,
  onSelectNode,
}: {
  node: FileTreeNode;
  depth: number;
  activeNodeId: string | null;
  onSelectNode: (n: FileTreeNode) => void;
}) {
  const hasChildren = (node.children?.length ?? 0) > 0;
  const [expanded, setExpanded] = useState(
    // auto-expand top-level folders and modified workbooks
    node.kind === "folder" || (node.kind === "workbook" && !!node.modified)
  );

  const isActive = activeNodeId === node.id;

  const handleClick = () => {
    if (hasChildren) setExpanded((e) => !e);
    onSelectNode(node);
  };

  return (
    <>
      <button
        id={`sidebar-node-${node.id}`}
        onClick={handleClick}
        className={`group w-full flex items-center gap-1.5 py-[5px] pr-2 rounded-lg text-left transition-all duration-100 cursor-pointer select-none ${
          isActive
            ? "bg-white/10 text-white"
            : "text-[#A09890] hover:text-white hover:bg-white/5"
        }`}
        style={{ paddingLeft: `${10 + depth * 14}px` }}
        title={node.name}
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

        {/* Label */}
        <span
          className={`flex-1 min-w-0 truncate text-[11px] font-medium leading-none ${
            node.deleted ? "line-through opacity-50" : ""
          } ${node.modified || node.added ? "text-white" : ""}`}
        >
          {node.name}
        </span>

        {/* Version pill */}
        {node.version && (
          <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-[#2A2724] text-[#6B6560] border border-[#3A3532] shrink-0">
            {node.version}
          </span>
        )}

        <StatusBadge node={node} />
      </button>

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
            />
          ))}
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
  onSelectNode,
  onAddNote,
  onUploadFile,
}: WorkspaceSidebarProps) {
  return (
    <aside
      className="w-[260px] shrink-0 flex flex-col h-full bg-[#1C1A18] border-r border-[#2E2B27] overflow-hidden"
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
          className="mt-2.5 w-full flex items-center gap-2 px-2.5 py-1.5 bg-[#24211E] border border-[#3A3532] rounded-lg text-[10px] font-semibold text-[#8C877D] hover:text-white hover:border-[#5C5652] transition-all cursor-pointer"
        >
          <GitCompare className="w-3 h-3 text-violet-400" />
          Compare versions
        </button>
      </div>

      {/* ── File Tree ────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5 scrollbar-thin scrollbar-thumb-[#3A3532] scrollbar-track-transparent">
        {tree.map((node) => (
          <TreeRow
            key={node.id}
            node={node}
            depth={0}
            activeNodeId={activeNodeId}
            onSelectNode={onSelectNode}
          />
        ))}
      </div>

      {/* ── Footer Actions ───────────────────────────────────────────────── */}
      <div className="shrink-0 p-2 border-t border-[#2E2B27] flex gap-1.5">
        <button
          id={`sidebar-upload-${ticker.toLowerCase()}`}
          onClick={onUploadFile}
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[10px] font-semibold text-[#7A7569] hover:text-white bg-[#24211E] hover:bg-[#2E2B27] border border-[#3A3532] rounded-lg transition-all cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          Upload
        </button>
        <button
          id={`sidebar-note-${ticker.toLowerCase()}`}
          onClick={onAddNote}
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[10px] font-semibold text-[#7A7569] hover:text-white bg-[#24211E] hover:bg-[#2E2B27] border border-[#3A3532] rounded-lg transition-all cursor-pointer"
        >
          <StickyNote className="w-3 h-3" />
          Add Note
        </button>
      </div>
    </aside>
  );
}
