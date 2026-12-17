"use client";

import React, { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { StatCard } from "@/components/ui";

interface ReportData {
  inventorySummary: {
    totalItems: number;
    totalOwned: number;
    totalAvailable: number;
    byCategory: Record<string, { owned: number; available: number; items: number }>;
    byCondition: Record<string, number>;
  };
  borrowings: Array<{ id: string; status: string }>;
  damageReports: Array<{ id: string; report_type: string; resolution_status: string }>;
  outings: Array<{ id: string; name: string; status: string }>;
  wishlist: Array<{ id: string; status: string }>;
  purchases: Array<{ id: string; purchase_amount: number; status: string }>;
  donations: Array<{ id: string; amount: number | null; donation_type: string }>;
}

export default function ReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/reports")
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) {
          setError(
            r.status === 403
              ? "Access denied. Reports are restricted to Super Admins, Troop Admins, and Scoutmasters."
              : json.error || "Failed to load reports"
          );
          return;
        }
        setData(json);
      })
      .catch(() => setError("Failed to load reports"));
  }, []);

  if (error) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-rose-600">
        {error}
      </div>
    );
  }

  if (!data || !data.inventorySummary) {
    return <div className="text-sm text-slate-500">Loading reports...</div>;
  }

  const totalDonations = data.donations.reduce((s, d) => s + Number(d.amount ?? 0), 0);
  const totalPurchases = data.purchases
    .filter((p) => p.status === "approved" || p.status === "converted")
    .reduce((s, p) => s + Number(p.purchase_amount ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Reports & Analytics</h2>
          <p className="text-sm text-slate-500">
            Troop inventory, utilization, borrowing, wishlist, and donation analytics.
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <a
            href="/api/reports?type=inventory&format=csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Inventory CSV
          </a>
          <a
            href="/api/reports?type=borrowing&format=csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Borrowing CSV
          </a>
          <a
            href="/api/reports?type=donations&format=csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Donations CSV
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Equipment Units"
          value={data.inventorySummary.totalOwned}
          subtext={`${data.inventorySummary.totalAvailable} currently available`}
        />
        <StatCard
          label="Borrowing Records"
          value={data.borrowings.length}
          subtext={`${data.borrowings.filter((b) => b.status === "overdue").length} overdue`}
        />
        <StatCard
          label="Damage / Loss Reports"
          value={data.damageReports.length}
          subtext={`${data.damageReports.filter((d) => d.resolution_status === "open").length} open`}
        />
        <StatCard
          label="Approved Purchases & Donations"
          value={`$${(totalPurchases + totalDonations).toFixed(2)}`}
          subtext={`$${totalDonations.toFixed(2)} donations • $${totalPurchases.toFixed(2)} purchases`}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-semibold text-slate-900 mb-3">Inventory by Category</h3>
          <div className="divide-y divide-slate-100 text-sm">
            {Object.entries(data.inventorySummary.byCategory).map(([cat, stats]) => (
              <div key={cat} className="flex items-center justify-between py-2">
                <span className="font-medium text-slate-800">{cat}</span>
                <span className="text-slate-600">
                  {stats.available} avail / {stats.owned} owned ({stats.items} types)
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-semibold text-slate-900 mb-3">Equipment Condition Breakdown</h3>
          <div className="divide-y divide-slate-100 text-sm">
            {Object.entries(data.inventorySummary.byCondition).map(([cond, count]) => (
              <div key={cond} className="flex items-center justify-between py-2">
                <span className="capitalize font-medium text-slate-800">
                  {cond.replace("_", " ")}
                </span>
                <span className="font-semibold text-slate-900">{count} item type(s)</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
