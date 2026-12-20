import { NextResponse } from "next/server";
import { ensureDesktopDatabaseReady } from "@/lib/db";
import { isDesktopRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (isDesktopRuntime()) {
      await ensureDesktopDatabaseReady();
    }
    return NextResponse.json(
      {
        ok: true,
        runtime: isDesktopRuntime() ? "desktop" : "web",
        timestamp: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("[health] Readiness check failed:", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Health check failed",
      },
      { status: 500 },
    );
  }
}
