import { spawn } from "child_process";
import crypto from "crypto";
import path from "path";

const root = process.cwd();
const devDataDir = path.join(root, ".desktop-dev-data");
const devUrl = "http://127.0.0.1:3000";

const sharedEnv = {
  ...process.env,
  EQUIGEN_RUNTIME: "desktop",
  NEXT_PUBLIC_EQUIGEN_RUNTIME: "desktop",
  EQUIGEN_DATA_DIR: process.env.EQUIGEN_DATA_DIR || devDataDir,
  ENCRYPTION_KEY:
    process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString("hex"),
  JWT_SECRET:
    process.env.JWT_SECRET || crypto.randomBytes(48).toString("base64"),
  INTERNAL_API_SECRET:
    process.env.INTERNAL_API_SECRET || crypto.randomBytes(32).toString("hex"),
};

console.log("[desktop:start] Starting Next.js dev server in desktop mode...");

const nextProc = spawn("pnpm", ["exec", "next", "dev", "-H", "127.0.0.1", "-p", "3000"], {
  cwd: root,
  env: sharedEnv,
  stdio: "inherit",
  shell: process.platform === "win32",
});

let electronProc = null;

function shutdown(code = 0) {
  if (electronProc && !electronProc.killed) {
    electronProc.kill("SIGTERM");
  }
  if (nextProc && !nextProc.killed) {
    nextProc.kill("SIGTERM");
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

nextProc.on("exit", (code) => {
  if (!electronProc) {
    console.error(`[desktop:start] Next.js dev server exited early with code ${code}`);
    process.exit(code ?? 1);
  }
});

async function waitForServer(url, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}/api/health`);
}

waitForServer(devUrl)
  .then(() => {
    console.log("[desktop:start] Server ready. Launching Electron...");
    electronProc = spawn("pnpm", ["--filter", "@equigen/desktop", "dev"], {
      cwd: root,
      env: {
        ...sharedEnv,
        EQUIGEN_DESKTOP_DEV: "1",
        EQUIGEN_DEV_URL: devUrl,
      },
      stdio: "inherit",
      shell: process.platform === "win32",
    });

    electronProc.on("exit", (code) => {
      console.log(`[desktop:start] Electron closed (code ${code}). Stopping Next.js...`);
      shutdown(code ?? 0);
    });
  })
  .catch((err) => {
    console.error("[desktop:start]", err.message);
    shutdown(1);
  });
