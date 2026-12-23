import { NextRequest, NextResponse } from "next/server";
import { ensureDesktopDatabaseReady, prisma } from "@/lib/db";
import { signJWT } from "@/lib/utils/jwt";
import { comparePassword } from "@/lib/utils/password";
import { rateLimit } from "@/lib/utils/rate-limit";
import { isDesktopRuntime } from "@/lib/runtime";
import { authenticateWithCloud, syncCloudIdentityToLocalDb } from "@/lib/auth/cloud-auth";

export async function POST(req: NextRequest) {
  try {
    await ensureDesktopDatabaseReady();
    const { email, password } = await req.json();

    if (!email || !password) {
      return NextResponse.json(
        { message: "Missing email or password." },
        { status: 400 }
      );
    }

    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    // SECURITY: there was no rate limit and no lockout, so this endpoint was a free
    // oracle for credential stuffing. Two buckets: a coarse one per client address to
    // stop volume, and a tight one per account so a single account cannot be sprayed
    // from a botnet.
    const perIp = rateLimit(`signin:ip:${req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"}`, 20, 15 * 60_000);
    if (!perIp.allowed) {
      return NextResponse.json(
        { message: "Too many sign-in attempts. Try again later." },
        { status: 429, headers: { "Retry-After": String(Math.ceil(perIp.retryAfterMs / 1000)) } }
      );
    }

    const perAccount = rateLimit(`signin:acct:${cleanEmail}`, 8, 15 * 60_000);
    if (!perAccount.allowed) {
      return NextResponse.json(
        { message: "Too many sign-in attempts for this account. Try again later." },
        { status: 429, headers: { "Retry-After": String(Math.ceil(perAccount.retryAfterMs / 1000)) } }
      );
    }

    // 0. Desktop runtime: authenticate against centralized cloud DB first so
    //    accounts work seamlessly across Web & Desktop (financial data stays local).
    if (isDesktopRuntime()) {
      const cloudRes = await authenticateWithCloud("/api/auth/signin", {
        email: cleanEmail,
        password,
      });

      if (cloudRes.ok) {
        const localUser = await syncCloudIdentityToLocalDb(cloudRes.user, password);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const token = await signJWT(
          {
            userId: localUser.id,
            orgId: localUser.orgId || cloudRes.user.orgId,
            email: localUser.email,
            role: localUser.role,
            name: localUser.name,
            sebiRegNo: localUser.sebiRegNo ?? null,
          },
          expiresAt
        );
        const response = NextResponse.json({
          message: "Signed in successfully.",
          user: {
            id: localUser.id,
            name: localUser.name,
            email: localUser.email,
            role: localUser.role,
            orgName: localUser.org?.name || cloudRes.user.orgName,
            sebiRegNo: localUser.sebiRegNo,
          },
        });
        response.cookies.set("session_token", token, {
          httpOnly: true,
          secure: false,
          sameSite: "lax",
          expires: expiresAt,
          path: "/",
        });
        return response;
      }

      if (!cloudRes.offline) {
        return NextResponse.json({ message: cloudRes.message }, { status: cloudRes.status });
      }
      // If offline, fall through to cached local PGlite user verification below.
    }

    // 1. Fetch user by email
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { org: true },
    });

    if (!user) {
      return NextResponse.json(
        { message: "Invalid email or password." },
        { status: 401 }
      );
    }

    // 2. Validate password hash
    const isMatch = await comparePassword(password, user.passwordHash);
    if (!isMatch) {
      return NextResponse.json(
        { message: "Invalid email or password." },
        { status: 401 }
      );
    }

    // 3. Generate session JWT
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days expiration
    const token = await signJWT(
      {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        orgId: user.orgId,
        sebiRegNo: user.sebiRegNo,
      },
      expiresAt
    );

    // 4. Save session token in the database
    await prisma.userSession.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    });

    const response = NextResponse.json({
      message: "Signin successful",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        orgId: user.orgId,
        orgName: user.org.name,
      },
    });

    // 5. Set cookie
    response.cookies.set({
      name: "session_token",
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      expires: expiresAt,
      path: "/",
    });

    return response;
  } catch (error: unknown) {
    console.error("Signin API error:", error);
    // SECURITY: the raw error was returned to the caller. Prisma errors on a failed
    // lookup can carry connection-string fragments and column/constraint names.
    return NextResponse.json({ message: "Internal server error." }, { status: 500 });
  }
}
