/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const path = require("path");

/**
 * electron-builder excludes `node_modules` from `extraResources` by default and
 * struggles with pnpm symlinks. This hook copies `desktop/app-bundle/node_modules`
 * into `<resources>/app-bundle/node_modules` with symlinks dereferenced, and
 * fails the build if the Next.js server entry is missing.
 */
exports.default = async function afterPack(context) {
  const resourcesDir =
    context.electronPlatformName === "darwin"
      ? path.join(
          context.appOutDir,
          `${context.packager.appInfo.productFilename}.app`,
          "Contents",
          "Resources",
        )
      : path.join(context.appOutDir, "resources");

  const srcNodeModules = path.join(__dirname, "app-bundle", "node_modules");
  const destBundle = path.join(resourcesDir, "app-bundle");
  const destNodeModules = path.join(destBundle, "node_modules");

  if (fs.existsSync(srcNodeModules) && !fs.existsSync(destNodeModules)) {
    console.log(`[afterPack] Copying dereferenced node_modules -> ${destNodeModules}`);
    fs.cpSync(srcNodeModules, destNodeModules, {
      recursive: true,
      dereference: true,
    });
  }

  const standaloneEntry = path.join(destBundle, "server.js");
  const nextBinEntry = path.join(destBundle, "node_modules", "next", "dist", "bin", "next");

  if (!fs.existsSync(standaloneEntry) && !fs.existsSync(nextBinEntry)) {
    throw new Error(
      `[afterPack] Missing Next.js server entry in ${destBundle} (expected server.js or node_modules/next/dist/bin/next)`,
    );
  }
  console.log(`[afterPack] Verified Next.js server entry in ${destBundle}`);
};
