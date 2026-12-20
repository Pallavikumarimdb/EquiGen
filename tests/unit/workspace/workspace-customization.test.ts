import { describe, it, expect, beforeEach } from "vitest";
import {
  getWorkspaceConfig,
  saveWorkspaceConfig,
  resetWorkspaceConfig,
  getWorkspaceTreeCustomization,
  saveWorkspaceTreeCustomization,
  resetWorkspaceTreeCustomization,
  getWorkspaceFileTree,
  moveWorkspaceNode,
  wouldCreateFolderCycle,
  ROOT_FOLDER_TARGET,
  getWorkspaceNotes,
  createWorkspaceNote,
  updateWorkspaceNote,
  deleteWorkspaceNote,
  resetWorkspaceStores,
} from "@/lib/workspace/workspaceManager";

describe("Workspace Customization & Real-World Equity Research Preferences", () => {
  beforeEach(() => {
    resetWorkspaceStores();
    if (typeof window !== "undefined") {
      localStorage.clear();
    }
  });

  it("saves and resets sector templates, reporting units, tabs, and custom research tags", () => {
    const initial = getWorkspaceConfig("RELIANCE");
    expect(initial.sectorTemplate).toBe("3_statement_dcf");
    expect(initial.currencyUnit).toBe("INR_Cr");
    expect(initial.defaultWorkbookMode).toBe("grid");

    const updated = saveWorkspaceConfig("RELIANCE", {
      sectorTemplate: "conglomerate_sotp",
      currencyUnit: "USD_Mn",
      defaultSubTab: "notes",
      defaultWorkbookMode: "diff",
      visibleTabs: { workbook: true, changelog: true, notes: false },
      defaultSidebarOpen: false,
      researchTags: ["#sotp", "#jio-ipo", "#retail"],
    });

    expect(updated.sectorTemplate).toBe("conglomerate_sotp");
    expect(updated.currencyUnit).toBe("USD_Mn");
    expect(updated.defaultSubTab).toBe("notes");
    expect(updated.defaultWorkbookMode).toBe("diff");
    expect(updated.visibleTabs.notes).toBe(false);
    expect(updated.defaultSidebarOpen).toBe(false);
    expect(updated.researchTags).toEqual(["#sotp", "#jio-ipo", "#retail"]);

    // Reflected in workspace file tree model template
    const tree = getWorkspaceFileTree("RELIANCE");
    const modelsFolder = tree.find((f) => f.id === "RELIANCE-models");
    expect(modelsFolder?.children?.[0]?.name).toBe("RELIANCE_SOTP_Valuation_Model.xlsx");
    expect(modelsFolder?.children?.[0]?.children?.map((s) => s.name)).toEqual([
      "SOTP Valuation",
      "Segment Breakdown",
      "Consolidated P&L",
      "Assumptions",
    ]);

    const reset = resetWorkspaceConfig("RELIANCE");
    expect(reset.sectorTemplate).toBe("3_statement_dcf");
    expect(reset.currencyUnit).toBe("INR_Cr");
  });

  it("persists custom folders, renamed nodes, moved files, deletions, and custom doc text in file tree", () => {
    saveWorkspaceTreeCustomization("INFY", {
      customFolders: [
        {
          id: "INFY-folder-channel",
          name: "Channel Checks & Field Notes",
          kind: "folder",
          isCustom: true,
          children: [],
        },
      ],
      customFiles: [
        {
          id: "INFY-file-check1",
          name: "US_BFSI_Deal_Survey.md",
          kind: "doc",
          isCustom: true,
          added: true,
        },
      ],
      movedNodeMap: {
        "INFY-file-check1": "INFY-folder-channel",
      },
      renamedNodes: {
        "INFY-filings": "BSE / SEC Statutory Filings",
      },
      deletedNodeIds: ["INFY-d2"],
      customDocContents: {
        "INFY-file-check1": "# BFSI Deal Survey\nStrong traction in Q3.",
      },
    });

    const tree = getWorkspaceFileTree("INFY");
    const filingsFolder = tree.find((f) => f.id === "INFY-filings");
    expect(filingsFolder?.name).toBe("BSE / SEC Statutory Filings");

    const docsFolder = tree.find((f) => f.id === "INFY-docs");
    expect(docsFolder?.children?.some((c) => c.id === "INFY-d2")).toBe(false);

    const channelFolder = tree.find((f) => f.id === "INFY-folder-channel");
    expect(channelFolder?.children?.map((c) => c.name)).toContain("US_BFSI_Deal_Survey.md");

    const customState = getWorkspaceTreeCustomization("INFY");
    expect(customState.customDocContents["INFY-file-check1"]).toContain("BFSI Deal Survey");

    resetWorkspaceTreeCustomization("INFY");
    const restoredTree = getWorkspaceFileTree("INFY");
    expect(restoredTree.find((f) => f.id === "INFY-folder-channel")).toBeUndefined();
  });

  it("supports full CRUD (create, edit, delete) for workspace notes", () => {
    const note = createWorkspaceNote("TCS", "Dealer Check", "BFSI cloud pipeline resilient #channel-check");
    expect(note.tags).toContain("#channel-check");

    const edited = updateWorkspaceNote("TCS", note.id, {
      title: "Q3 BFSI Dealer Check",
      content: "Updated guidance @Assumptions!B4 #guidance #channel-check",
    });
    expect(edited?.title).toBe("Q3 BFSI Dealer Check");
    expect(edited?.tags).toContain("#guidance");

    const allNotes = getWorkspaceNotes("TCS");
    expect(allNotes.some((n) => n.title === "Q3 BFSI Dealer Check")).toBe(true);

    const deleted = deleteWorkspaceNote("TCS", note.id);
    expect(deleted).toBe(true);
    expect(getWorkspaceNotes("TCS").some((n) => n.id === note.id)).toBe(false);
  });

  it("supports dragging and moving files & folders across folders and back to root with cycle protection", () => {
    // Add a real filing node first (workspace Filings folder starts empty with no synthetic files)
    const customState = getWorkspaceTreeCustomization("RELIANCE");
    saveWorkspaceTreeCustomization("RELIANCE", {
      ...customState,
      customFiles: [
        ...customState.customFiles,
        {
          id: "RELIANCE-f1",
          name: "RELIANCE_Filing.pdf",
          kind: "filing",
          isCustom: true,
          added: true,
        },
      ],
      movedNodeMap: {
        ...customState.movedNodeMap,
        "RELIANCE-f1": "RELIANCE-filings",
      },
    });

    // Move a filing PDF from Filings into Research Docs
    moveWorkspaceNode("RELIANCE", "RELIANCE-f1", "RELIANCE-docs");
    let tree = getWorkspaceFileTree("RELIANCE");
    const filingsAfterFileMove = tree.find((f) => f.id === "RELIANCE-filings");
    const docsAfterFileMove = tree.find((f) => f.id === "RELIANCE-docs");
    expect(filingsAfterFileMove?.children?.some((c) => c.id === "RELIANCE-f1")).toBe(false);
    expect(docsAfterFileMove?.children?.some((c) => c.id === "RELIANCE-f1")).toBe(true);

    // Create a note so the Notes folder has a child node before moving it
    createWorkspaceNote("RELIANCE", "Q3 Thesis Update", "Margin expansion note", ["#thesis"]);

    // Move an entire folder (Notes) into Research Docs (keeping its child notes)
    moveWorkspaceNode("RELIANCE", "RELIANCE-notes", "RELIANCE-docs");
    tree = getWorkspaceFileTree("RELIANCE");
    expect(tree.some((f) => f.id === "RELIANCE-notes")).toBe(false);
    const docsWithNestedNotes = tree.find((f) => f.id === "RELIANCE-docs");
    const nestedNotes = docsWithNestedNotes?.children?.find((c) => c.id === "RELIANCE-notes");
    expect(nestedNotes?.kind).toBe("folder");
    expect((nestedNotes?.children?.length ?? 0) > 0).toBe(true);

    // Guard against dropping an ancestor folder (Research Docs) into its nested descendant (Notes)
    expect(wouldCreateFolderCycle(tree, "RELIANCE-docs", "RELIANCE-notes")).toBe(true);
    expect(wouldCreateFolderCycle(tree, "RELIANCE-docs", "RELIANCE-docs")).toBe(true);
    moveWorkspaceNode("RELIANCE", "RELIANCE-docs", "RELIANCE-notes");
    tree = getWorkspaceFileTree("RELIANCE");
    expect(tree.some((f) => f.id === "RELIANCE-docs")).toBe(true);

    // Move nested folder (Notes) and file back out to top-level Root
    moveWorkspaceNode("RELIANCE", "RELIANCE-notes", ROOT_FOLDER_TARGET);
    moveWorkspaceNode("RELIANCE", "RELIANCE-f1", ROOT_FOLDER_TARGET);
    tree = getWorkspaceFileTree("RELIANCE");
    expect(tree.some((f) => f.id === "RELIANCE-notes")).toBe(true);
    expect(tree.some((f) => f.id === "RELIANCE-f1")).toBe(true);
  });
});

