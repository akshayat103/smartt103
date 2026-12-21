import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "inventory.view" });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: item, error } = await admin
    .from("inventory_items")
    .select(
      "*, category:inventory_categories(*), units:inventory_item_units(*), transactions:inventory_transactions(*), inspections:equipment_inspections(*)"
    )
    .eq("id", id)
    .single();

  if (error || !item) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }

  return NextResponse.json({ item });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await request.json();
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("inventory_items")
    .select("*")
    .eq("id", id)
    .single();

  if (!existing) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }

  const allowedUpdates: Record<string, unknown> = {};
  const fields = [
    "name",
    "description",
    "category_id",
    "brand",
    "model",
    "quantity_owned",
    "available_quantity",
    "condition",
    "serial_number",
    "purchase_date",
    "purchase_price",
    "vendor",
    "warranty_info",
    "storage_location",
    "photo_urls",
    "receipt_urls",
    "owner_type",
    "owner_name",
    "notes",
    "last_inspected_at",
  ];
  for (const f of fields) {
    if (f in body) allowedUpdates[f] = body[f];
  }

  const { data: updated, error } = await admin
    .from("inventory_items")
    .update(allowedUpdates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "inventory.update",
    entityType: "inventory_item",
    entityId: id,
    oldValues: { condition: existing.condition, quantity_owned: existing.quantity_owned },
    newValues: allowedUpdates,
  });

  return NextResponse.json({ item: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("inventory_items")
    .select("id, name, notes")
    .eq("id", id)
    .single();

  if (!existing) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }

  const { error } = await admin
    .from("inventory_items")
    .update({
      is_archived: true,
      archived_at: new Date().toISOString(),
      archived_by: auth.ctx.user.id,
      condition: "retired",
      available_quantity: 0,
    })
    .eq("id", id);

  if (error) {
    // Fallback if migration 006 hasn't been applied yet
    const nextNotes = existing.notes?.includes("[ARCHIVED]")
      ? existing.notes
      : `[ARCHIVED] ${existing.notes ?? ""}`.trim();
    const { error: fbErr } = await admin
      .from("inventory_items")
      .update({
        condition: "retired",
        available_quantity: 0,
        notes: nextNotes,
      })
      .eq("id", id);
    if (fbErr) {
      return NextResponse.json({ error: fbErr.message }, { status: 500 });
    }
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "inventory.archive",
    entityType: "inventory_item",
    entityId: id,
    oldValues: { name: existing.name },
  });

  return NextResponse.json({ success: true });
}
