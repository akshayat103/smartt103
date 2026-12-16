import { NextResponse } from "next/server";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";
import { hasAnyRole, hasPermission } from "./rbac";
import type { RoleName, UserProfile } from "./types";

export interface AuthContext {
  user: UserProfile;
  roles: RoleName[];
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const supabase = await createClient();
  const {
    data: { user: authUser },
    error,
  } = await supabase.auth.getUser();

  if (error || !authUser) {
    return null;
  }

  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("users")
    .select("*")
    .eq("id", authUser.id)
    .single();

  if (profileError || !profile) {
    console.error("[getAuthContext] users lookup failed:", {
      authUserId: authUser.id,
      authEmail: authUser.email,
      error: profileError?.message,
      code: profileError?.code,
    });
    return null;
  }

  const { data: roleRows } = await admin
    .from("user_roles")
    .select("roles(name)")
    .eq("user_id", authUser.id);

  const roles: RoleName[] = (roleRows ?? [])
    .map((r: unknown) => {
      const row = r as { roles?: { name?: string } | { name?: string }[] | null };
      if (Array.isArray(row.roles)) return row.roles[0]?.name as RoleName | undefined;
      return row.roles?.name as RoleName | undefined;
    })
    .filter((r): r is RoleName => Boolean(r));

  return {
    user: {
      ...profile,
      roles,
    } as UserProfile,
    roles,
  };
}

export async function requireApiAuth(options?: {
  roles?: RoleName[];
  permission?: string;
}): Promise<
  { ctx: AuthContext; error?: never } | { ctx?: never; error: NextResponse }
> {
  const ctx = await getAuthContext();
  if (!ctx) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  if (ctx.user.status !== "active") {
    return {
      error: NextResponse.json(
        { error: "Account is pending approval or suspended" },
        { status: 403 }
      ),
    };
  }

  if (options?.roles && !hasAnyRole(ctx.roles, options.roles)) {
    return {
      error: NextResponse.json(
        { error: "Forbidden: insufficient role" },
        { status: 403 }
      ),
    };
  }

  if (options?.permission && !hasPermission(ctx.roles, options.permission)) {
    return {
      error: NextResponse.json(
        { error: `Forbidden: missing permission ${options.permission}` },
        { status: 403 }
      ),
    };
  }

  return { ctx };
}
