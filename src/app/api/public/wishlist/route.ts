import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

const PRIORITY_RANK: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export async function GET() {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("wishlist_items")
    .select(
      "id, item_name, description, quantity_needed, quantity_committed, quantity_purchased, estimated_price, priority, status, product_url"
    )
    .in("status", ["needed", "partially_funded"]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const items = (data ?? []).sort(
    (a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)
  );

  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const body = await request.json();
  const wishlistItemId = String(body.wishlist_item_id ?? "").trim();
  const donorName = String(body.donor_name ?? "").trim() || "Anonymous";
  const donorEmail = String(body.donor_email ?? "").trim() || null;
  const quantity = Math.max(1, Number(body.quantity ?? 1));
  const donationType = body.donation_type === "monetary" ? "monetary" : "equipment";

  const admin = createAdminClient();

  let itemName = String(body.item_description ?? "").trim();
  let estimatedAmount: number | null =
    body.amount != null && body.amount !== "" ? Number(body.amount) : null;

  if (wishlistItemId) {
    const { data: wItem } = await admin
      .from("wishlist_items")
      .select("id, item_name, quantity_needed, quantity_committed, estimated_price")
      .eq("id", wishlistItemId)
      .single();

    if (!wItem) {
      return NextResponse.json({ error: "Wishlist item not found" }, { status: 404 });
    }
    itemName = `${wItem.item_name} (x${quantity})`;
    if (estimatedAmount === null && wItem.estimated_price != null) {
      estimatedAmount = Number(wItem.estimated_price) * quantity;
    }

    await admin
      .from("wishlist_items")
      .update({
        quantity_committed: (wItem.quantity_committed ?? 0) + quantity,
        status:
          (wItem.quantity_committed ?? 0) + quantity >= wItem.quantity_needed
            ? "partially_funded"
            : "needed",
      })
      .eq("id", wItem.id);
  }

  const { data: donation, error } = await admin
    .from("donations")
    .insert({
      donor_name: donorName,
      donor_email: donorEmail,
      donation_type: donationType,
      amount: estimatedAmount,
      item_description: itemName || "Troop Wishlist Donation",
      donation_date: new Date().toISOString().slice(0, 10),
      notes: "Submitted via public Troop Wishlist",
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ donation }, { status: 201 });
}
