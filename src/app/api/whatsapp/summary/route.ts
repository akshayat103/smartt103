import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateWhatsAppSummary } from "@/lib/whatsapp";
import { ADMIN_ROLES, hasAnyRole } from "@/lib/rbac";

export async function GET() {
  const auth = await requireApiAuth({ permission: "whatsapp.view" });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const isLeader = hasAnyRole(auth.ctx.roles, ["super_admin", "troop_admin", "scoutmaster"]);

  const [{ data: summaries }, { data: messages }] = await Promise.all([
    admin
      .from("whatsapp_summaries")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20),
    isLeader
      ? admin
          .from("whatsapp_messages")
          .select("id, direction, sender_name, sender_phone, body, delivery_status, message_timestamp")
          .order("message_timestamp", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
  ]);

  return NextResponse.json({
    summaries: summaries ?? [],
    messages: messages ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({
    roles: [...ADMIN_ROLES, "scoutmaster"],
  });
  if (auth.error) return auth.error;

  const body = await request.json();
  try {
    const result = await generateWhatsAppSummary({
      summaryType: body.summaryType === "weekly" ? "weekly" : "daily",
      triggerType: "on_demand",
      format: body.format ?? "structured",
      recipientPhone: body.recipientPhone ?? null,
      createdBy: auth.ctx.user.id,
      connectionId: body.connectionId ?? null,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Summary failed" },
      { status: 500 }
    );
  }
}
