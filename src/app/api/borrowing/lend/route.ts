import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";
import { z } from "zod";

const lendSchema = z.object({
  item_id: z.string().uuid(),
  borrower_name: z.string().min(1).max(160),
  quantity: z.number().int().min(1).max(1000),
  checkout_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expected_return_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(1000).optional().nullable(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const parsed = lendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (input.expected_return_date < input.checkout_date) {
    return NextResponse.json(
      { error: "Expected return date must be on or after checkout date" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: item, error: itemErr } = await admin
    .from("inventory_items")
    .select("*")
    .eq("id", input.item_id)
    .single();

  if (
    itemErr ||
    !item ||
    (item as { is_archived?: boolean | null }).is_archived ||
    (item.notes ?? "").includes("[ARCHIVED]")
  ) {
    return NextResponse.json({ error: "Item not found or archived" }, { status: 404 });
  }

  if (item.available_quantity < input.quantity) {
    return NextResponse.json(
      { error: `Only ${item.available_quantity} unit(s) available to lend.` },
      { status: 409 }
    );
  }

  const { data: record, error: recErr } = await admin
    .from("borrowing_records")
    .insert({
      borrower_name: input.borrower_name.trim(),
      direction: "troop_to_user",
      item_id: item.id,
      quantity: input.quantity,
      checkout_date: input.checkout_date,
      expected_return_date: input.expected_return_date,
      checkout_condition: item.condition,
      status: "active",
      checked_out_by: auth.ctx.user.id,
      notes: input.notes ?? null,
    })
    .select("*")
    .single();

  if (recErr || !record) {
    return NextResponse.json(
      { error: recErr?.message ?? "Failed to create lending record" },
      { status: 500 }
    );
  }

  await admin
    .from("inventory_items")
    .update({ available_quantity: item.available_quantity - input.quantity })
    .eq("id", item.id);

  await admin.from("inventory_transactions").insert({
    item_id: item.id,
    transaction_type: "checkout",
    quantity_change: -input.quantity,
    actor_id: auth.ctx.user.id,
    notes: `Lent directly to ${input.borrower_name.trim()}`,
  });

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "borrowing.lend_direct",
    entityType: "borrowing_record",
    entityId: record.id,
    newValues: {
      item_name: item.name,
      borrower_name: input.borrower_name,
      quantity: input.quantity,
    },
  });

  return NextResponse.json({ record }, { status: 201 });
}
