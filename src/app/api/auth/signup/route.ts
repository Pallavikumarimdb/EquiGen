import { NextRequest, NextResponse } from "next/server";
import { ensureDesktopDatabaseReady, prisma } from "@/lib/db";
import { signJWT } from "@/lib/utils/jwt";
import { hashPassword } from "@/lib/utils/password";
import { isDesktopRuntime } from "@/lib/runtime";
import { authenticateWithCloud, syncCloudIdentityToLocalDb } from "@/lib/auth/cloud-auth";

export async function POST(req: NextRequest) {
  try {
    await ensureDesktopDatabaseReady();
    const { name, email, password, role, orgName, sebiRegNo } = await req.json();

    if (!name || !email || !password || !role || !orgName) {
      return NextResponse.json(
        { message: "Missing required fields (name, email, password, role, orgName)." },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    // Normalise the org name before lookup. Previously only `.trim()` was applied, so
    // "Default Organization " missed the existence check and created a second org —
    // a trivial way to sidestep the tenant-isolation guard below.
    const cleanOrgName = orgName.trim().replace(/\s+/g, " ");

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return NextResponse.json(
        { message: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    // Validate password strength
    if (typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { message: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    // Validate role.
    //
    // SECURITY: `role` came straight from the request body and `admin` was honoured
    // for any org with zero users. Several routes treat `role === "admin"` as a
    // cross-tenant superuser (see /api/approve), so self-selecting `admin` on a
    // freshly created org was privilege escalation. A public signup may only ever
    // create an `analyst` or a `reviewer`; `admin` is granted solely to the first
    // user of an org the caller is creating themselves.
    const allowedRoles = ["analyst", "reviewer"];
    const requestedRole = (role as string).toLowerCase();
    if (!allowedRoles.includes(requestedRole)) {
      return NextResponse.json(
        { message: "Invalid role specified. Valid roles: analyst, reviewer." },
        { status: 400 }
      );
    }

    // 0. Desktop runtime: register account on centralized cloud DB (financial data stays local).
    if (isDesktopRuntime()) {
      const cloudRes = await authenticateWithCloud("/api/auth/signup", {
        name: cleanName,
        email: cleanEmail,
        password,
        role: requestedRole,
        orgName: cleanOrgName,
        sebiRegNo,
      });

      if (!cloudRes.ok) {
        return NextResponse.json(
          { message: cloudRes.offline ? "Internet connection required to create an EquiGen account." : cloudRes.message },
          { status: cloudRes.status },
        );
      }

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
        message: "Account created successfully.",
        user: {
          id: localUser.id,
          name: localUser.name,
          email: localUser.email,
          role: localUser.role,
          orgName: localUser.org?.name || cloudRes.user.orgName,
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

    // 1. Verify if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (existingUser) {
      return NextResponse.json(
        { message: "Email is already registered." },
        { status: 400 }
      );
    }

    // 2. Validate SEBI registration number if reviewer role is selected
    if (requestedRole === "reviewer" && (!sebiRegNo || !/^INH[0-9]{9}$/.test(sebiRegNo.trim()))) {
      return NextResponse.json(
        { message: "Invalid SEBI Research Analyst registration number. Must follow the format: INHXXXXXXXXX (e.g. INH123456789)." },
        { status: 400 }
      );
    }

    // 3. Find or create the organization (prevent tenant hijacking)
    let org = await prisma.organization.findFirst({
      where: { name: cleanOrgName },
      include: { _count: { select: { users: true } } },
    });

    let assignedRole = requestedRole;

    if (org) {
      // An org that already has users must not be joined by a stranger.
      //
      // SECURITY: the check previously carried an `org.id !== "default-org"` exemption,
      // so anyone who signed up naming the default organisation joined the tenant that
      // several routes treat as a wildcard. There is no exemption now.
      if (org._count.users > 0) {
        return NextResponse.json(
          { message: `Organization "${cleanOrgName}" already exists. Please request an invite from your organization administrator or enter a unique organization name.` },
          { status: 409 }
        );
      }
    } else {
      // New organization creation: creator becomes admin of the new organization.
      // This is the ONLY path that grants `admin`, and it is scoped to an org the
      // caller has just created — i.e. an admin of their own tenant.
      org = await prisma.organization.create({
        data: { name: cleanOrgName },
        include: { _count: { select: { users: true } } },
      });
      assignedRole = "admin";
    }

    // 4. Hash the password
    const passwordHash = await hashPassword(password);

    // 5. Create the new user record linked to organization
    const user = await prisma.user.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        passwordHash,
        role: assignedRole,
        sebiRegNo: requestedRole === "reviewer" ? sebiRegNo?.trim() || null : null,
        orgId: org.id,
      },
    });

    // 6. Generate session JWT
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

    // 7. Persist session token in DB
    await prisma.userSession.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    });

    const response = NextResponse.json({
      message: "Signup successful",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        orgId: user.orgId,
        orgName: org.name,
      },
    });

    // 8. Set session cookie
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
    console.error("Signup API error:", error);
    // Never echo the raw error: Prisma errors carry schema/table detail.
    return NextResponse.json(
      { message: "Internal server error." },
      { status: 500 }
    );
  }
}
