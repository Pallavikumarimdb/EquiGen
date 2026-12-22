import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const root = process.cwd();
const nextDir = path.join(root, ".next");
const standaloneDir = path.join(nextDir, "standalone");
const bundleDir = path.join(root, "desktop", "app-bundle");

if (!fs.existsSync(nextDir)) {
  console.error(
    "[prepare-desktop-bundle] .next directory not found. Run `NEXT_PUBLIC_EQUIGEN_RUNTIME=desktop pnpm run build` first.",
  );
  process.exit(1);
}

fs.rmSync(bundleDir, { recursive: true, force: true });
fs.mkdirSync(bundleDir, { recursive: true });

function findRootDotPrisma(rootDir) {
  const direct = path.join(rootDir, "node_modules", ".prisma");
  if (fs.existsSync(direct)) return direct;
  const pnpmDir = path.join(rootDir, "node_modules", ".pnpm");
  if (fs.existsSync(pnpmDir)) {
    for (const entry of fs.readdirSync(pnpmDir)) {
      if (entry.startsWith("@prisma+client")) {
        const candidate = path.join(pnpmDir, entry, "node_modules", ".prisma");
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

function hoistDotPnpm(nmDir) {
  const dotPnpm = path.join(nmDir, ".pnpm");
  if (!fs.existsSync(dotPnpm)) return;
  for (const storeEntry of fs.readdirSync(dotPnpm, { withFileTypes: true })) {
    if (!storeEntry.isDirectory()) continue;
    const innerNm = path.join(dotPnpm, storeEntry.name, "node_modules");
    if (!fs.existsSync(innerNm)) continue;
    for (const pkg of fs.readdirSync(innerNm, { withFileTypes: true })) {
      if (pkg.name.startsWith("@")) {
        const scopeSrc = path.join(innerNm, pkg.name);
        const scopeDest = path.join(nmDir, pkg.name);
        fs.mkdirSync(scopeDest, { recursive: true });
        for (const sub of fs.readdirSync(scopeSrc, { withFileTypes: true })) {
          const destPkg = path.join(scopeDest, sub.name);
          if (!fs.existsSync(destPkg)) {
            fs.cpSync(path.join(scopeSrc, sub.name), destPkg, {
              recursive: true,
              dereference: true,
            });
          }
        }
      } else {
        const destPkg = path.join(nmDir, pkg.name);
        if (!fs.existsSync(destPkg)) {
          fs.cpSync(path.join(innerNm, pkg.name), destPkg, {
            recursive: true,
            dereference: true,
          });
        }
      }
    }
  }
  fs.rmSync(dotPnpm, { recursive: true, force: true });
}

if (fs.existsSync(path.join(standaloneDir, "server.js"))) {
  console.log("[prepare-desktop-bundle] Using .next/standalone output...");
  fs.cpSync(standaloneDir, bundleDir, { recursive: true, dereference: true });
  hoistDotPnpm(path.join(bundleDir, "node_modules"));

  const staticSrc = path.join(nextDir, "static");
  const staticDest = path.join(bundleDir, ".next", "static");
  if (fs.existsSync(staticSrc)) {
    fs.cpSync(staticSrc, staticDest, { recursive: true });
  }

  // Ensure PGlite WASM/data assets are present even if standalone output file tracing omitted them
  const pgliteSrc = path.join(root, "node_modules", "@electric-sql", "pglite", "dist");
  const pgliteDest = path.join(bundleDir, "node_modules", "@electric-sql", "pglite", "dist");
  if (fs.existsSync(pgliteSrc) && !fs.existsSync(path.join(pgliteDest, "pglite.data"))) {
    fs.mkdirSync(pgliteDest, { recursive: true });
    fs.cpSync(pgliteSrc, pgliteDest, { recursive: true, dereference: true });
  }

  // Prune Linux-Lambda-only or type-only packages if traced into standalone
  const nmDir = path.join(bundleDir, "node_modules");
  for (const rel of ["@sparticuz", "@types", "prisma", "@prisma/engines", "@prisma/studio-core", "@prisma/dev"]) {
    fs.rmSync(path.join(nmDir, rel), { recursive: true, force: true });
  }
} else {
  console.log(
    "[prepare-desktop-bundle] Using standard .next build + pnpm prod deploy (symlink-free)...",
  );
  execSync(
    `pnpm --filter equigen-equity-research --prod deploy "${bundleDir}" --legacy --config.node-linker=hoisted`,
    { stdio: "inherit", cwd: root },
  );

  // Copy .next (excluding .next/cache)
  const destNext = path.join(bundleDir, ".next");
  fs.mkdirSync(destNext, { recursive: true });
  for (const entry of fs.readdirSync(nextDir)) {
    if (entry === "cache" || entry === "standalone") continue;
    fs.cpSync(path.join(nextDir, entry), path.join(destNext, entry), {
      recursive: true,
    });
  }

  // Ensure generated Prisma Client (.prisma) is present in app-bundle/node_modules
  const rootDotPrisma = findRootDotPrisma(root);
  if (rootDotPrisma) {
    fs.cpSync(rootDotPrisma, path.join(bundleDir, "node_modules", ".prisma"), {
      recursive: true,
      dereference: true,
    });
  }

  // Remove non-runtime repo directories copied by pnpm deploy to keep the installer lean
  for (const devDir of [".github", ".vscode", "desktop", "tests", "docs", "sample-models", "example-doc", "src"]) {
    fs.rmSync(path.join(bundleDir, devDir), { recursive: true, force: true });
  }

  // Prune build-only / CLI-only / Linux-Lambda-only packages from app-bundle/node_modules
  // (Desktop uses `next start` with prebuilt `.next` and `pglite-prisma-adapter`).
  const nmDir = path.join(bundleDir, "node_modules");
  const pruneDirs = [
    "@sparticuz",
    "prisma",
    "@prisma/engines",
    "@prisma/studio-core",
    "@prisma/dev",
    "lucide-react",
    "effect",
    "@types",
  ];
  for (const rel of pruneDirs) {
    fs.rmSync(path.join(nmDir, rel), { recursive: true, force: true });
  }
}

// Copy public/ -> desktop/app-bundle/public
const publicSrc = path.join(root, "public");
const publicDest = path.join(bundleDir, "public");
if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, publicDest, { recursive: true });
}

// Copy prisma/migrations -> desktop/app-bundle/prisma/migrations
const migrationsSrc = path.join(root, "prisma", "migrations");
const migrationsDest = path.join(bundleDir, "prisma", "migrations");
if (fs.existsSync(migrationsSrc)) {
  fs.cpSync(migrationsSrc, migrationsDest, { recursive: true });
}

// Copy eng.traineddata for offline Tesseract OCR
const trainedDataSrc = path.join(root, "eng.traineddata");
if (fs.existsSync(trainedDataSrc)) {
  fs.copyFileSync(trainedDataSrc, path.join(bundleDir, "eng.traineddata"));
}

// Security guard: never ship any .env files or local API keys in the desktop bundle.
// Desktop users bring their own LLM and Financial Dataset keys via Settings -> BYOK.
function stripEnvFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue;
      stripEnvFiles(fullPath);
    } else if (/^\.env(\.|$)/i.test(entry.name) && entry.name !== ".env.example") {
      fs.rmSync(fullPath, { force: true });
      console.log(`[prepare-desktop-bundle] Stripped ${path.relative(bundleDir, fullPath)} (BYOK-only policy)`);
    }
  }
}
stripEnvFiles(bundleDir);

// Also ensure .prisma is present in standalone mode
const standaloneDotPrisma = findRootDotPrisma(root);
if (standaloneDotPrisma && !fs.existsSync(path.join(bundleDir, "node_modules", ".prisma"))) {
  fs.cpSync(standaloneDotPrisma, path.join(bundleDir, "node_modules", ".prisma"), {
    recursive: true,
    dereference: true,
  });
}

console.log(`[prepare-desktop-bundle] Prepared desktop/app-bundle at ${bundleDir}`);

// Pack app-bundle into a single .zip archive so Windows NSIS installs 1 file (~10s)
// instead of 40,000+ loose files (~8-10m), and avoids tar hardlink permission errors on Windows.
const archivePath = path.join(root, "desktop", "app-bundle.zip");
fs.rmSync(archivePath, { force: true });
console.log("[prepare-desktop-bundle] Creating desktop/app-bundle.zip...");
if (process.platform === "win32") {
  execSync(`tar -a -cf "${archivePath}" -C "${bundleDir}" .`, { stdio: "inherit", cwd: root });
} else {
  execSync(`zip -r -q "${archivePath}" .`, { stdio: "inherit", cwd: bundleDir });
}
console.log(`[prepare-desktop-bundle] Created ${archivePath}`);
