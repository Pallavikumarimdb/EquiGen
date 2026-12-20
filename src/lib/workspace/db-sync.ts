import { Prisma } from "@prisma/client";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import {
  GENESIS_CHAIN_HASH,
  ChangelogCellDiff,
  ChangelogChainItem,
  ChangelogEventType,
  ChangelogNote,
  ChangelogTriggerType,
  computeChangelogRecordHash,
  verifyChangelogChain,
} from "@/lib/workspace/changelogChain";
import {
  ExcelWorkbookModel,
} from "@/components/dashboard/workspace/financialModelData";
import {
  getWorkspaceWorkbook,
  ModelChangeDetail,
} from "@/lib/workspace/workspaceManager";

function asJsonValue(v: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
}

function sha256(data: string): string {
  return createHash("sha256").update(data).digest("hex");
}

function formatDisplayDate(d: Date): string {
  return (
    d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }) +
    ` · ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} IST`
  );
}

export async function ensureDbWorkspace(orgId: string, ticker: string) {
  const cleanTicker = ticker.trim().toUpperCase();
  let workspace = await prisma.companyWorkspace.findUnique({
    where: { orgId_ticker: { orgId, ticker: cleanTicker } },
    include: {
      versions: { orderBy: { versionNumber: "asc" } },
    },
  });

  if (!workspace) {
    const coverage = await prisma.coverageCompany.findFirst({
      where: { orgId, ticker: cleanTicker },
    });
    const companyName = coverage?.companyName || `${cleanTicker} Limited`;
    const sector = coverage?.sector || "General";

    workspace = await prisma.companyWorkspace.create({
      data: {
        orgId,
        ticker: cleanTicker,
        companyName,
        sector,
        currentVersion: "v1",
        versions: {
          create: {
            versionTag: "v1",
            versionNumber: 1,
            title: "Baseline 3-Statement & DCF Model",
            author: "EquiGen Quantitative Engine",
            status: "baseline",
            recordHash: sha256(`BASELINE_${cleanTicker}_v1`),
            previousHash: GENESIS_CHAIN_HASH,
          },
        },
      },
      include: {
        versions: { orderBy: { versionNumber: "asc" } },
      },
    });
  }

  return workspace;
}

export async function getDbWorkspaceVersions(orgId: string, ticker: string) {
  const workspace = await ensureDbWorkspace(orgId, ticker);
  return {
    workspace,
    versions: workspace.versions.map((v) => ({
      id: v.id,
      versionTag: v.versionTag,
      versionNumber: v.versionNumber,
      title: v.title,
      author: v.author,
      status: v.status,
      targetPrice: v.targetPrice ?? undefined,
      priorTargetPrice: v.priorTargetPrice ?? undefined,
      wacc: v.wacc ?? undefined,
      summary: v.summary ?? undefined,
      changes: Array.isArray(v.changes) ? (v.changes as unknown as ModelChangeDetail[]) : [],
      createdAt: v.createdAt.toISOString(),
    })),
  };
}

export async function getDbWorkspaceWorkbook(
  orgId: string,
  ticker: string,
  versionTag?: string
): Promise<ExcelWorkbookModel | null> {
  const workspace = await ensureDbWorkspace(orgId, ticker);
  const targetTag = versionTag || workspace.currentVersion || "v1";
  const version =
    workspace.versions.find((v) => v.versionTag.toLowerCase() === targetTag.toLowerCase()) ||
    workspace.versions[workspace.versions.length - 1];

  if (version?.workbookJson && typeof version.workbookJson === "object") {
    return version.workbookJson as unknown as ExcelWorkbookModel;
  }
  return null;
}

export async function getDbWorkspaceChangelog(
  orgId: string,
  ticker: string
): Promise<ChangelogChainItem[]> {
  const cleanTicker = ticker.trim().toUpperCase();
  const workspace = await ensureDbWorkspace(orgId, cleanTicker);

  const rows = await prisma.workspaceChangeEvent.findMany({
    where: { workspaceId: workspace.id },
    orderBy: { sequenceNumber: "asc" },
  });

  const mapped: ChangelogChainItem[] = rows.map((row) => ({
    id: row.id,
    sequenceNumber: row.sequenceNumber,
    eventType: row.eventType as ChangelogEventType,
    versionTag: row.versionTag,
    date: formatDisplayDate(row.createdAt),
    isoTimestamp: row.createdAt.toISOString(),
    title: row.title,
    trigger: {
      type: row.triggerType as ChangelogTriggerType,
      source: row.triggerSource,
      filingRef: row.filingRef ?? undefined,
      exchange: row.exchange ?? undefined,
    },
    actor: {
      name: row.actorName,
      role: row.actorRole,
      sebiRegNo: row.actorSebiRegNo ?? undefined,
    },
    changes: Array.isArray(row.changesJson)
      ? (row.changesJson as unknown as ChangelogCellDiff[])
      : [],
    valuationImpact:
      row.valuationImpactJson && typeof row.valuationImpactJson === "object"
        ? (row.valuationImpactJson as unknown as ChangelogChainItem["valuationImpact"])
        : undefined,
    notes: Array.isArray(row.notesJson)
      ? (row.notesJson as unknown as ChangelogNote[])
      : undefined,
    evidencePackMarkdown: row.evidencePackMarkdown ?? undefined,
    recordHash: row.recordHash,
    previousHash: row.previousHash,
    isVerifiedChain: true,
  }));

  const report = verifyChangelogChain(mapped);
  return mapped
    .map((item) => ({ ...item, isVerifiedChain: report.isValid }))
    .reverse();
}

async function appendDbChangeEvent(params: {
  workspaceId: string;
  orgId: string;
  ticker: string;
  eventType: ChangelogEventType;
  versionTag: string;
  title: string;
  triggerType: ChangelogTriggerType;
  triggerSource: string;
  filingRef?: string;
  actorName?: string;
  actorRole?: string;
  actorSebiRegNo?: string;
  changes: ChangelogCellDiff[];
  valuationImpact?: { priorTP: string; newTP: string; deltaPct: string };
  evidencePackMarkdown?: string;
}) {
  const latest = await prisma.workspaceChangeEvent.findFirst({
    where: { workspaceId: params.workspaceId },
    orderBy: { sequenceNumber: "desc" },
  });

  const sequenceNumber = (latest?.sequenceNumber ?? 0) + 1;
  const previousHash = latest?.recordHash ?? GENESIS_CHAIN_HASH;
  const isoTimestamp = new Date().toISOString();

  const recordHash = computeChangelogRecordHash({
    previousHash,
    ticker: params.ticker,
    versionTag: params.versionTag,
    eventType: params.eventType,
    title: params.title,
    actorName: params.actorName || "MCP Client",
    triggerSource: params.triggerSource,
    isoTimestamp,
    changes: params.changes,
    valuationImpact: params.valuationImpact,
  });

  const created = await prisma.workspaceChangeEvent.create({
    data: {
      workspaceId: params.workspaceId,
      orgId: params.orgId,
      ticker: params.ticker,
      sequenceNumber,
      eventType: params.eventType,
      versionTag: params.versionTag,
      title: params.title,
      triggerType: params.triggerType,
      triggerSource: params.triggerSource,
      filingRef: params.filingRef,
      actorName: params.actorName || "MCP Client",
      actorRole: params.actorRole || "External AI Copilot (MCP)",
      actorSebiRegNo: params.actorSebiRegNo ?? null,
      changesJson: asJsonValue(params.changes),
      valuationImpactJson: params.valuationImpact
        ? asJsonValue(params.valuationImpact)
        : undefined,
      evidencePackMarkdown: params.evidencePackMarkdown,
      recordHash,
      previousHash,
    },
  });

  return created;
}

export async function saveDbWorkspaceCellEdit(
  orgId: string,
  ticker: string,
  params: {
    sheetName: string;
    cellAddress: string;
    value: string | number;
    previousValue?: string | number;
    formula?: string;
    reason?: string;
    citation?: { document: string; page?: number; quote?: string };
    workbookSnapshot: ExcelWorkbookModel;
  }
) {
  const cleanTicker = ticker.trim().toUpperCase();
  const workspace = await ensureDbWorkspace(orgId, cleanTicker);
  const currentTag = workspace.currentVersion || "v1";
  const activeVersion =
    workspace.versions.find((v) => v.versionTag === currentTag) ||
    workspace.versions[workspace.versions.length - 1];

  if (activeVersion) {
    await prisma.modelVersion.update({
      where: { id: activeVersion.id },
      data: { workbookJson: asJsonValue(params.workbookSnapshot) },
    });
  }

  return appendDbChangeEvent({
    workspaceId: workspace.id,
    orgId,
    ticker: cleanTicker,
    eventType: "manual_edit",
    versionTag: currentTag,
    title: `Cell Update: ${params.sheetName}!${params.cellAddress}`,
    triggerType: "ai_copilot",
    triggerSource: params.reason || "MCP workspace_update_cell",
    filingRef: params.citation?.document,
    changes: [
      {
        cellId: `${params.sheetName}!${params.cellAddress}`,
        sheet: params.sheetName,
        metric: params.cellAddress,
        oldValue: String(params.previousValue ?? "N/A"),
        newValue: String(params.value),
        delta: "Modified",
        reason: params.reason || "MCP workspace_update_cell",
        citation: params.citation?.quote
          ? `${params.citation.document}: ${params.citation.quote}`
          : params.citation?.document,
      },
    ],
  });
}

export async function createDbWorkspaceVersion(
  orgId: string,
  ticker: string,
  params: {
    versionTag?: string;
    title: string;
    summary?: string;
    author?: string;
    targetPrice?: number;
    priorTargetPrice?: number;
    wacc?: number;
    filingRef?: string;
    triggerSource?: string;
    changes: ModelChangeDetail[];
    evidenceMarkdown?: string;
    autoCommit?: boolean;
  }
) {
  const cleanTicker = ticker.trim().toUpperCase();
  const workspace = await ensureDbWorkspace(orgId, cleanTicker);

  const nextNum =
    workspace.versions.reduce((max, v) => Math.max(max, v.versionNumber), 0) + 1;
  const tag = params.versionTag || `v${nextNum}`;
  const status = params.autoCommit ? "committed" : "pending_review";

  const baseWorkbook =
    (await getDbWorkspaceWorkbook(orgId, cleanTicker)) ||
    getWorkspaceWorkbook(cleanTicker);

  const prevHash =
    workspace.versions[workspace.versions.length - 1]?.recordHash || GENESIS_CHAIN_HASH;
  const recordHash = sha256(
    JSON.stringify({ ticker: cleanTicker, tag, title: params.title, targetPrice: params.targetPrice, prevHash })
  );

  const existingTag = workspace.versions.find(
    (v) => v.versionTag.toLowerCase() === tag.toLowerCase()
  );

  const versionRow = existingTag
    ? await prisma.modelVersion.update({
        where: { id: existingTag.id },
        data: {
          title: params.title,
          author: params.author || "External AI Copilot (MCP)",
          status,
          targetPrice: params.targetPrice ?? null,
          priorTargetPrice: params.priorTargetPrice ?? null,
          wacc: params.wacc ?? null,
          summary: params.summary ?? null,
          changes: asJsonValue(params.changes),
          workbookJson: asJsonValue(baseWorkbook),
          recordHash,
          previousHash: prevHash,
        },
      })
    : await prisma.modelVersion.create({
        data: {
          workspaceId: workspace.id,
          versionTag: tag,
          versionNumber: nextNum,
          title: params.title,
          author: params.author || "External AI Copilot (MCP)",
          status,
          targetPrice: params.targetPrice ?? null,
          priorTargetPrice: params.priorTargetPrice ?? null,
          wacc: params.wacc ?? null,
          summary: params.summary ?? null,
          changes: asJsonValue(params.changes),
          workbookJson: asJsonValue(baseWorkbook),
          recordHash,
          previousHash: prevHash,
        },
      });

  if (params.autoCommit) {
    await prisma.companyWorkspace.update({
      where: { id: workspace.id },
      data: { currentVersion: tag },
    });
  }

  const valuationImpact =
    params.targetPrice && params.priorTargetPrice
      ? {
          priorTP: `₹${params.priorTargetPrice}`,
          newTP: `₹${params.targetPrice}`,
          deltaPct: `${(((params.targetPrice - params.priorTargetPrice) / params.priorTargetPrice) * 100).toFixed(2)}%`,
        }
      : undefined;

  const changelogEvent = await appendDbChangeEvent({
    workspaceId: workspace.id,
    orgId,
    ticker: cleanTicker,
    eventType: "version_commit",
    versionTag: tag,
    title: params.title,
    triggerType: "ai_copilot",
    triggerSource: params.triggerSource || "MCP workspace_create_version",
    filingRef: params.filingRef,
    actorName: params.author || "MCP Client",
    changes: params.changes.map((c) => ({
      cellId: c.cellId,
      sheet: c.sheet,
      metric: c.metric,
      oldValue: String(c.oldValue),
      newValue: String(c.newValue),
      delta: "Modified",
      reason: c.reason || "MCP workspace_create_version",
      citation: c.citation,
    })),
    valuationImpact,
    evidencePackMarkdown: params.evidenceMarkdown,
  });

  return { version: versionRow, changelogEvent };
}

export async function setDbWorkspaceVersionStatus(
  orgId: string,
  ticker: string,
  versionTag: string,
  status: "accepted" | "rejected",
  reviewedBy?: string
) {
  const cleanTicker = ticker.trim().toUpperCase();
  const workspace = await ensureDbWorkspace(orgId, cleanTicker);
  const target = workspace.versions.find(
    (v) => v.versionTag.toLowerCase() === versionTag.toLowerCase()
  );

  if (!target) {
    throw new Error(`Version '${versionTag}' not found in workspace for ${cleanTicker}.`);
  }

  const updated = await prisma.modelVersion.update({
    where: { id: target.id },
    data: { status },
  });

  if (status === "accepted") {
    await prisma.companyWorkspace.update({
      where: { id: workspace.id },
      data: { currentVersion: target.versionTag },
    });
  }

  const event = await appendDbChangeEvent({
    workspaceId: workspace.id,
    orgId,
    ticker: cleanTicker,
    eventType: status === "accepted" ? "version_accept" : "version_reject",
    versionTag: target.versionTag,
    title: `${status === "accepted" ? "Accepted" : "Rejected"} Model Version ${target.versionTag}`,
    triggerType: "governance",
    triggerSource: `MCP workspace_${status === "accepted" ? "accept" : "reject"}_version`,
    actorName: reviewedBy || "Research Analyst",
    changes: [],
  });

  return { version: updated, changelogEvent: event };
}
