import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("wishlist_items")
    .select("id, item_name")
    .eq("id", id)
    .single();

  if (!existing) {
    return NextResponse.json({ error: "Wishlist item not found" }, { status: 404 });
  }

  const { error } = await admin.from("wishlist_items").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "wishlist.delete",
    entityType: "wishlist_item",
    entityId: id,
    oldValues: { item_name: existing.item_name },
  });

  return NextResponse.json({ ok: true });
}
