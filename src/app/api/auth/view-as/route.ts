import { NextResponse } from "next/server";
import { getAuthContext, VIEW_AS_ROLE_COOKIE } from "@/lib/auth";
import { ALL_ROLES } from "@/lib/rbac";
import type { RoleName } from "@/lib/types";

export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isRealSuperAdmin =
    ctx.user.real_roles?.includes("super_admin") ||
    ctx.roles.includes("super_admin");

  if (!isRealSuperAdmin) {
    return NextResponse.json(
      { error: "Forbidden: Super Admin only" },
      { status: 403 }
    );
  }

  const body = await request.json();
  const role = body.role as RoleName | null | undefined;

  const response = NextResponse.json({ ok: true, role: role ?? null });

  if (!role || role === "super_admin") {
    response.cookies.delete(VIEW_AS_ROLE_COOKIE);
    return response;
  }

  if (!ALL_ROLES.some((r) => r.name === role)) {
    return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  }

  response.cookies.set(VIEW_AS_ROLE_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return response;
}
