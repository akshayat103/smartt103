import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createNotification } from "@/lib/audit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "wishlist.commit" });
  if (auth.error) return auth.error;

  const { id: wishlistItemId } = await context.params;
  const body = await request.json();
  const quantity = Number(body.quantity_committed ?? 1);

  if (!Number.isInteger(quantity) || quantity <= 0) {
    return NextResponse.json({ error: "Invalid quantity" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: item, error: itemErr } = await admin
    .from("wishlist_items")
    .select("*")
    .eq("id", wishlistItemId)
    .single();

  if (itemErr || !item) {
    return NextResponse.json({ error: "Wishlist item not found" }, { status: 404 });
  }

  const remaining =
    item.quantity_needed - Math.max(item.quantity_committed, item.quantity_purchased);

  if (quantity > remaining) {
    return NextResponse.json(
      {
        error: `Only ${Math.max(0, remaining)} unit(s) remain uncommitted on this wishlist item.`,
      },
      { status: 409 }
    );
  }

  const { data: commitment, error } = await admin
    .from("wishlist_commitments")
    .insert({
      wishlist_item_id: wishlistItemId,
      user_id: auth.ctx.user.id,
      quantity_committed: quantity,
      notes: body.notes ?? null,
    })
    .select("*")
    .single();

  if (error || !commitment) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to commit" },
      { status: 500 }
    );
  }

  const newCommitted = item.quantity_committed + quantity;
  await admin
    .from("wishlist_items")
    .update({
      quantity_committed: newCommitted,
      status: newCommitted >= item.quantity_needed ? "partially_funded" : item.status,
    })
    .eq("id", wishlistItemId);

  if (item.requested_by) {
    await createNotification({
      userId: item.requested_by,
      type: "wishlist_commitment",
      title: "Wishlist Item Committed",
      message: `${auth.ctx.user.full_name} committed to purchase ${quantity}x ${item.item_name}.`,
      link: "/wishlist",
    });
  }

  return NextResponse.json({ commitment }, { status: 201 });
}
