import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);

  const [
    { data: items },
    { data: outings },
    { data: borrowings },
    { data: wishlist },
    { data: purchases },
    { data: donations },
    { data: notifications },
    { data: driveConn },
    { data: waConn },
    { data: activity },
  ] = await Promise.all([
    admin.from("inventory_items").select("*"),
    admin
      .from("outings")
      .select("id, name, outing_type, start_date, end_date, location, status")
      .gte("end_date", today)
      .neq("status", "cancelled")
      .order("start_date", { ascending: true })
      .limit(5),
    admin
      .from("borrowing_records")
      .select("id, borrower_name, expected_return_date, status, quantity, inventory_items(name)")
      .in("status", ["active", "overdue"])
      .order("expected_return_date", { ascending: true }),
    admin
      .from("wishlist_items")
      .select("id, item_name, quantity_needed, quantity_purchased, estimated_price, priority, status")
      .in("status", ["needed", "partially_funded"])
      .limit(20),
    admin
      .from("purchase_submissions")
      .select("id, item_name, purchase_amount, status, created_at")
      .order("created_at", { ascending: false })
      .limit(5),
    admin
      .from("donations")
      .select("id, donor_name, donation_type, amount, donation_date")
      .order("donation_date", { ascending: false })
      .limit(5),
    admin
      .from("notifications")
      .select("id, title, message, type, is_read, created_at, link")
      .eq("user_id", auth.ctx.user.id)
      .order("created_at", { ascending: false })
      .limit(6),
    admin
      .from("google_drive_connections")
      .select("status, last_sync_at, last_error, google_email")
      .limit(1)
      .maybeSingle(),
    admin
      .from("whatsapp_connections")
      .select("status, display_phone_number, last_summary_sent_at, summary_frequency")
      .limit(1)
      .maybeSingle(),
    admin
      .from("audit_logs")
      .select("id, action, entity_type, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const invList = (items ?? []).filter(
    (i: { is_archived?: boolean | null; notes?: string | null }) =>
      !i.is_archived && !(i.notes ?? "").includes("[ARCHIVED]")
  );
  const totalOwned = invList.reduce((acc, i) => acc + (i.quantity_owned ?? 0), 0);
  const totalAvailable = invList.reduce((acc, i) => acc + (i.available_quantity ?? 0), 0);
  const damagedCount = invList.filter((i) =>
    ["needs_repair", "damaged"].includes(i.condition)
  ).length;

  const borrowList = borrowings ?? [];
  const overdueItems = borrowList.filter(
    (b) => b.status === "overdue" || b.expected_return_date < today
  );

  return NextResponse.json({
    user: auth.ctx.user,
    summary: {
      totalItemTypes: invList.length,
      totalOwned,
      totalAvailable,
      damagedCount,
      currentlyBorrowedCount: borrowList.length,
      overdueCount: overdueItems.length,
      upcomingOutingsCount: (outings ?? []).length,
      openWishlistCount: (wishlist ?? []).length,
    },
    upcomingOutings: outings ?? [],
    borrowedEquipment: borrowList.slice(0, 6),
    overdueEquipment: overdueItems.slice(0, 6),
    wishlistItems: wishlist ?? [],
    recentPurchases: purchases ?? [],
    recentDonations: donations ?? [],
    notifications: notifications ?? [],
    driveStatus: driveConn ?? null,
    whatsappStatus: waConn ?? null,
    recentActivity: activity ?? [],
  });
}
