import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createNotification } from "@/lib/audit";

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
  const today = new Date().toISOString().slice(0, 10);

  const { data: overdue } = await admin
    .from("borrowing_records")
    .select("id, borrower_id, borrower_name, expected_return_date, item:inventory_items(name)")
    .eq("status", "active")
    .lt("expected_return_date", today);

  let notified = 0;
  for (const rec of overdue ?? []) {
    await admin
      .from("borrowing_records")
      .update({
        status: "overdue",
        late_reminder_sent_at: new Date().toISOString(),
      })
      .eq("id", rec.id);

    if (rec.borrower_id) {
      const itemName = (rec.item as { name?: string } | null)?.name ?? "Troop Equipment";
      await createNotification({
        userId: rec.borrower_id,
        type: "overdue_equipment",
        title: "Overdue Equipment Reminder",
        message: `${itemName} was due on ${rec.expected_return_date}. Please return it to the Quartermaster.`,
        link: "/borrowing",
      });
      notified++;
    }
  }

  await admin
    .from("scheduled_jobs")
    .update({
      last_run_at: new Date().toISOString(),
      last_status: "success",
      last_result: { overdueFound: (overdue ?? []).length, notified },
    })
    .eq("job_type", "overdue_reminders");

  return NextResponse.json({
    ok: true,
    overdueFound: (overdue ?? []).length,
    notified,
  });
}
