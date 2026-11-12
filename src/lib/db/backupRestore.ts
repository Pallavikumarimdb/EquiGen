import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { Pool, type PoolClient } from "pg";

export interface ForeignKeyEdge {
  childTable: string;
  parentTable: string;
  childColumn: string;
  parentColumn: string;
}

export interface TableColumnMeta {
  name: string;
  dataType: string;
  udtName: string;
  isNullable: boolean;
}

export interface TableSnapshot {
  tableName: string;
  columns: TableColumnMeta[];
  rowCount: number;
  sha256: string;
  rows: Array<Record<string, unknown>>;
}

export interface SequenceSnapshot {
  sequenceName: string;
  tableName: string;
  columnName: string;
  lastValue: string | null;
}

export interface BackupBundle {
  formatVersion: 1;
  createdAt: string;
  scope: "full" | "tenant";
  orgId: string | null;
  migrationsApplied: string[];
  tableOrder: string[];
  sequences: SequenceSnapshot[];
  tables: Record<string, TableSnapshot>;
  totalRows: number;
  payloadSha256: string;
}

export interface BackupManifest {
  formatVersion: 1;
  createdAt: string;
  scope: "full" | "tenant";
  orgId: string | null;
  encrypted: boolean;
  fileName: string;
  bytes: number;
  totalRows: number;
  tableCounts: Record<string, number>;
  tableChecksums: Record<string, string>;
  payloadSha256: string;
  bundleFileSha256: string;
  migrationsApplied: string[];
}

export interface BackupOptions {
  connectionString?: string;
  outputDir?: string;
  outputFile?: string;
  orgId?: string;
  encrypt?: boolean;
  encryptionKeyHex?: string;
  keepLast?: number;
  pool?: Pool;
}

export interface RestoreOptions {
  connectionString?: string;
  backupFile: string;
  mode?: "replace" | "upsert";
  dryRun?: boolean;
  orgId?: string;
  encryptionKeyHex?: string;
  pool?: Pool;
}

export interface RestoreReport {
  verified: boolean;
  dryRun: boolean;
  mode: "replace" | "upsert";
  scope: "full" | "tenant";
  orgId: string | null;
  tablesProcessed: number;
  rowsRestored: number;
  tableRowCounts: Record<string, number>;
  payloadSha256: string;
}

const ENCRYPTED_MAGIC = Buffer.from("EQGNBK1\0", "utf8"); // 8 bytes

/**
 * Redacts credentials from a PostgreSQL URL for safe operator logging.
 */
export function redactDatabaseUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.password) u.password = "***";
    if (u.username) u.username = "***";
    return u.toString();
  } catch {
    return "<redacted-connection-string>";
  }
}

/**
 * Resolves the direct (unpooled) connection string for backup/restore operations.
 */
export function resolveBackupDatabaseUrl(explicit?: string): string {
  const raw =
    explicit?.trim() ||
    process.env.DIRECT_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "";
  if (!raw) {
    throw new Error("DATABASE_URL or DIRECT_URL must be set for database backup/restore.");
  }
  try {
    const u = new URL(raw);
    if (u.hostname.includes("-pooler.")) {
      u.hostname = u.hostname.replace("-pooler.", ".");
      u.searchParams.delete("channel_binding");
      return u.toString();
    }
  } catch {
    // Non-URL connection strings are passed through as-is.
  }
  return raw;
}

/**
 * Computes a deterministic SHA-256 hex digest over arbitrary UTF-8 or binary data.
 */
export function sha256Hex(data: string | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/**
 * Quotes a PostgreSQL identifier safely.
 */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/**
 * Computes a deterministic parent-before-child topological ordering of tables
 * from PostgreSQL foreign-key edges (Kahn's algorithm).
 */
export function topologicalSortTables(
  tables: string[],
  edges: ForeignKeyEdge[]
): string[] {
  const uniqueTables = Array.from(new Set(tables)).sort();
  const tableSet = new Set(uniqueTables);
  const inDegree = new Map<string, number>();
  const childrenByParent = new Map<string, Set<string>>();

  for (const t of uniqueTables) {
    inDegree.set(t, 0);
    childrenByParent.set(t, new Set());
  }

  for (const edge of edges) {
    if (
      edge.childTable === edge.parentTable ||
      !tableSet.has(edge.childTable) ||
      !tableSet.has(edge.parentTable)
    ) {
      continue;
    }
    const children = childrenByParent.get(edge.parentTable)!;
    if (!children.has(edge.childTable)) {
      children.add(edge.childTable);
      inDegree.set(edge.childTable, (inDegree.get(edge.childTable) || 0) + 1);
    }
  }

  const queue = uniqueTables.filter((t) => (inDegree.get(t) || 0) === 0).sort();
  const ordered: string[] = [];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    ordered.push(curr);
    const children = Array.from(childrenByParent.get(curr) || []).sort();
    for (const child of children) {
      const nextDeg = (inDegree.get(child) || 0) - 1;
      inDegree.set(child, nextDeg);
      if (nextDeg === 0) {
        queue.push(child);
        queue.sort();
      }
    }
  }

  // Append any remaining cyclic tables deterministically.
  if (ordered.length < uniqueTables.length) {
    const seen = new Set(ordered);
    for (const t of uniqueTables) {
      if (!seen.has(t)) ordered.push(t);
    }
  }

  return ordered;
}

function formatLocalTimestamp(d: Date): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

function encodeCellValue(value: unknown, col: TableColumnMeta): unknown {
  if (value === null || value === undefined) return null;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return { __equigenByteaBase64: Buffer.from(value).toString("base64") };
  }
  if (value instanceof Date) {
    if (col.udtName === "timestamp") {
      return formatLocalTimestamp(value);
    }
    return value.toISOString();
  }
  if (col.udtName === "jsonb" || col.udtName === "json") {
    return value;
  }
  return value;
}

function decodeCellValue(value: unknown, col: TableColumnMeta): unknown {
  if (value === null || value === undefined) return null;
  if (
    typeof value === "object" &&
    !Array.isArray(value) &&
    "__equigenByteaBase64" in (value as Record<string, unknown>)
  ) {
    return Buffer.from(
      String((value as { __equigenByteaBase64: string }).__equigenByteaBase64),
      "base64"
    );
  }
  if (col.udtName === "jsonb" || col.udtName === "json") {
    return typeof value === "string" ? value : JSON.stringify(value);
  }
  return value;
}

function computeTableChecksum(
  tableName: string,
  rows: Array<Record<string, unknown>>
): string {
  return sha256Hex(JSON.stringify({ tableName, rows }));
}

function computeBundlePayloadChecksum(
  tables: Record<string, TableSnapshot>,
  tableOrder: string[]
): string {
  const summary = tableOrder.map((t) => ({
    t,
    count: tables[t]?.rowCount ?? 0,
    sha256: tables[t]?.sha256 ?? "",
  }));
  return sha256Hex(JSON.stringify(summary));
}

function resolveAesKey(explicitHex?: string): Buffer {
  const raw = (
    explicitHex ||
    process.env.BACKUP_ENCRYPTION_KEY ||
    process.env.ENCRYPTION_KEY ||
    ""
  ).trim();
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(
      "AES-256-GCM backup encryption requires BACKUP_ENCRYPTION_KEY or ENCRYPTION_KEY (64 hex chars)."
    );
  }
  return Buffer.from(raw, "hex");
}

export function encryptBackupBytes(plainGz: Buffer, keyHex?: string): Buffer {
  const key = resolveAesKey(keyHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plainGz), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([ENCRYPTED_MAGIC, iv, authTag, ciphertext]);
}

export function decryptBackupBytes(raw: Buffer, keyHex?: string): {
  gzBytes: Buffer;
  wasEncrypted: boolean;
} {
  if (raw.subarray(0, ENCRYPTED_MAGIC.length).equals(ENCRYPTED_MAGIC)) {
    const key = resolveAesKey(keyHex);
    const ivStart = ENCRYPTED_MAGIC.length;
    const tagStart = ivStart + 12;
    const dataStart = tagStart + 16;
    if (raw.length <= dataStart) {
      throw new Error("Encrypted backup file is truncated or malformed.");
    }
    const iv = raw.subarray(ivStart, tagStart);
    const authTag = raw.subarray(tagStart, dataStart);
    const ciphertext = raw.subarray(dataStart);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    return {
      gzBytes: Buffer.concat([decipher.update(ciphertext), decipher.final()]),
      wasEncrypted: true,
    };
  }
  return { gzBytes: raw, wasEncrypted: false };
}

async function fetchSchemaMetadata(client: PoolClient): Promise<{
  tables: string[];
  columnsByTable: Map<string, TableColumnMeta[]>;
  primaryKeysByTable: Map<string, string[]>;
  foreignKeys: ForeignKeyEdge[];
  sequences: SequenceSnapshot[];
}> {
  const tablesRes = await client.query<{ tablename: string }>(`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename <> '_prisma_migrations'
    ORDER BY tablename ASC
  `);
  const tables = tablesRes.rows.map((r) => r.tablename);

  const colsRes = await client.query<{
    table_name: string;
    column_name: string;
    data_type: string;
    udt_name: string;
    is_nullable: string;
  }>(`
    SELECT table_name, column_name, data_type, udt_name, is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name <> '_prisma_migrations'
    ORDER BY table_name ASC, ordinal_position ASC
  `);

  const columnsByTable = new Map<string, TableColumnMeta[]>();
  for (const r of colsRes.rows) {
    const list = columnsByTable.get(r.table_name) || [];
    list.push({
      name: r.column_name,
      dataType: r.data_type,
      udtName: r.udt_name,
      isNullable: r.is_nullable === "YES",
    });
    columnsByTable.set(r.table_name, list);
  }

  const pkRes = await client.query<{
    table_name: string;
    column_name: string;
  }>(`
    SELECT tc.table_name, kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
    WHERE tc.constraint_type = 'PRIMARY KEY'
      AND tc.table_schema = 'public'
    ORDER BY tc.table_name ASC, kcu.ordinal_position ASC
  `);

  const primaryKeysByTable = new Map<string, string[]>();
  for (const r of pkRes.rows) {
    const list = primaryKeysByTable.get(r.table_name) || [];
    list.push(r.column_name);
    primaryKeysByTable.set(r.table_name, list);
  }

  const fkRes = await client.query<{
    child_table: string;
    child_column: string;
    parent_table: string;
    parent_column: string;
  }>(`
    SELECT
      cl.relname AS child_table,
      att.attname AS child_column,
      pcl.relname AS parent_table,
      patt.attname AS parent_column
    FROM pg_constraint con
    JOIN pg_class cl ON con.conrelid = cl.oid
    JOIN pg_namespace nsp ON cl.relnamespace = nsp.oid
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    JOIN pg_class pcl ON con.confrelid = pcl.oid
    JOIN pg_attribute patt ON patt.attrelid = con.confrelid AND patt.attnum = ANY(con.confkey)
    WHERE con.contype = 'f'
      AND nsp.nspname = 'public'
  `);

  const foreignKeys: ForeignKeyEdge[] = fkRes.rows.map((r) => ({
    childTable: r.child_table,
    childColumn: r.child_column,
    parentTable: r.parent_table,
    parentColumn: r.parent_column,
  }));

  const seqRes = await client.query<{
    sequence_name: string;
    table_name: string;
    column_name: string;
  }>(`
    SELECT
      s.relname AS sequence_name,
      t.relname AS table_name,
      a.attname AS column_name
    FROM pg_class s
    JOIN pg_depend d ON d.objid = s.oid
    JOIN pg_class t ON d.refobjid = t.oid
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
    JOIN pg_namespace n ON s.relnamespace = n.oid
    WHERE s.relkind = 'S'
      AND n.nspname = 'public'
      AND d.deptype = 'a'
  `);

  const sequences: SequenceSnapshot[] = [];
  for (const s of seqRes.rows) {
    const valRes = await client.query<{ last_value: string | null }>(
      `SELECT last_value::text FROM ${quoteIdent(s.sequence_name)}`
    );
    sequences.push({
      sequenceName: s.sequence_name,
      tableName: s.table_name,
      columnName: s.column_name,
      lastValue: valRes.rows[0]?.last_value ?? null,
    });
  }

  return {
    tables,
    columnsByTable,
    primaryKeysByTable,
    foreignKeys,
    sequences,
  };
}

/**
 * Exports a deterministic, SHA-256-verified (and optionally AES-256-GCM encrypted)
 * PostgreSQL logical backup bundle + sidecar `.manifest.json`.
 */
export async function createDatabaseBackup(
  options: BackupOptions = {}
): Promise<{ backupPath: string; manifestPath: string; manifest: BackupManifest }> {
  const ownsPool = !options.pool;
  const pool =
    options.pool ||
    new Pool({
      connectionString: resolveBackupDatabaseUrl(options.connectionString),
      max: 2,
      connectionTimeoutMillis: 15000,
    });

  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");

    const { tables, columnsByTable, foreignKeys, sequences } =
      await fetchSchemaMetadata(client);
    const tableOrder = topologicalSortTables(tables, foreignKeys);

    let migrationsApplied: string[] = [];
    try {
      const migRes = await client.query<{ migration_name: string }>(
        `SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY started_at ASC`
      );
      migrationsApplied = migRes.rows.map((r) => r.migration_name);
    } catch {
      migrationsApplied = [];
    }

    const exportedKeyValuesByTable = new Map<string, Set<string>>();
    const snapshots: Record<string, TableSnapshot> = {};
    let totalRows = 0;

    for (const tableName of tableOrder) {
      const cols = columnsByTable.get(tableName) || [];
      const hasOrgId = cols.some((c) => c.name === "orgId");
      let rows: Array<Record<string, unknown>> = [];

      if (!options.orgId) {
        const res = await client.query<Record<string, unknown>>(
          `SELECT * FROM ${quoteIdent(tableName)}`
        );
        rows = res.rows;
      } else if (tableName === "Organization") {
        const res = await client.query<Record<string, unknown>>(
          `SELECT * FROM ${quoteIdent(tableName)} WHERE "id" = $1`,
          [options.orgId]
        );
        rows = res.rows;
      } else if (hasOrgId) {
        const res = await client.query<Record<string, unknown>>(
          `SELECT * FROM ${quoteIdent(tableName)} WHERE "orgId" = $1`,
          [options.orgId]
        );
        rows = res.rows;
      } else {
        // Export child rows whose FK references an already-exported parent table for this org.
        const parentEdges = foreignKeys.filter(
          (e) =>
            e.childTable === tableName &&
            e.parentTable !== tableName &&
            exportedKeyValuesByTable.has(`${e.parentTable}.${e.parentColumn}`)
        );
        if (parentEdges.length > 0) {
          const edge = parentEdges[0];
          const parentIds = Array.from(
            exportedKeyValuesByTable.get(`${edge.parentTable}.${edge.parentColumn}`) || []
          );
          if (parentIds.length > 0) {
            const res = await client.query<Record<string, unknown>>(
              `SELECT * FROM ${quoteIdent(tableName)} WHERE ${quoteIdent(edge.childColumn)} = ANY($1)`,
              [parentIds]
            );
            rows = res.rows;
          }
        }
      }

      const encodedRows = rows.map((row) => {
        const out: Record<string, unknown> = {};
        for (const col of cols) {
          out[col.name] = encodeCellValue(row[col.name], col);
        }
        return out;
      });

      // Track exported PK/FK reference values for downstream child tables in tenant mode
      for (const col of cols) {
        if (
          col.name === "id" ||
          foreignKeys.some((e) => e.parentTable === tableName && e.parentColumn === col.name)
        ) {
          const valSet = new Set<string>();
          for (const r of rows) {
            if (r[col.name] !== null && r[col.name] !== undefined) {
              valSet.add(String(r[col.name]));
            }
          }
          exportedKeyValuesByTable.set(`${tableName}.${col.name}`, valSet);
        }
      }

      const tableSha = computeTableChecksum(tableName, encodedRows);
      snapshots[tableName] = {
        tableName,
        columns: cols,
        rowCount: encodedRows.length,
        sha256: tableSha,
        rows: encodedRows,
      };
      totalRows += encodedRows.length;
    }

    await client.query("COMMIT");

    const payloadSha256 = computeBundlePayloadChecksum(snapshots, tableOrder);
    const createdAt = new Date().toISOString();
    const bundle: BackupBundle = {
      formatVersion: 1,
      createdAt,
      scope: options.orgId ? "tenant" : "full",
      orgId: options.orgId || null,
      migrationsApplied,
      tableOrder,
      sequences,
      tables: snapshots,
      totalRows,
      payloadSha256,
    };

    const gzBytes = zlib.gzipSync(Buffer.from(JSON.stringify(bundle), "utf8"), { level: 9 });
    const encrypted = Boolean(options.encrypt);
    const finalBytes = encrypted
      ? encryptBackupBytes(gzBytes, options.encryptionKeyHex)
      : gzBytes;

    const stamp = createdAt.replace(/[:.]/g, "-");
    const defaultExt = encrypted ? ".equigen-backup.enc" : ".equigen-backup.json.gz";
    const outputDir = path.resolve(options.outputDir || path.join(process.cwd(), "backups"));
    const backupPath = options.outputFile
      ? path.resolve(options.outputFile)
      : path.join(
          outputDir,
          `${options.orgId ? `tenant-${options.orgId}` : "full"}-${stamp}${defaultExt}`
        );

    await fs.mkdir(path.dirname(backupPath), { recursive: true });
    await fs.writeFile(backupPath, finalBytes);

    const tableCounts: Record<string, number> = {};
    const tableChecksums: Record<string, string> = {};
    for (const t of tableOrder) {
      tableCounts[t] = snapshots[t].rowCount;
      tableChecksums[t] = snapshots[t].sha256;
    }

    const manifest: BackupManifest = {
      formatVersion: 1,
      createdAt,
      scope: bundle.scope,
      orgId: bundle.orgId,
      encrypted,
      fileName: path.basename(backupPath),
      bytes: finalBytes.length,
      totalRows,
      tableCounts,
      tableChecksums,
      payloadSha256,
      bundleFileSha256: sha256Hex(finalBytes),
      migrationsApplied,
    };

    const manifestPath = `${backupPath}.manifest.json`;
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");

    if (options.keepLast && options.keepLast > 0 && !options.outputFile) {
      await pruneOldBackups(outputDir, options.keepLast);
    }

    return { backupPath, manifestPath, manifest };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
    if (ownsPool) {
      await pool.end();
    }
  }
}

async function pruneOldBackups(dir: string, keepLast: number): Promise<void> {
  const entries = await fs.readdir(dir).catch(() => []);
  const backups = entries
    .filter((f) => f.endsWith(".equigen-backup.json.gz") || f.endsWith(".equigen-backup.enc"))
    .sort()
    .reverse();

  for (const stale of backups.slice(keepLast)) {
    const full = path.join(dir, stale);
    await fs.unlink(full).catch(() => {});
    await fs.unlink(`${full}.manifest.json`).catch(() => {});
  }
}

/**
 * Reads, decrypts (if encrypted), decompresses, and cryptographically verifies
 * a backup bundle BEFORE any database restore touches target tables.
 */
export async function verifyDatabaseBackup(
  backupFile: string,
  encryptionKeyHex?: string
): Promise<{ bundle: BackupBundle; encrypted: boolean; bundleFileSha256: string }> {
  const resolved = path.resolve(backupFile);
  const raw = await fs.readFile(resolved);
  const bundleFileSha256 = sha256Hex(raw);

  // If a sidecar manifest exists, verify file-level digest first.
  const manifestPath = `${resolved}.manifest.json`;
  const manifestRaw = await fs.readFile(manifestPath, "utf8").catch(() => null);
  if (manifestRaw) {
    const manifest = JSON.parse(manifestRaw) as BackupManifest;
    if (manifest.bundleFileSha256 && manifest.bundleFileSha256 !== bundleFileSha256) {
      throw new Error(
        `Backup file SHA-256 mismatch against manifest (expected ${manifest.bundleFileSha256}, got ${bundleFileSha256}).`
      );
    }
  }

  const { gzBytes, wasEncrypted } = decryptBackupBytes(raw, encryptionKeyHex);
  const jsonText = zlib.gunzipSync(gzBytes).toString("utf8");
  const bundle = JSON.parse(jsonText) as BackupBundle;

  if (bundle.formatVersion !== 1 || !Array.isArray(bundle.tableOrder) || !bundle.tables) {
    throw new Error("Invalid backup bundle structure or unsupported formatVersion.");
  }

  for (const tableName of bundle.tableOrder) {
    const snap = bundle.tables[tableName];
    if (!snap) {
      throw new Error(`Backup bundle missing snapshot for table "${tableName}".`);
    }
    const actualTableSha = computeTableChecksum(tableName, snap.rows);
    if (actualTableSha !== snap.sha256) {
      throw new Error(
        `Tamper detected: checksum mismatch on table "${tableName}" (expected ${snap.sha256}, got ${actualTableSha}).`
      );
    }
  }

  const actualPayloadSha = computeBundlePayloadChecksum(bundle.tables, bundle.tableOrder);
  if (actualPayloadSha !== bundle.payloadSha256) {
    throw new Error(
      `Bundle payload SHA-256 mismatch (expected ${bundle.payloadSha256}, got ${actualPayloadSha}).`
    );
  }

  return { bundle, encrypted: wasEncrypted, bundleFileSha256 };
}

/**
 * Restores a verified backup bundle inside a single PostgreSQL transaction.
 * Supports `dryRun`, `replace` (full table wipe + reload), and `upsert` (non-destructive).
 */
export async function restoreDatabaseBackup(
  options: RestoreOptions
): Promise<RestoreReport> {
  const mode = options.mode || "upsert";
  const dryRun = Boolean(options.dryRun);
  const { bundle } = await verifyDatabaseBackup(options.backupFile, options.encryptionKeyHex);

  const ownsPool = !options.pool;
  const pool =
    options.pool ||
    new Pool({
      connectionString: resolveBackupDatabaseUrl(options.connectionString),
      max: 2,
      connectionTimeoutMillis: 15000,
    });

  const client = await pool.connect();
  try {
    const { tables: existingTables, primaryKeysByTable } = await fetchSchemaMetadata(client);
    const existingSet = new Set(existingTables);

    for (const tableName of bundle.tableOrder) {
      if (!existingSet.has(tableName)) {
        throw new Error(
          `Target database is missing table "${tableName}" required by backup. Run Prisma migrations first.`
        );
      }
    }

    const tableRowCounts: Record<string, number> = {};
    let rowsRestored = 0;

    if (dryRun) {
      for (const tableName of bundle.tableOrder) {
        const count = bundle.tables[tableName]?.rows.length || 0;
        tableRowCounts[tableName] = count;
        rowsRestored += count;
      }
      return {
        verified: true,
        dryRun: true,
        mode,
        scope: bundle.scope,
        orgId: bundle.orgId,
        tablesProcessed: bundle.tableOrder.length,
        rowsRestored,
        tableRowCounts,
        payloadSha256: bundle.payloadSha256,
      };
    }

    await client.query("BEGIN");
    await client.query("SET CONSTRAINTS ALL DEFERRED");

    if (mode === "replace") {
      if (options.orgId) {
        throw new Error(
          'Scoped "--org-id" restore only supports "--mode upsert" to avoid deleting other tenants.'
        );
      }
      const reverseOrder = [...bundle.tableOrder].reverse();
      for (const tableName of reverseOrder) {
        await client.query(`TRUNCATE TABLE ${quoteIdent(tableName)} RESTART IDENTITY CASCADE`);
      }
    }

    for (const tableName of bundle.tableOrder) {
      const snap = bundle.tables[tableName];
      if (!snap || snap.rows.length === 0) {
        tableRowCounts[tableName] = 0;
        continue;
      }

      const cols = snap.columns;
      const colNamesSql = cols.map((c) => quoteIdent(c.name)).join(", ");
      const pkCols = primaryKeysByTable.get(tableName) || [];
      const conflictClause =
        mode === "upsert" && pkCols.length > 0
          ? ` ON CONFLICT (${pkCols.map(quoteIdent).join(", ")}) DO NOTHING`
          : "";

      let inserted = 0;
      const batchSize = 200;
      for (let i = 0; i < snap.rows.length; i += batchSize) {
        const batch = snap.rows.slice(i, i + batchSize);
        const values: unknown[] = [];
        const rowPlaceholders: string[] = [];

        for (const row of batch) {
          const cellPlaceholders: string[] = [];
          for (const col of cols) {
            values.push(decodeCellValue(row[col.name], col));
            const idx = values.length;
            const cast =
              col.udtName === "jsonb"
                ? "::jsonb"
                : col.udtName === "json"
                  ? "::json"
                  : "";
            cellPlaceholders.push(`$${idx}${cast}`);
          }
          rowPlaceholders.push(`(${cellPlaceholders.join(", ")})`);
        }

        const sql = `INSERT INTO ${quoteIdent(tableName)} (${colNamesSql}) VALUES ${rowPlaceholders.join(", ")}${conflictClause}`;
        const res = await client.query(sql, values);
        inserted += res.rowCount ?? batch.length;
      }

      tableRowCounts[tableName] = inserted;
      rowsRestored += inserted;
    }

    // Re-sync PostgreSQL sequences after explicit ID inserts
    for (const seq of bundle.sequences || []) {
      if (seq.lastValue !== null) {
        await client.query(`SELECT setval($1, $2, true)`, [
          seq.sequenceName,
          seq.lastValue,
        ]);
      }
    }

    await client.query("COMMIT");

    return {
      verified: true,
      dryRun: false,
      mode,
      scope: bundle.scope,
      orgId: bundle.orgId,
      tablesProcessed: bundle.tableOrder.length,
      rowsRestored,
      tableRowCounts,
      payloadSha256: bundle.payloadSha256,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
    if (ownsPool) {
      await pool.end();
    }
  }
}

