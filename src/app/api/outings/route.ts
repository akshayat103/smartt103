import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { outingSchema } from "@/lib/validation";
import { COMMITTEE_AND_UP } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("outings")
    .select(
      "*, organizer:users!outings_organizer_id_fkey(id, full_name, email), outing_inventory(id, required_quantity, assigned_quantity, checked_out_quantity, returned_quantity, status, item:inventory_items(id, name, available_quantity))"
    )
    .order("start_date", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ outings: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: COMMITTEE_AND_UP });
  if (auth.error) return auth.error;

  const body = await request.json();
  const parsed = outingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (input.end_date < input.start_date) {
    return NextResponse.json(
      { error: "End date must be on or after start date" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: outing, error } = await admin
    .from("outings")
    .insert({
      ...input,
      organizer_id: auth.ctx.user.id,
      created_by: auth.ctx.user.id,
    })
    .select("*")
    .single();

  if (error || !outing) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create outing" },
      { status: 500 }
    );
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "outing.create",
    entityType: "outing",
    entityId: outing.id,
    newValues: { name: outing.name, start_date: outing.start_date },
  });

  return NextResponse.json({ outing }, { status: 201 });
}
