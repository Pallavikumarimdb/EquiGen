import { app, BrowserWindow, Menu, shell, dialog } from "electron";
import { spawn, type ChildProcess } from "child_process";
import net from "net";
import path from "path";
import fs from "fs";
import { loadOrCreateDesktopSecrets } from "./secrets";

let mainWindow: BrowserWindow | null = null;
let nextServerProcess: ChildProcess | null = null;

const PREFERRED_PORT = 41735;

function tryPort(port: number): Promise<number | null> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on("error", () => resolve(null));
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      const resolvedPort = address && typeof address === "object" ? address.port : null;
      server.close(() => resolve(resolvedPort));
    });
  });
}

async function getFreePort(): Promise<number> {
  const preferred = await tryPort(PREFERRED_PORT);
  if (preferred) return preferred;
  const fallback = await tryPort(0);
  if (!fallback) throw new Error("Failed to allocate localhost port");
  return fallback;
}

async function waitForHealth(baseUrl: string, timeoutMs = 60000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for EquiGen local server at ${baseUrl}`);
}

async function startLocalNextServer(userDataDir: string): Promise<string> {
  if (process.env.EQUIGEN_DESKTOP_DEV === "1") {
    const devUrl = process.env.EQUIGEN_DEV_URL || "http://127.0.0.1:3000";
    await waitForHealth(devUrl);
    return devUrl;
  }

  const bundleRoot = path.join(process.resourcesPath, "app-bundle");
  const standaloneEntry = path.join(bundleRoot, "server.js");
  const nextBinEntry = path.join(bundleRoot, "node_modules", "next", "dist", "bin", "next");

  const port = await getFreePort();
  let spawnArgs: string[];
  if (fs.existsSync(standaloneEntry)) {
    spawnArgs = [standaloneEntry];
  } else if (fs.existsSync(nextBinEntry)) {
    spawnArgs = [nextBinEntry, "start", "-H", "127.0.0.1", "-p", String(port)];
  } else {
    throw new Error(
      `Bundled Next.js server not found in ${bundleRoot} (expected server.js or next CLI).`,
    );
  }

  const secrets = loadOrCreateDesktopSecrets(userDataDir);

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    EQUIGEN_RUNTIME: "desktop",
    NEXT_PUBLIC_EQUIGEN_RUNTIME: "desktop",
    EQUIGEN_DATA_DIR: userDataDir,
    EQUIGEN_RESOURCES_DIR: bundleRoot,
    ENCRYPTION_KEY: secrets.ENCRYPTION_KEY,
    JWT_SECRET: secrets.JWT_SECRET,
    INTERNAL_API_SECRET: secrets.INTERNAL_API_SECRET,
  };

  nextServerProcess = spawn(process.execPath, spawnArgs, {
    cwd: bundleRoot,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  nextServerProcess.stdout?.on("data", (chunk) => {
    console.log(`[next-server] ${String(chunk).trimEnd()}`);
  });
  nextServerProcess.stderr?.on("data", (chunk) => {
    console.error(`[next-server] ${String(chunk).trimEnd()}`);
  });
  nextServerProcess.on("exit", (code) => {
    console.log(`[next-server] exited with code ${code}`);
    nextServerProcess = null;
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  await waitForHealth(baseUrl);
  return baseUrl;
}

function createWindow(targetUrl: string): void {
  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(null);
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    title: "EquiGen — Local Equity Research",
    backgroundColor: "#F6F4EE",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  void mainWindow.loadURL(targetUrl);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const userDataDir = app.getPath("userData");
      const targetUrl = await startLocalNextServer(userDataDir);
      createWindow(targetUrl);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      dialog.showErrorBox("EquiGen Desktop Failed to Start", message);
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0 && mainWindow === null) {
      // Re-open only if server is still alive
      if (process.env.EQUIGEN_DESKTOP_DEV === "1") {
        createWindow(process.env.EQUIGEN_DEV_URL || "http://127.0.0.1:3000");
      }
    }
  });

  app.on("before-quit", () => {
    if (nextServerProcess && !nextServerProcess.killed) {
      nextServerProcess.kill("SIGTERM");
      nextServerProcess = null;
    }
  });
}
