import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { COMMITTEE_AND_UP } from "@/lib/rbac";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: outing, error } = await admin
    .from("outings")
    .select(
      `*,
      organizer:users!outings_organizer_id_fkey(id, full_name, email),
      participants:outing_participants(*),
      equipment:outing_inventory(
        *,
        item:inventory_items(id, name, brand, model, quantity_owned, available_quantity, storage_location),
        unit:inventory_item_units(id, unit_label, condition, status),
        responsible_user:users!outing_inventory_responsible_user_id_fkey(id, full_name, email)
      )`
    )
    .eq("id", id)
    .single();

  if (error || !outing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  return NextResponse.json({ outing });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ roles: COMMITTEE_AND_UP });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await request.json();
  const admin = createAdminClient();

  const allowed: Record<string, unknown> = {};
  for (const key of [
    "name",
    "outing_type",
    "description",
    "start_date",
    "end_date",
    "location",
    "patrol_count",
    "expected_attendance",
    "notes",
    "status",
  ]) {
    if (key in body) allowed[key] = body[key];
  }

  const { data, error } = await admin
    .from("outings")
    .update(allowed)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ outing: data });
}
