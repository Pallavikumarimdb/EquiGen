import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Dashboard from "@/components/Dashboard";
import Landing from "@/components/Landing";
import { verifyJWT } from "@/lib/utils/jwt";
import { ensureDesktopDatabaseReady, prisma } from "@/lib/db";
import { isDesktopRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

/**
 * Public entry point. Anonymous visitors get the marketing landing page,
 * authenticated users are handed straight to the research dashboard.
 * In Desktop mode, ensures local PGlite DB is ready while preserving Sign In / Sign Up.
 */
export default async function Home() {
  if (isDesktopRuntime()) {
    await ensureDesktopDatabaseReady();
  }

  const token = (await cookies()).get("session_token")?.value;
  let session = token ? await verifyJWT(token) : null;

  // Session verification: Ensure session exists in the database and has not expired
  if (session && token) {
    const sessionRow = await prisma.userSession
      .findUnique({
        where: { token },
        select: { expiresAt: true, userId: true },
      })
      .catch(() => null);

    if (!sessionRow || sessionRow.expiresAt.getTime() <= Date.now()) {
      session = null;
    }
  }

  if (!session) {
    if (isDesktopRuntime()) {
      redirect("/signin");
    }
    return <Landing />;
  }

  return (
    <main className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      <Dashboard />
    </main>
  );
}
