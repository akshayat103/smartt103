import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES } from "@/lib/rbac";
import { conditionEnum } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { z } from "zod";

const bulkSchema = z.object({
  action: z.enum(["update_condition", "move_location", "archive"]),
  item_ids: z.array(z.string().uuid()).min(1).max(200),
  condition: conditionEnum.optional(),
  storage_location: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { action, item_ids, condition, storage_location } = parsed.data;
  const admin = createAdminClient();

  if (action === "update_condition") {
    if (!condition) {
      return NextResponse.json(
        { error: "Condition is required for status update" },
        { status: 400 }
      );
    }
    const { error } = await admin
      .from("inventory_items")
      .update({ condition })
      .in("id", item_ids);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  } else if (action === "move_location") {
    const loc = (storage_location ?? "").trim();
    const { error } = await admin
      .from("inventory_items")
      .update({ storage_location: loc || null })
      .in("id", item_ids);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  } else if (action === "archive") {
    const now = new Date().toISOString();
    const { error } = await admin
      .from("inventory_items")
      .update({
        is_archived: true,
        archived_at: now,
        archived_by: auth.ctx.user.id,
        condition: "retired",
        available_quantity: 0,
      })
      .in("id", item_ids);

    if (error) {
      // Fallback if migration 006 hasn't been applied yet
      const { data: existingItems } = await admin
        .from("inventory_items")
        .select("id, notes")
        .in("id", item_ids);
      for (const row of existingItems ?? []) {
        const nextNotes = row.notes?.includes("[ARCHIVED]")
          ? row.notes
          : `[ARCHIVED] ${row.notes ?? ""}`.trim();
        await admin
          .from("inventory_items")
          .update({
            condition: "retired",
            available_quantity: 0,
            notes: nextNotes,
          })
          .eq("id", row.id);
      }
    }
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: `inventory.bulk.${action}`,
    entityType: "inventory_item",
    newValues: { item_ids, condition, storage_location },
  });

  return NextResponse.json({ ok: true, updatedCount: item_ids.length });
}
