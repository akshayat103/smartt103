import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES } from "@/lib/rbac";

export async function GET() {
  const auth = await requireApiAuth({ roles: [...ADMIN_ROLES, "scoutmaster"] });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const { data } = await admin
    .from("whatsapp_connections")
    .select("*")
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ connection: data ?? null });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: [...ADMIN_ROLES, "scoutmaster"] });
  if (auth.error) return auth.error;

  const body = await request.json();
  const admin = createAdminClient();

  const wabaId =
    String(body.waba_id ?? "").trim() ||
    process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ||
    "default-waba";
  const phoneNumberId =
    String(body.phone_number_id ?? "").trim() ||
    process.env.WHATSAPP_PHONE_NUMBER_ID ||
    "default-phone-id";

  const { data, error } = await admin
    .from("whatsapp_connections")
    .upsert(
      {
        waba_id: wabaId,
        phone_number_id: phoneNumberId,
        display_phone_number: body.display_phone_number ?? null,
        business_name: body.business_name ?? "TroopHub WhatsApp",
        summary_enabled: body.summary_enabled !== false,
        summary_frequency: body.summary_frequency ?? "daily",
        summary_time: body.summary_time ?? "19:00",
        summary_timezone: body.summary_timezone ?? "America/Los_Angeles",
        summary_recipient: body.summary_recipient ?? null,
        summary_format: body.summary_format ?? "structured",
        created_by: auth.ctx.user.id,
      },
      { onConflict: "waba_id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ connection: data });
}
