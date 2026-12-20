import { spawn } from "child_process";
import crypto from "crypto";
import net from "net";
import path from "path";

const root = process.cwd();
const devDataDir = path.join(root, ".desktop-dev-data");
const isWin = process.platform === "win32";
const pnpmBin = isWin ? "pnpm.cmd" : "pnpm";

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        const { port } = addr;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error("Failed to allocate port")));
      }
    });
  });
}

async function waitForServer(url, timeoutMs = 90000) {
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

async function main() {
  const port = await getFreePort();
  const devUrl = `http://127.0.0.1:${port}`;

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

  console.log(`[desktop:start] Starting Next.js dev server in desktop mode on ${devUrl}...`);

  const nextProc = spawn(
    isWin ? `${pnpmBin} exec next dev -H 127.0.0.1 -p ${port}` : pnpmBin,
    isWin ? [] : ["exec", "next", "dev", "-H", "127.0.0.1", "-p", String(port)],
    {
      cwd: root,
      env: sharedEnv,
      stdio: "inherit",
      shell: isWin,
    },
  );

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

  await waitForServer(devUrl, 90000);
  console.log("[desktop:start] Server ready. Launching Electron...");

  electronProc = spawn(
    isWin ? `${pnpmBin} --filter @equigen/desktop dev` : pnpmBin,
    isWin ? [] : ["--filter", "@equigen/desktop", "dev"],
    {
      cwd: root,
      env: {
        ...sharedEnv,
        EQUIGEN_DESKTOP_DEV: "1",
        EQUIGEN_DEV_URL: devUrl,
      },
      stdio: "inherit",
      shell: isWin,
    },
  );

  electronProc.on("exit", (code) => {
    console.log(`[desktop:start] Electron closed (code ${code}). Stopping Next.js...`);
    shutdown(code ?? 0);
  });
}

main().catch((err) => {
  console.error("[desktop:start]", err.message);
  process.exit(1);
});
