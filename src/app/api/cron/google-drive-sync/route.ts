import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncDriveConnection } from "@/lib/google-drive";
import { syncStructuredTroopKnowledge } from "@/lib/rag";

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
  const { data: connections } = await admin
    .from("google_drive_connections")
    .select("id")
    .eq("status", "connected");

  const results = [];
  for (const conn of connections ?? []) {
    try {
      const res = await syncDriveConnection(conn.id, "scheduled");
      results.push({ connectionId: conn.id, ...res });
    } catch (err) {
      results.push({
        connectionId: conn.id,
        status: "failed",
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  let structuredResult = { indexedDocs: 0 };
  if (process.env.OPENAI_API_KEY) {
    structuredResult = await syncStructuredTroopKnowledge();
  }

  await admin
    .from("scheduled_jobs")
    .update({
      last_run_at: new Date().toISOString(),
      last_status: "success",
      last_result: { driveResults: results, structuredResult },
    })
    .eq("job_type", "google_drive_sync");

  return NextResponse.json({ ok: true, results, structuredResult });
}
