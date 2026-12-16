import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { wishlistItemSchema } from "@/lib/validation";
import { COMMITTEE_AND_UP } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  const auth = await requireApiAuth({ permission: "wishlist.view" });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("wishlist_items")
    .select(
      "*, category:inventory_categories(id, name), commitments:wishlist_commitments(id, user_id, quantity_committed, status, notes, user:users(id, full_name))"
    )
    .order("priority", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ items: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: COMMITTEE_AND_UP });
  if (auth.error) return auth.error;

  const body = await request.json();
  const parsed = wishlistItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: item, error } = await admin
    .from("wishlist_items")
    .insert({
      ...parsed.data,
      product_url: parsed.data.product_url || null,
      requested_by: auth.ctx.user.id,
    })
    .select("*")
    .single();

  if (error || !item) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create wishlist item" },
      { status: 500 }
    );
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "wishlist.create",
    entityType: "wishlist_item",
    entityId: item.id,
    newValues: { item_name: item.item_name },
  });

  return NextResponse.json({ item }, { status: 201 });
}
