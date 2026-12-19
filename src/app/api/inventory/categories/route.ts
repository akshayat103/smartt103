import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES } from "@/lib/rbac";

export async function GET() {
  const auth = await requireApiAuth({ permission: "inventory.view" });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("inventory_categories")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const list = data ?? [];
  if (!list.some((c) => c.name.toLowerCase() === "other")) {
    const { data: otherCat } = await admin
      .from("inventory_categories")
      .upsert(
        {
          name: "Other",
          slug: "other",
          description: "Miscellaneous troop equipment",
          is_custom: false,
          sort_order: 999,
        },
        { onConflict: "slug" }
      )
      .select("*")
      .single();
    if (otherCat) list.push(otherCat);
  }

  return NextResponse.json({ categories: list });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const name = String(body.name ?? "").trim();
  if (name.length < 2) {
    return NextResponse.json({ error: "Category name required" }, { status: 400 });
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("inventory_categories")
    .insert({
      name,
      slug: `${slug}-${Date.now().toString(36)}`,
      description: body.description ?? null,
      parent_id: body.parent_id ?? null,
      is_custom: true,
      created_by: auth.ctx.user.id,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ category: data }, { status: 201 });
}
