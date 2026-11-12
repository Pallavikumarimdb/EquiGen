import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Resolves the direct (unpooled) PostgreSQL connection string for Prisma CLI
 * operations (`migrate deploy`, `migrate status`, `db push`).
 *
 * Neon's `-pooler` PgBouncer endpoint can reject or stall DDL/advisory-lock
 * commands, so if `DIRECT_URL` is not explicitly set we automatically derive
 * the direct host when `DATABASE_URL` points at a Neon pooler endpoint.
 */
function resolveCliDatabaseUrl(): string | undefined {
  const direct = process.env["DIRECT_URL"]?.trim();
  if (direct) return direct;

  const raw = process.env["DATABASE_URL"]?.trim();
  if (!raw) return undefined;

  try {
    const parsed = new URL(raw);
    if (parsed.hostname.includes("-pooler.")) {
      parsed.hostname = parsed.hostname.replace("-pooler.", ".");
      parsed.searchParams.delete("channel_binding");
      return parsed.toString();
    }
  } catch {
    // Non-URL connection strings are returned untouched.
  }

  return raw;
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: resolveCliDatabaseUrl(),
  },
});
