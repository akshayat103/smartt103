import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const body = await request.json();
  const action = body.action as "assign" | "checkout" | "return";
  const admin = createAdminClient();

  if (action === "assign") {
    const { data, error } = await admin.rpc("assign_outing_equipment", {
      p_outing_id: outingId,
      p_item_id: body.item_id,
      p_unit_id: body.unit_id ?? null,
      p_quantity: Number(body.quantity ?? 1),
      p_actor_id: auth.ctx.user.id,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "outing.equipment.assign",
      entityType: "outing_inventory",
      entityId: String(data),
      newValues: body,
    });
    return NextResponse.json({ outingInventoryId: data }, { status: 201 });
  }

  if (action === "checkout") {
    const { error } = await admin.rpc("checkout_outing_equipment", {
      p_outing_inventory_id: body.outing_inventory_id,
      p_actor_id: auth.ctx.user.id,
      p_responsible_user_id: body.responsible_user_id ?? auth.ctx.user.id,
      p_condition: body.condition ?? "good",
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "outing.equipment.checkout",
      entityType: "outing_inventory",
      entityId: body.outing_inventory_id,
    });
    return NextResponse.json({ success: true });
  }

  if (action === "return") {
    const { error } = await admin.rpc("return_outing_equipment", {
      p_outing_inventory_id: body.outing_inventory_id,
      p_actor_id: auth.ctx.user.id,
      p_returned_qty: Number(body.returned_qty ?? 0),
      p_damaged_qty: Number(body.damaged_qty ?? 0),
      p_missing_qty: Number(body.missing_qty ?? 0),
      p_condition: body.condition ?? "good",
      p_notes: body.notes ?? null,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "outing.equipment.return",
      entityType: "outing_inventory",
      entityId: body.outing_inventory_id,
      newValues: body,
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
