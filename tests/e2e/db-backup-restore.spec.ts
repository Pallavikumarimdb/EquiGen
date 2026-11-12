import { execSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Pool } from "pg";
import { test, expect } from "@playwright/test";
import {
  createDatabaseBackup,
  resolveBackupDatabaseUrl,
  restoreDatabaseBackup,
  verifyDatabaseBackup,
} from "../../src/lib/db/backupRestore";

function makeUniqueUser(prefix: string) {
  const stamp = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  return {
    name: `${prefix} Admin`,
    email: `${prefix}_${stamp}@equigen-e2e.example`,
    password: "Password123!",
    role: "analyst",
    orgName: `E2E Backup Org ${stamp}`,
  };
}

test.describe("Production Database Migration, Backup & Restore E2E", () => {
  test.use({ extraHTTPHeaders: {} });

  test("verifies live Prisma migration status and performs encrypted tenant backup -> deletion -> dry-run -> transactional restore on PostgreSQL", async ({
    playwright,
  }) => {
    test.setTimeout(120000);

    // 1. Wake Neon compute if idle, then verify Prisma migration status reports up-to-date
    const warmupPool = new Pool({
      connectionString: resolveBackupDatabaseUrl(),
      max: 1,
      connectionTimeoutMillis: 20000,
    });
    await warmupPool.query("SELECT 1");
    await warmupPool.end();

    const migrateOut = execSync("pnpm exec prisma migrate status", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(migrateOut).toContain("Database schema is up to date!");

    // 2. Create an isolated tenant + AgentMemory + WorkspaceChangeEvent via real HTTP APIs
    const anonCtx = await playwright.request.newContext({
      baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000",
      extraHTTPHeaders: {},
    });

    const user = makeUniqueUser("backupE2E");
    const signupRes = await anonCtx.post("/api/auth/signup", { data: user });
    expect(signupRes.ok()).toBe(true);
    const signupJson = await signupRes.json();
    const orgId = signupJson.user?.orgId as string;
    expect(orgId).toBeTruthy();

    const setCookie = signupRes.headers()["set-cookie"] || "";
    const cookieMatch = setCookie.match(/session_token=([^;]+)/);
    const token = cookieMatch?.[1] || "";
    expect(token).toBeTruthy();
    const authHeaders = { Cookie: `session_token=${token}` };

    const memRes = await anonCtx.post("/api/agent/memory", {
      headers: authHeaders,
      data: {
        ticker: "RELIANCE",
        scope: "model_convention",
        key: "e2e_backup_guard",
        content: "E2E disaster recovery verification rule",
        pinned: true,
      },
    });
    expect(memRes.status()).toBe(201);

    const chgRes = await anonCtx.post("/api/workspace/RELIANCE/changelog", {
      headers: authHeaders,
      data: {
        action: "record",
        versionTag: "v2.9",
        eventType: "manual_edit",
        title: "E2E Backup & Restore Provenance Record",
        triggerType: "manual",
        triggerSource: "E2E Backup Suite",
        actorName: user.name,
        actorRole: "Analyst",
        changes: [
          {
            cellId: "Assumptions!C2",
            metric: "Jio ARPU",
            sheet: "Assumptions",
            oldValue: "195.1",
            newValue: "215.0",
            delta: "+10.2%",
            reason: "E2E backup roundtrip check",
          },
        ],
      },
    });
    expect(chgRes.status()).toBe(201);

    // 3. Run encrypted tenant-scoped backup against live Neon Postgres
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "equigen-e2e-backup-"));
    const pool = new Pool({
      connectionString: resolveBackupDatabaseUrl(),
      max: 2,
      connectionTimeoutMillis: 15000,
    });

    const encryptionKeyHex = crypto.randomBytes(32).toString("hex");

    try {
      const { backupPath, manifest } = await createDatabaseBackup({
        pool,
        orgId,
        encrypt: true,
        encryptionKeyHex,
        outputDir: tmpDir,
      });

      expect(manifest.encrypted).toBe(true);
      expect(manifest.scope).toBe("tenant");
      expect(manifest.orgId).toBe(orgId);
      expect(manifest.tableCounts.AgentMemory).toBe(1);
      expect(manifest.tableCounts.WorkspaceChangeEvent).toBe(1);

      const verified = await verifyDatabaseBackup(backupPath, encryptionKeyHex);
      expect(verified.encrypted).toBe(true);

      // 4. Simulate accidental data loss for this tenant only
      await pool.query(`DELETE FROM "WorkspaceChangeEvent" WHERE "orgId" = $1`, [orgId]);
      await pool.query(`DELETE FROM "AgentMemory" WHERE "orgId" = $1`, [orgId]);

      const afterDeleteChg = await (
        await anonCtx.get("/api/workspace/RELIANCE/changelog", { headers: authHeaders })
      ).json();
      expect(afterDeleteChg.events).toHaveLength(0);

      // 5. Dry-run restore then live transactional restore
      const dryRunReport = await restoreDatabaseBackup({
        pool,
        backupFile: backupPath,
        mode: "upsert",
        dryRun: true,
        orgId,
        encryptionKeyHex,
      });
      expect(dryRunReport.verified).toBe(true);
      expect(dryRunReport.dryRun).toBe(true);
      expect(dryRunReport.tableRowCounts.WorkspaceChangeEvent).toBe(1);

      const restoreReport = await restoreDatabaseBackup({
        pool,
        backupFile: backupPath,
        mode: "upsert",
        orgId,
        encryptionKeyHex,
      });
      expect(restoreReport.verified).toBe(true);
      expect(restoreReport.dryRun).toBe(false);
      expect(restoreReport.tableRowCounts.WorkspaceChangeEvent).toBe(1);
      expect(restoreReport.tableRowCounts.AgentMemory).toBe(1);

      // 6. Verify restored records are immediately live & SHA-256 verified through HTTP APIs
      const restoredChg = await (
        await anonCtx.get("/api/workspace/RELIANCE/changelog", { headers: authHeaders })
      ).json();
      expect(restoredChg.events).toHaveLength(1);
      expect(restoredChg.events[0].title).toBe("E2E Backup & Restore Provenance Record");
      expect(restoredChg.chainVerification.isValid).toBe(true);

      const restoredMem = await (
        await anonCtx.get("/api/agent/memory?ticker=RELIANCE", { headers: authHeaders })
      ).json();
      expect(
        restoredMem.memories.some((m: { key: string }) => m.key === "e2e_backup_guard")
      ).toBe(true);
    } finally {
      // Clean up temporary E2E org and temp backup files
      await pool.query(`DELETE FROM "Organization" WHERE "id" = $1`, [orgId]).catch(() => {});
      await pool.end();
      await fs.rm(tmpDir, { recursive: true, force: true });
      await anonCtx.dispose();
    }
  });
});

