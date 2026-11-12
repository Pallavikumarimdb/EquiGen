import "dotenv/config";
import {
  createDatabaseBackup,
  redactDatabaseUrl,
  resolveBackupDatabaseUrl,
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

  if (typeof args.verify === "string") {
    const { bundle, encrypted, bundleFileSha256 } = await verifyDatabaseBackup(
      args.verify
    );
    console.log(
      JSON.stringify(
        {
          status: "verified",
          file: args.verify,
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

  const targetUrl = resolveBackupDatabaseUrl();
  console.log(`[db:backup] Connecting to ${redactDatabaseUrl(targetUrl)}...`);

  const encrypt = Boolean(args.encrypt);
  const orgId = typeof args["org-id"] === "string" ? args["org-id"] : undefined;
  const outputFile = typeof args.out === "string" ? args.out : undefined;
  const outputDir = typeof args.dir === "string" ? args.dir : undefined;
  const keepLast =
    typeof args.keep === "string" ? Number.parseInt(args.keep, 10) : 14;

  const result = await createDatabaseBackup({
    orgId,
    encrypt,
    outputFile,
    outputDir,
    keepLast: Number.isFinite(keepLast) ? keepLast : 14,
  });

  console.log(
    JSON.stringify(
      {
        status: "backup_created",
        backupPath: result.backupPath,
        manifestPath: result.manifestPath,
        scope: result.manifest.scope,
        orgId: result.manifest.orgId,
        encrypted: result.manifest.encrypted,
        bytes: result.manifest.bytes,
        totalRows: result.manifest.totalRows,
        payloadSha256: result.manifest.payloadSha256,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(
    "[db:backup] Failed:",
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});

