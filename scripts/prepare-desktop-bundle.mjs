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

if (fs.existsSync(path.join(standaloneDir, "server.js"))) {
  console.log("[prepare-desktop-bundle] Using .next/standalone output...");
  fs.cpSync(standaloneDir, bundleDir, { recursive: true });

  const staticSrc = path.join(nextDir, "static");
  const staticDest = path.join(bundleDir, ".next", "static");
  if (fs.existsSync(staticSrc)) {
    fs.cpSync(staticSrc, staticDest, { recursive: true });
  }
} else {
  console.log(
    "[prepare-desktop-bundle] Using standard .next build + pnpm prod deploy (symlink-free)...",
  );
  execSync(
    `pnpm --filter equigen-equity-research --prod deploy "${bundleDir}" --legacy`,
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

console.log(`[prepare-desktop-bundle] Prepared desktop/app-bundle at ${bundleDir}`);
