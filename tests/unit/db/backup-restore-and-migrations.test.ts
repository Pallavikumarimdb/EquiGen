import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Pool, PoolClient } from "pg";
import {
  createDatabaseBackup,
  decryptBackupBytes,
  encryptBackupBytes,
  redactDatabaseUrl,
  resolveBackupDatabaseUrl,
  restoreDatabaseBackup,
  topologicalSortTables,
  verifyDatabaseBackup,
} from "@/lib/db/backupRestore";

const TEST_KEY_HEX = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function createMockPool(opts?: { failOnInsert?: boolean }) {
  const executedQueries: Array<{ sql: string; params?: unknown[] }> = [];

  const mockTables = [
    { tablename: "WorkspaceChangeEvent" },
    { tablename: "Organization" },
    { tablename: "CompanyWorkspace" },
  ];

  const mockColumns = [
    {
      table_name: "Organization",
      column_name: "id",
      data_type: "text",
      udt_name: "text",
      is_nullable: "NO",
    },
    {
      table_name: "Organization",
      column_name: "name",
      data_type: "text",
      udt_name: "text",
      is_nullable: "NO",
    },
    {
      table_name: "CompanyWorkspace",
      column_name: "id",
      data_type: "text",
      udt_name: "text",
      is_nullable: "NO",
    },
    {
      table_name: "CompanyWorkspace",
      column_name: "orgId",
      data_type: "text",
      udt_name: "text",
      is_nullable: "NO",
    },
    {
      table_name: "CompanyWorkspace",
      column_name: "ticker",
      data_type: "text",
      udt_name: "text",
      is_nullable: "NO",
    },
    {
      table_name: "WorkspaceChangeEvent",
      column_name: "id",
      data_type: "text",
      udt_name: "text",
      is_nullable: "NO",
    },
    {
      table_name: "WorkspaceChangeEvent",
      column_name: "workspaceId",
      data_type: "text",
      udt_name: "text",
      is_nullable: "NO",
    },
    {
      table_name: "WorkspaceChangeEvent",
      column_name: "changesJson",
      data_type: "jsonb",
      udt_name: "jsonb",
      is_nullable: "NO",
    },
  ];

  const mockPks = [
    { table_name: "Organization", column_name: "id" },
    { table_name: "CompanyWorkspace", column_name: "id" },
    { table_name: "WorkspaceChangeEvent", column_name: "id" },
  ];

  const mockFks = [
    {
      child_table: "CompanyWorkspace",
      child_column: "orgId",
      parent_table: "Organization",
      parent_column: "id",
    },
    {
      child_table: "WorkspaceChangeEvent",
      child_column: "workspaceId",
      parent_table: "CompanyWorkspace",
      parent_column: "id",
    },
  ];

  const rowData: Record<string, Array<Record<string, unknown>>> = {
    Organization: [{ id: "org-1", name: "EquiGen Institutional" }],
    CompanyWorkspace: [{ id: "ws-1", orgId: "org-1", ticker: "RELIANCE" }],
    WorkspaceChangeEvent: [
      {
        id: "evt-1",
        workspaceId: "ws-1",
        changesJson: [{ cellId: "Assumptions!C2", newValue: "212" }],
      },
    ],
  };

  const client = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      executedQueries.push({ sql, params });
      if (sql.includes("FROM pg_tables")) return { rows: mockTables, rowCount: mockTables.length };
      if (sql.includes("FROM information_schema.columns"))
        return { rows: mockColumns, rowCount: mockColumns.length };
      if (sql.includes("constraint_type = 'PRIMARY KEY'"))
        return { rows: mockPks, rowCount: mockPks.length };
      if (sql.includes("FROM pg_constraint")) return { rows: mockFks, rowCount: mockFks.length };
      if (sql.includes("WHERE s.relkind = 'S'")) return { rows: [], rowCount: 0 };
      if (sql.includes(`FROM "_prisma_migrations"`))
        return {
          rows: [{ migration_name: "20261112000000_production_baseline" }],
          rowCount: 1,
        };
      if (sql.startsWith('SELECT * FROM "Organization"'))
        return { rows: rowData.Organization, rowCount: rowData.Organization.length };
      if (sql.startsWith('SELECT * FROM "CompanyWorkspace"'))
        return { rows: rowData.CompanyWorkspace, rowCount: rowData.CompanyWorkspace.length };
      if (sql.startsWith('SELECT * FROM "WorkspaceChangeEvent"'))
        return {
          rows: rowData.WorkspaceChangeEvent,
          rowCount: rowData.WorkspaceChangeEvent.length,
        };
      if (sql.startsWith("INSERT INTO") && opts?.failOnInsert) {
        throw new Error("Simulated constraint failure during restore");
      }
      return { rows: [], rowCount: 1 };
    }),
    release: vi.fn(),
  } as unknown as PoolClient;

  const pool = {
    connect: vi.fn(async () => client),
    end: vi.fn(async () => {}),
  } as unknown as Pool;

  return { pool, client, executedQueries };
}

describe("Production Database Migrations, Backup & Restore Engine", () => {
  let tmpDir = "";

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "equigen-db-unit-"));
  });

  afterEach(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("redacts credentials and resolves Neon direct URLs from pooler URLs", () => {
    const pooled =
      "postgresql://neondb_owner:supersecret@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
    expect(redactDatabaseUrl(pooled)).not.toContain("supersecret");
    expect(redactDatabaseUrl(pooled)).toContain("***");

    const resolved = resolveBackupDatabaseUrl(pooled);
    expect(resolved).toContain("ep-demo.us-east-2.aws.neon.tech");
    expect(resolved).not.toContain("-pooler.");
    expect(resolved).not.toContain("channel_binding");
  });

  it("topologically sorts tables with parents strictly before children and ignores self-references", () => {
    const ordered = topologicalSortTables(
      ["WorkspaceChangeEvent", "Organization", "CompanyWorkspace", "Document"],
      [
        {
          childTable: "CompanyWorkspace",
          parentTable: "Organization",
          childColumn: "orgId",
          parentColumn: "id",
        },
        {
          childTable: "WorkspaceChangeEvent",
          parentTable: "CompanyWorkspace",
          childColumn: "workspaceId",
          parentColumn: "id",
        },
        {
          childTable: "Document",
          parentTable: "Document",
          childColumn: "parentId",
          parentColumn: "id",
        },
      ]
    );

    expect(ordered.indexOf("Organization")).toBeLessThan(ordered.indexOf("CompanyWorkspace"));
    expect(ordered.indexOf("CompanyWorkspace")).toBeLessThan(
      ordered.indexOf("WorkspaceChangeEvent")
    );
    expect(ordered).toContain("Document");
  });

  it("creates AES-256-GCM encrypted backups, verifies manifests, restores transactionally, and rolls back on failure", async () => {
    const { pool, executedQueries } = createMockPool();
    const { backupPath, manifestPath, manifest } = await createDatabaseBackup({
      pool,
      outputDir: tmpDir,
      encrypt: true,
      encryptionKeyHex: TEST_KEY_HEX,
    });

    expect(manifest.encrypted).toBe(true);
    expect(manifest.totalRows).toBe(3);
    expect(manifest.tableCounts.Organization).toBe(1);
    expect(manifest.tableCounts.CompanyWorkspace).toBe(1);
    expect(manifest.tableCounts.WorkspaceChangeEvent).toBe(1);

    const verified = await verifyDatabaseBackup(backupPath, TEST_KEY_HEX);
    expect(verified.encrypted).toBe(true);
    expect(verified.bundle.tableOrder).toEqual([
      "Organization",
      "CompanyWorkspace",
      "WorkspaceChangeEvent",
    ]);

    // Wrong decryption key must fail closed
    await expect(
      verifyDatabaseBackup(
        backupPath,
        "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"
      )
    ).rejects.toThrow();

    // Tampered manifest digest must fail closed before touching DB
    const manifestJson = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    manifestJson.bundleFileSha256 = "0".repeat(64);
    await fs.writeFile(manifestPath, JSON.stringify(manifestJson), "utf8");
    await expect(
      restoreDatabaseBackup({
        pool,
        backupFile: backupPath,
        encryptionKeyHex: TEST_KEY_HEX,
      })
    ).rejects.toThrow(/SHA-256 mismatch/i);

    // Restore valid manifest and test dryRun + replace
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
    const dryReport = await restoreDatabaseBackup({
      pool,
      backupFile: backupPath,
      dryRun: true,
      mode: "replace",
      encryptionKeyHex: TEST_KEY_HEX,
    });
    expect(dryReport.dryRun).toBe(true);
    expect(dryReport.rowsRestored).toBe(3);

    executedQueries.length = 0;
    const replaceReport = await restoreDatabaseBackup({
      pool,
      backupFile: backupPath,
      mode: "replace",
      encryptionKeyHex: TEST_KEY_HEX,
    });
    expect(replaceReport.rowsRestored).toBe(3);
    const sqlHistory = executedQueries.map((q) => q.sql);
    expect(sqlHistory).toContain("BEGIN");
    expect(sqlHistory).toContain("COMMIT");
    // Reverse FK order for TRUNCATE
    expect(
      sqlHistory.findIndex((s) => s.includes('TRUNCATE TABLE "WorkspaceChangeEvent"'))
    ).toBeLessThan(sqlHistory.findIndex((s) => s.includes('TRUNCATE TABLE "Organization"')));

    // Verify JSONB values are serialized as JSON strings during INSERT
    const chgInsert = executedQueries.find((q) =>
      q.sql.startsWith('INSERT INTO "WorkspaceChangeEvent"')
    );
    expect(chgInsert?.sql).toContain("::jsonb");
    expect(typeof chgInsert?.params?.[2]).toBe("string");

    // Verify ROLLBACK on insert error
    const failPool = createMockPool({ failOnInsert: true });
    await expect(
      restoreDatabaseBackup({
        pool: failPool.pool,
        backupFile: backupPath,
        mode: "upsert",
        encryptionKeyHex: TEST_KEY_HEX,
      })
    ).rejects.toThrow(/Simulated constraint failure/);
    expect(failPool.executedQueries.some((q) => q.sql === "ROLLBACK")).toBe(true);
  });

  it("rejects row-level payload tampering even in unencrypted backups", async () => {
    const plainGz = zlib.gzipSync(
      Buffer.from(
        JSON.stringify({
          formatVersion: 1,
          createdAt: new Date().toISOString(),
          scope: "full",
          orgId: null,
          migrationsApplied: [],
          tableOrder: ["Organization"],
          sequences: [],
          tables: {
            Organization: {
              tableName: "Organization",
              columns: [{ name: "id", dataType: "text", udtName: "text", isNullable: false }],
              rowCount: 1,
              sha256: "deadbeef".repeat(8),
              rows: [{ id: "tampered-org" }],
            },
          },
          totalRows: 1,
          payloadSha256: "deadbeef".repeat(8),
        }),
        "utf8"
      )
    );
    const enc = encryptBackupBytes(plainGz, TEST_KEY_HEX);
    const dec = decryptBackupBytes(enc, TEST_KEY_HEX);
    expect(dec.wasEncrypted).toBe(true);

    const badFile = path.join(tmpDir, "tampered.equigen-backup.json.gz");
    await fs.writeFile(badFile, plainGz);
    await expect(verifyDatabaseBackup(badFile)).rejects.toThrow(/Tamper detected/i);
  });

  it("includes a complete production baseline migration matching core EquiGen tables and GIN search index", async () => {
    const baselinePath = path.resolve(
      process.cwd(),
      "prisma/migrations/20261112000000_production_baseline/migration.sql"
    );
    const sql = await fs.readFile(baselinePath, "utf8");
    expect(sql).toContain('CREATE TABLE "Organization"');
    expect(sql).toContain('CREATE TABLE "User"');
    expect(sql).toContain('CREATE TABLE "CompanyWorkspace"');
    expect(sql).toContain('CREATE TABLE "WorkspaceChangeEvent"');
    expect(sql).toContain('CREATE TABLE "AgentMemory"');
    expect(sql).toContain('CREATE INDEX IF NOT EXISTS "document_page_search_idx"');
  });
});

