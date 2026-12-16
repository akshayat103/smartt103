import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES } from "@/lib/rbac";

export async function GET() {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const { data } = await admin.from("chatbot_config").select("*").limit(1).maybeSingle();
  return NextResponse.json({ config: data ?? null });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("chatbot_config")
    .select("id")
    .limit(1)
    .maybeSingle();

  const payload = {
    assistant_name: body.assistant_name ?? "TroopHub Assistant",
    system_instructions: body.system_instructions,
    answer_style: body.answer_style ?? "concise",
    enabled_sources: body.enabled_sources ?? ["google_drive", "inventory", "outing", "wishlist", "borrowing"],
    allowed_topics: body.allowed_topics ?? [],
    faqs: body.faqs ?? [],
    updated_by: auth.ctx.user.id,
    updated_at: new Date().toISOString(),
  };

  if (existing) {
    const { data, error } = await admin
      .from("chatbot_config")
      .update(payload)
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ config: data });
  }

  const { data, error } = await admin
    .from("chatbot_config")
    .insert(payload)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ config: data });
}
