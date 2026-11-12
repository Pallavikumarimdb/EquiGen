import "dotenv/config";
import {
  redactDatabaseUrl,
  resolveBackupDatabaseUrl,
  restoreDatabaseBackup,
  verifyDatabaseBackup,
} from "../src/lib/db/backupRestore";

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const backupFile = typeof args.file === "string" ? args.file : "";

  if (!backupFile) {
    console.error(
      "Usage: pnpm db:restore -- --file <path-to-backup> [--mode upsert|replace] [--dry-run] [--verify-only] [--org-id <id>] [--confirm]"
    );
    process.exit(1);
  }

  if (args["verify-only"]) {
    const { bundle, encrypted, bundleFileSha256 } = await verifyDatabaseBackup(
      backupFile
    );
    console.log(
      JSON.stringify(
        {
          status: "verified",
          file: backupFile,
          encrypted,
          scope: bundle.scope,
          orgId: bundle.orgId,
          createdAt: bundle.createdAt,
          tables: bundle.tableOrder.length,
          totalRows: bundle.totalRows,
          payloadSha256: bundle.payloadSha256,
          bundleFileSha256,
        },
        null,
        2
      )
    );
    return;
  }

  const mode = args.mode === "replace" ? "replace" : "upsert";
  const dryRun = Boolean(args["dry-run"]);
  const orgId = typeof args["org-id"] === "string" ? args["org-id"] : undefined;

  if (mode === "replace" && !dryRun && !args.confirm) {
    console.error(
      '[db:restore] Refusing destructive "--mode replace" without "--confirm". Run with "--dry-run" first or pass "--confirm".'
    );
    process.exit(1);
  }

  const targetUrl = resolveBackupDatabaseUrl();
  console.log(
    `[db:restore] Target: ${redactDatabaseUrl(targetUrl)} | mode=${mode} | dryRun=${dryRun}`
  );

  const report = await restoreDatabaseBackup({
    backupFile,
    mode,
    dryRun,
    orgId,
  });

  console.log(JSON.stringify({ status: "restore_complete", ...report }, null, 2));
}

main().catch((err) => {
  console.error(
    "[db:restore] Failed:",
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});

