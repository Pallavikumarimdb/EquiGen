import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import {
  getPgDataDir,
  getResourcesDir,
  isDesktopRuntime,
} from "./runtime";

/**
 * Database connection string for Web/Server Postgres mode.
 *
 * SECURITY: There is no hardcoded credential fallback. Resolution stays lazy so
 * `next build` (which imports this module without a runtime environment) still succeeds.
 */
function databaseUrl(): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error(
      "[db] DATABASE_URL is not set. The application will not guess a database. " +
        "Set it in your environment (see .env.example).",
    );
  }
  return raw.replace("sslmode=require", "sslmode=verify-full");
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
  pglite?: PGlite;
  desktopDbInitPromise?: Promise<void>;
};

function createPrismaClient(): PrismaClient {
  if (isDesktopRuntime()) {
    let pglite = globalForPrisma.pglite;
    if (!pglite) {
      const pgDir = getPgDataDir();
      fs.mkdirSync(pgDir, { recursive: true });
      pglite = new PGlite(pgDir);
      globalForPrisma.pglite = pglite;
    }
    const adapter = new PrismaPGlite(pglite);
    return new PrismaClient({ adapter });
  }

  let pool = globalForPrisma.pgPool;
  if (!pool) {
    const parsedMax = Number.parseInt(process.env.PG_POOL_MAX || "10", 10);
    const poolMax = Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 10;
    pool = new Pool({
      connectionString: databaseUrl(),
      max: poolMax,
      idleTimeoutMillis: 60000,
      connectionTimeoutMillis: 10000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    });
    pool.setMaxListeners(50);
    pool.on("error", (err) => {
      console.warn("[PG Pool] Client connection drop handled:", err.message);
    });
    if (process.env.NODE_ENV !== "production") {
      globalForPrisma.pgPool = pool;
    }
  }

  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

function getPrismaClient(): PrismaClient {
  const existingPrisma = globalForPrisma.prisma as
    | (PrismaClient & {
        agentMemory?: unknown;
        workspaceChangeEvent?: unknown;
      })
    | undefined;

  if (
    existingPrisma &&
    typeof existingPrisma.agentMemory === "object" &&
    typeof existingPrisma.workspaceChangeEvent === "object"
  ) {
    return existingPrisma;
  }

  const client = createPrismaClient();
  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = client;
  }
  return client;
}

// Lazy proxy ensures PGlite / Postgres Pool are never opened at module import time
// (e.g. during `next build` static page collection).
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

function resolveBaselineMigrationSql(): string {
  const candidates = [
    path.join(process.cwd(), "prisma", "migrations", "20261112000000_production_baseline", "migration.sql"),
    path.join(getResourcesDir(), "prisma", "migrations", "20261112000000_production_baseline", "migration.sql"),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(
      `[db] Baseline migration SQL not found. Checked: ${candidates.join(", ")}`,
    );
  }
  return fs.readFileSync(found, "utf8");
}

/**
 * Ensures the embedded PGlite database has the full Prisma schema applied and
 * the local single-user Organization + Analyst account seeded.
 * No-op in Web mode.
 */
export async function ensureDesktopDatabaseReady(): Promise<void> {
  if (!isDesktopRuntime()) return;

  if (globalForPrisma.desktopDbInitPromise) {
    return globalForPrisma.desktopDbInitPromise;
  }

  globalForPrisma.desktopDbInitPromise = (async () => {
    // Trigger lazy Prisma/PGlite creation if not yet initialized
    void prisma.organization;
    const pglite = globalForPrisma.pglite;
    if (!pglite) return;

    await pglite.waitReady;

    const check = await pglite.query<{ tbl: string | null }>(
      `SELECT to_regclass('public."Organization"') AS tbl;`,
    );

    if (!check.rows[0]?.tbl) {
      const sql = resolveBaselineMigrationSql();
      await pglite.exec(sql);
      console.log("[db] Applied baseline PostgreSQL schema to local PGlite.");
    }
  })().catch((err) => {
    globalForPrisma.desktopDbInitPromise = undefined;
    throw err;
  });

  return globalForPrisma.desktopDbInitPromise;
}
