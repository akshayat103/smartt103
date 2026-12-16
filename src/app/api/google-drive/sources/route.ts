import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES } from "@/lib/rbac";

export async function GET() {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const [{ data: connections }, { data: sources }, { data: jobs }] =
    await Promise.all([
      admin
        .from("google_drive_connections")
        .select("id, user_id, google_email, scopes, status, last_sync_at, last_error, created_at"),
      admin
        .from("google_drive_sources")
        .select("*")
        .order("created_at", { ascending: false }),
      admin
        .from("google_drive_sync_jobs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(15),
    ]);

  return NextResponse.json({
    connections: connections ?? [],
    sources: sources ?? [],
    jobs: jobs ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("google_drive_sources")
    .upsert(
      {
        connection_id: body.connection_id,
        drive_file_id: body.drive_file_id,
        name: body.name,
        mime_type: body.mime_type,
        source_type: body.source_type,
        web_view_link: body.web_view_link ?? null,
        is_enabled: body.is_enabled !== false,
        allowed_roles: body.allowed_roles ?? [
          "super_admin",
          "troop_admin",
          "scoutmaster",
          "quartermaster",
          "committee_member",
          "parent",
          "scout",
        ],
      },
      { onConflict: "connection_id,drive_file_id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ source: data }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Source id required" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("google_drive_sources")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
