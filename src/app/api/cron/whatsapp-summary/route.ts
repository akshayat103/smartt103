import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateWhatsAppSummary } from "@/lib/whatsapp";

function verifyCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const authHeader = request.headers.get("authorization");
  return authHeader === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: conns } = await admin
    .from("whatsapp_connections")
    .select("*")
    .eq("status", "connected")
    .eq("summary_enabled", true);

  const dispatched = [];
  for (const conn of conns ?? []) {
    try {
      const res = await generateWhatsAppSummary({
        summaryType: conn.summary_frequency === "weekly" ? "weekly" : "daily",
        triggerType: "scheduled",
        format: conn.summary_format ?? "structured",
        recipientPhone: conn.summary_recipient,
        connectionId: conn.id,
      });
      await admin
        .from("whatsapp_connections")
        .update({ last_summary_sent_at: new Date().toISOString() })
        .eq("id", conn.id);
      dispatched.push({ connectionId: conn.id, ...res });
    } catch (err) {
      dispatched.push({
        connectionId: conn.id,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  await admin
    .from("scheduled_jobs")
    .update({
      last_run_at: new Date().toISOString(),
      last_status: "success",
      last_result: { dispatched },
    })
    .eq("job_type", "whatsapp_summary");

  return NextResponse.json({ ok: true, dispatched });
}
