import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { inventoryItemSchema } from "@/lib/validation";
import { LEADERSHIP_ROLES } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";

export async function GET(request: Request) {
  const auth = await requireApiAuth({ permission: "inventory.view" });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() || "";
  const categoryId = searchParams.get("categoryId") || "";
  const condition = searchParams.get("condition") || "";

  const admin = createAdminClient();
  let query = admin
    .from("inventory_items")
    .select("*, category:inventory_categories(*), units:inventory_item_units(*)")
    .order("name", { ascending: true });

  if (search) {
    query = query.or(`name.ilike.%${search}%,brand.ilike.%${search}%,model.ilike.%${search}%`);
  }
  if (categoryId) {
    query = query.eq("category_id", categoryId);
  }
  if (condition) {
    query = query.eq("condition", condition);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ items: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const parsed = inventoryItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const availableQty =
    input.available_quantity !== undefined
      ? Math.min(input.available_quantity, input.quantity_owned)
      : input.quantity_owned;

  const admin = createAdminClient();
  const { data: item, error } = await admin
    .from("inventory_items")
    .insert({
      ...input,
      available_quantity: availableQty,
      created_by: auth.ctx.user.id,
    })
    .select("*")
    .single();

  if (error || !item) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create item" },
      { status: 500 }
    );
  }

  // If individual tracking mode, create individual unit rows automatically
  if (input.tracking_mode === "individual" && input.quantity_owned > 0) {
    const units = Array.from({ length: input.quantity_owned }, (_, idx) => ({
      item_id: item.id,
      unit_label: `${input.name.split(" ")[0]} #${idx + 1}`,
      condition: input.condition,
      status: "available" as const,
      storage_location: input.storage_location ?? null,
    }));
    await admin.from("inventory_item_units").insert(units);
  }

  await admin.from("inventory_transactions").insert({
    item_id: item.id,
    transaction_type: "initial_stock",
    quantity_delta: input.quantity_owned,
    performed_by: auth.ctx.user.id,
    notes: "Initial inventory creation",
  });

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "inventory.create",
    entityType: "inventory_item",
    entityId: item.id,
    newValues: { name: item.name, quantity_owned: item.quantity_owned },
  });

  return NextResponse.json({ item }, { status: 201 });
}
