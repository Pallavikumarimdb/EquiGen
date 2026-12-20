import path from "path";
import { existsSync } from "fs";
import { getResourcesDir } from "@/lib/runtime";

let cachedWorkerPath: string | null = null;

/**
 * tesseract.js v7 resolves its default workerPath from __dirname of the bundled entry.
 * Next.js bundles the library into .next/server, so that default lands on a
 * non-existent .next/worker-script/node/index.js. Resolve the real file from
 * node_modules instead (dev + production + desktop standalone all keep node_modules on disk).
 */
export function resolveTesseractWorkerPath(): string {
  if (cachedWorkerPath) return cachedWorkerPath;

  const candidates = [
    path.join(
      process.cwd(),
      "node_modules",
      "tesseract.js",
      "src",
      "worker-script",
      "node",
      "index.js",
    ),
    path.join(
      getResourcesDir(),
      "node_modules",
      "tesseract.js",
      "src",
      "worker-script",
      "node",
      "index.js",
    ),
  ];

  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      `Tesseract worker script not found at ${candidates[0]} — run "pnpm install" to restore node_modules.`,
    );
  }

  cachedWorkerPath = found;
  return cachedWorkerPath;
}
