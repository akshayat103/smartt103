import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { COMMITTEE_AND_UP } from "@/lib/rbac";

export async function GET(request: Request) {
  const auth = await requireApiAuth({
    roles: COMMITTEE_AND_UP,
  });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const reportType = searchParams.get("type") || "summary";
  const format = searchParams.get("format") || "json";

  const admin = createAdminClient();
  const [
    { data: inventory },
    { data: borrowings },
    { data: damageReports },
    { data: outings },
    { data: wishlist },
    { data: purchases },
    { data: donations },
  ] = await Promise.all([
    admin.from("inventory_items").select("*, category:inventory_categories(name)"),
    admin.from("borrowing_records").select("*, item:inventory_items(name)"),
    admin.from("damage_reports").select("*, item:inventory_items(name)"),
    admin.from("outings").select("id, name, start_date, end_date, status, outing_inventory(required_quantity, returned_quantity, damaged_quantity, missing_quantity)"),
    admin.from("wishlist_items").select("*"),
    admin.from("purchase_submissions").select("*"),
    admin.from("donations").select("*"),
  ]);

  const invList = inventory ?? [];
  const byCategory: Record<string, { owned: number; available: number; items: number }> = {};
  const byCondition: Record<string, number> = {};

  for (const item of invList) {
    const catName = (item.category as { name?: string } | null)?.name ?? "Uncategorized";
    if (!byCategory[catName]) byCategory[catName] = { owned: 0, available: 0, items: 0 };
    byCategory[catName].owned += item.quantity_owned;
    byCategory[catName].available += item.available_quantity;
    byCategory[catName].items += 1;

    byCondition[item.condition] = (byCondition[item.condition] ?? 0) + 1;
  }

  if (format === "csv") {
    let csv = "";
    if (reportType === "inventory") {
      csv = "Name,Category,Owned,Available,Condition,Location,PurchasePrice\n";
      csv += invList
        .map((i) => {
          const cat = (i.category as { name?: string } | null)?.name ?? "";
          return `"${i.name}","${cat}",${i.quantity_owned},${i.available_quantity},"${i.condition}","${i.storage_location ?? ""}",${i.purchase_price ?? ""}`;
        })
        .join("\n");
    } else if (reportType === "borrowing") {
      csv = "Item,Borrower,Direction,Quantity,CheckoutDate,ExpectedReturn,ActualReturn,Status\n";
      csv += (borrowings ?? [])
        .map((b) => {
          const item = (b.item as { name?: string } | null)?.name ?? "";
          return `"${item}","${b.borrower_name}","${b.direction}",${b.quantity},"${b.checkout_date}","${b.expected_return_date}","${b.actual_return_date ?? ""}","${b.status}"`;
        })
        .join("\n");
    } else {
      csv = "Donor,Type,Amount,Date,Notes\n";
      csv += (donations ?? [])
        .map((d) => `"${d.donor_name}","${d.donation_type}",${d.amount ?? 0},"${d.donation_date}","${d.notes ?? ""}"`)
        .join("\n");
    }

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="troophub-${reportType}-report.csv"`,
      },
    });
  }

  return NextResponse.json({
    inventorySummary: {
      totalItems: invList.length,
      totalOwned: invList.reduce((s, i) => s + i.quantity_owned, 0),
      totalAvailable: invList.reduce((s, i) => s + i.available_quantity, 0),
      byCategory,
      byCondition,
    },
    borrowings: borrowings ?? [],
    damageReports: damageReports ?? [],
    outings: outings ?? [],
    wishlist: wishlist ?? [],
    purchases: purchases ?? [],
    donations: donations ?? [],
  });
}
