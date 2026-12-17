import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES } from "@/lib/rbac";
import { roleNameEnum } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const [{ data: users }, { data: userRoles }, { data: invitations }, { data: roles }] =
    await Promise.all([
      admin
        .from("users")
        .select("*")
        .order("created_at", { ascending: false }),
      admin
        .from("user_roles")
        .select("user_id, role:roles(id, name, display_name)"),
      admin
        .from("user_invitations")
        .select("*")
        .order("created_at", { ascending: false }),
      admin.from("roles").select("*").order("hierarchy_level", { ascending: false }),
    ]);

  const rolesByUser = new Map<string, Array<{ role: unknown }>>();
  for (const ur of userRoles ?? []) {
    const list = rolesByUser.get(ur.user_id) ?? [];
    list.push({ role: ur.role });
    rolesByUser.set(ur.user_id, list);
  }

  const enrichedUsers = (users ?? []).map((u) => {
    const prefs = (u.dashboard_preferences ?? {}) as Record<string, unknown>;
    return {
      ...u,
      admin_label: typeof prefs.admin_label === "string" ? prefs.admin_label : "",
      user_roles: rolesByUser.get(u.id) ?? [],
    };
  });

  return NextResponse.json({
    users: enrichedUsers,
    invitations: invitations ?? [],
    roles: roles ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const email = String(body.email ?? "").trim().toLowerCase();
  const parsedRole = roleNameEnum.safeParse(body.role_name ?? "parent");

  if (!email || !email.includes("@") || !parsedRole.success) {
    return NextResponse.json(
      { error: "Valid email and role_name required" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: invite, error } = await admin
    .from("user_invitations")
    .insert({
      email,
      role_name: parsedRole.data,
      invited_by: auth.ctx.user.id,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "admin.user.invite",
    entityType: "user_invitation",
    entityId: invite.id,
    newValues: { email, role_name: parsedRole.data },
  });

  return NextResponse.json({ invitation: invite }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const userId = String(body.user_id ?? "");
  if (!userId) {
    return NextResponse.json({ error: "user_id required" }, { status: 400 });
  }

  const admin = createAdminClient();

  if (body.status && ["pending", "active", "suspended"].includes(body.status)) {
    await admin
      .from("users")
      .update({
        status: body.status,
        approved_by: body.status === "active" ? auth.ctx.user.id : null,
        approved_at: body.status === "active" ? new Date().toISOString() : null,
      })
      .eq("id", userId);
  }

  if (typeof body.admin_label === "string") {
    const { data: current } = await admin
      .from("users")
      .select("dashboard_preferences")
      .eq("id", userId)
      .single();
    const prefs = ((current?.dashboard_preferences as Record<string, unknown>) ?? {});
    await admin
      .from("users")
      .update({
        dashboard_preferences: {
          ...prefs,
          admin_label: body.admin_label.trim(),
        },
      })
      .eq("id", userId);
  }

  if (Array.isArray(body.roles)) {
    const validRoles = body.roles.filter(
      (r: string) => roleNameEnum.safeParse(r).success
    );
    const { data: roleRows } = await admin
      .from("roles")
      .select("id, name")
      .in("name", validRoles);

    await admin.from("user_roles").delete().eq("user_id", userId);
    if (roleRows && roleRows.length > 0) {
      await admin.from("user_roles").insert(
        roleRows.map((r) => ({
          user_id: userId,
          role_id: r.id,
          assigned_by: auth.ctx.user.id,
        }))
      );
    }
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "admin.user.update",
    entityType: "user",
    entityId: userId,
    newValues: body,
  });

  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("user_id") ?? "";
  if (!userId) {
    return NextResponse.json({ error: "user_id required" }, { status: 400 });
  }
  if (userId === auth.ctx.user.id) {
    return NextResponse.json(
      { error: "Cannot delete your own account" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("users")
    .select("email, full_name")
    .eq("id", userId)
    .single();

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "admin.user.decline",
    entityType: "user",
    entityId: userId,
    oldValues: target ?? undefined,
  });

  return NextResponse.json({ success: true });
}
