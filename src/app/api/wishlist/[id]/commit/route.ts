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

  const displayName = String(body.donor_name ?? "").trim() || "Anonymous";

  const { data: commitment, error } = await admin
    .from("wishlist_commitments")
    .insert({
      wishlist_item_id: wishlistItemId,
      user_id: auth.ctx.user.id,
      quantity_committed: quantity,
      notes: displayName,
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
      message: `${displayName} committed to purchase ${quantity}x ${item.item_name}.`,
      link: "/wishlist",
    });
  }

  return NextResponse.json({ commitment }, { status: 201 });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "wishlist.commit" });
  if (auth.error) return auth.error;

  const { id: wishlistItemId } = await context.params;
  const { searchParams } = new URL(request.url);
  const commitmentId = searchParams.get("commitmentId");

  const admin = createAdminClient();
  let query = admin
    .from("wishlist_commitments")
    .select("*")
    .eq("wishlist_item_id", wishlistItemId)
    .eq("user_id", auth.ctx.user.id)
    .eq("status", "committed")
    .order("created_at", { ascending: false })
    .limit(1);

  if (commitmentId) {
    query = admin
      .from("wishlist_commitments")
      .select("*")
      .eq("id", commitmentId)
      .eq("wishlist_item_id", wishlistItemId)
      .eq("user_id", auth.ctx.user.id)
      .eq("status", "committed")
      .limit(1);
  }

  const { data: rows } = await query;
  const commitment = rows?.[0];
  if (!commitment) {
    return NextResponse.json(
      { error: "No active commitment found to undo." },
      { status: 404 }
    );
  }

  const { error: delErr } = await admin
    .from("wishlist_commitments")
    .delete()
    .eq("id", commitment.id);

  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 500 });
  }

  const { data: item } = await admin
    .from("wishlist_items")
    .select("id, quantity_needed, quantity_committed")
    .eq("id", wishlistItemId)
    .single();

  if (item) {
    const nextCommitted = Math.max(
      0,
      (item.quantity_committed ?? 0) - commitment.quantity_committed
    );
    await admin
      .from("wishlist_items")
      .update({
        quantity_committed: nextCommitted,
        status:
          nextCommitted === 0
            ? "needed"
            : nextCommitted >= item.quantity_needed
            ? "partially_funded"
            : "needed",
      })
      .eq("id", wishlistItemId);
  }

  return NextResponse.json({ ok: true });
}
