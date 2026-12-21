import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAuditLog } from "@/lib/audit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "wishlist.commit" });
  if (auth.error) return auth.error;

  const { id: wishlistItemId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const commitmentId = body.commitment_id ? String(body.commitment_id) : null;

  const admin = createAdminClient();
  const { data: item, error: itemErr } = await admin
    .from("wishlist_items")
    .select("*")
    .eq("id", wishlistItemId)
    .single();

  if (itemErr || !item) {
    return NextResponse.json({ error: "Wishlist item not found" }, { status: 404 });
  }

  let commitmentQuery = admin
    .from("wishlist_commitments")
    .select("*")
    .eq("wishlist_item_id", wishlistItemId)
    .eq("user_id", auth.ctx.user.id)
    .eq("status", "committed")
    .order("created_at", { ascending: false })
    .limit(1);

  if (commitmentId) {
    commitmentQuery = admin
      .from("wishlist_commitments")
      .select("*")
      .eq("id", commitmentId)
      .eq("wishlist_item_id", wishlistItemId)
      .eq("user_id", auth.ctx.user.id)
      .eq("status", "committed")
      .limit(1);
  }

  const { data: commitRows } = await commitmentQuery;
  const commitment = commitRows?.[0];

  if (!commitment) {
    return NextResponse.json(
      { error: "Please commit to buying this item first." },
      { status: 400 }
    );
  }

  const buyerLabel = commitment.notes?.trim() || "Anonymous";
  const qty = Math.max(1, commitment.quantity_committed || item.quantity_needed || 1);

  const { data: invItem, error: invErr } = await admin
    .from("inventory_items")
    .insert({
      name: item.item_name,
      description: item.description ?? null,
      category_id: item.category_id ?? null,
      tracking_mode: "quantity",
      quantity_owned: qty,
      available_quantity: qty,
      condition: "new",
      purchase_price: item.estimated_price ?? 0,
      owner_type: "troop",
      notes: `Purchased from Troop Wishlist by ${buyerLabel}`,
      created_by: auth.ctx.user.id,
    })
    .select("*")
    .single();

  if (invErr || !invItem) {
    return NextResponse.json(
      { error: invErr?.message ?? "Failed to add item to inventory" },
      { status: 500 }
    );
  }

  await admin.from("inventory_transactions").insert({
    item_id: invItem.id,
    transaction_type: "initial_stock",
    quantity_delta: qty,
    performed_by: auth.ctx.user.id,
    notes: `Purchased from Troop Wishlist by ${buyerLabel}`,
  });

  await admin
    .from("wishlist_commitments")
    .update({ status: "purchased" })
    .eq("id", commitment.id);

  await admin.from("wishlist_items").delete().eq("id", wishlistItemId);

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "wishlist.bought_to_inventory",
    entityType: "inventory_item",
    entityId: invItem.id,
    newValues: {
      item_name: invItem.name,
      quantity: qty,
      buyer: buyerLabel,
    },
  });

  return NextResponse.json({
    ok: true,
    inventoryItem: invItem,
    message: `Thank you${buyerLabel !== "Anonymous" ? `, ${buyerLabel}` : ""} for buying ${qty}x ${item.item_name} for the troop! It has been added to Troop Inventory.`,
  });
}
