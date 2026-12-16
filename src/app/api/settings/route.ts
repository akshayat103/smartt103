import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;
  return NextResponse.json({ user: auth.ctx.user });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const body = await request.json();
  const admin = createAdminClient();

  const updates: Record<string, unknown> = {};
  if (typeof body.full_name === "string" && body.full_name.trim()) {
    updates.full_name = body.full_name.trim();
  }
  if (typeof body.phone === "string") {
    updates.phone = body.phone.trim() || null;
  }
  if (body.notification_preferences) {
    updates.notification_preferences = body.notification_preferences;
  }
  if (body.dashboard_preferences) {
    updates.dashboard_preferences = body.dashboard_preferences;
  }

  const { data, error } = await admin
    .from("users")
    .update(updates)
    .eq("id", auth.ctx.user.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ user: data });
}
