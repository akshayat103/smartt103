"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Backpack,
  Tent,
  ArrowLeftRight,
  AlertTriangle,
  HeartHandshake,
  Bell,
  Receipt,
} from "lucide-react";
import { Badge, StatCard } from "@/components/ui";
import { hasAnyRole, ADMIN_ROLES, LEADERSHIP_ROLES } from "@/lib/rbac";
import type { RoleName } from "@/lib/types";

interface DashboardData {
  user: { id: string; full_name: string; roles: RoleName[] };
  summary: {
    totalItemTypes: number;
    totalOwned: number;
    totalAvailable: number;
    damagedCount: number;
    currentlyBorrowedCount: number;
    overdueCount: number;
    upcomingOutingsCount: number;
    openWishlistCount: number;
  };
  upcomingOutings: Array<{
    id: string;
    name: string;
    outing_type: string;
    start_date: string;
    end_date: string;
    location: string | null;
    status: string;
  }>;
  borrowedEquipment: Array<{
    id: string;
    borrower_name: string;
    expected_return_date: string;
    status: string;
    quantity: number;
    item?: { name?: string } | null;
  }>;
  overdueEquipment: Array<{
    id: string;
    borrower_name: string;
    expected_return_date: string;
    quantity: number;
    item?: { name?: string } | null;
  }>;
  wishlistItems: Array<{
    id: string;
    item_name: string;
    quantity_needed: number;
    quantity_purchased: number;
    estimated_price: number | null;
    priority: string;
    status: string;
  }>;
  recentPurchases: Array<{
    id: string;
    item_name: string;
    purchase_amount: number;
    status: string;
  }>;
  recentDonations: Array<{
    id: string;
    donor_name: string;
    donation_type: string;
    amount: number | null;
    donation_date: string;
  }>;
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    is_read: boolean;
    created_at: string;
  }>;
  driveStatus: {
    status: string;
    last_sync_at: string | null;
    last_error: string | null;
    google_email: string;
  } | null;
  whatsappStatus: {
    status: string;
    display_phone_number: string | null;
    last_summary_sent_at: string | null;
    summary_frequency: string;
  } | null;
  recentActivity: Array<{
    id: string;
    action: string;
    entity_type: string;
    created_at: string;
  }>;
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => {
        const uRoles: RoleName[] = d?.user?.roles ?? [];
        if (uRoles.length > 0 && uRoles.every((r) => r === "freshman")) {
          router.replace("/new-hire");
          return;
        }
        setData(d);
      })
      .finally(() => setLoading(false));
  }, [router]);

  if (loading) {
    return <div className="text-sm text-slate-500">Loading TroopHub dashboard...</div>;
  }

  if (!data || !data.summary) {
    return <div className="text-sm text-rose-600">Failed to load dashboard.</div>;
  }

  const roles = data.user.roles ?? [];
  const isAdmin = hasAnyRole(roles, ADMIN_ROLES);
  const isLeader = hasAnyRole(roles, LEADERSHIP_ROLES);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Troop Overview</h2>
          <p className="text-sm text-slate-500">
            Real-time status across equipment, outings, wishlist, and troop knowledge.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/borrowing"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Request Equipment
          </Link>
          {isLeader && (
            <Link
              href="/outings"
              className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Plan Outing
            </Link>
          )}
        </div>
      </div>

      {/* Section 1: Inventory, Wishlist & Purchases */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="text-lg font-bold text-slate-900">Inventory, Wishlist &amp; Purchases</h3>
          <Link href="/inventory" className="text-xs font-medium text-emerald-700 hover:underline">
            Go to Inventory →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <StatCard
            label="Troop Inventory"
            value={`${data.summary.totalAvailable} / ${data.summary.totalOwned}`}
            subtext={`${data.summary.totalItemTypes} item types • ${data.summary.damagedCount} need repair`}
            icon={<Backpack className="h-5 w-5" />}
          />
          <StatCard
            label="Open Wishlist Items"
            value={data.summary.openWishlistCount}
            subtext="Needed by the troop"
            icon={<HeartHandshake className="h-5 w-5" />}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Wishlist */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-slate-900">Troop Wishlist</h4>
              <Link href="/wishlist" className="text-xs font-medium text-emerald-700 hover:underline">
                Support troop
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {data.wishlistItems.length === 0 ? (
                <p className="text-sm text-slate-500">Wishlist is empty.</p>
              ) : (
                [...data.wishlistItems]
                  .sort((a, b) => {
                    const rank: Record<string, number> = {
                      urgent: 0,
                      high: 1,
                      medium: 2,
                      low: 3,
                    };
                    return (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9);
                  })
                  .map((w) => (
                    <div
                      key={w.id}
                      title={
                        w.estimated_price != null
                          ? `Estimated Cost: $${Number(w.estimated_price).toFixed(2)}`
                          : "Estimated cost not specified"
                      }
                      className="flex items-center justify-between text-sm rounded-md px-1.5 py-1 hover:bg-slate-50 cursor-default"
                    >
                      <span className="text-slate-800">{w.item_name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">
                          {w.quantity_purchased}/{w.quantity_needed}
                        </span>
                        <Badge
                          variant={
                            w.priority === "urgent"
                              ? "red"
                              : w.priority === "high"
                              ? "amber"
                              : "slate"
                          }
                        >
                          {w.priority}
                        </Badge>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </section>

          {/* Recent Purchases & Donations */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-slate-900 flex items-center gap-2">
                <Receipt className="h-4 w-4 text-emerald-700" />
                Recent Purchases &amp; Donations
              </h4>
              <Link href="/purchases" className="text-xs font-medium text-emerald-700 hover:underline">
                View all
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {data.recentPurchases.map((p) => (
                <div key={p.id} className="flex items-center justify-between text-sm">
                  <span className="text-slate-700">{p.item_name}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">
                      ${Number(p.purchase_amount).toFixed(2)}
                    </span>
                    <Badge variant={p.status === "converted" || p.status === "approved" ? "green" : "amber"}>
                      {p.status}
                    </Badge>
                  </div>
                </div>
              ))}
              {data.recentDonations.map((d) => (
                <div key={d.id} className="flex items-center justify-between text-sm">
                  <span className="text-slate-700">Donation: {d.donor_name}</span>
                  <span className="font-medium text-emerald-700">
                    {d.amount ? `$${Number(d.amount).toFixed(2)}` : d.donation_type}
                  </span>
                </div>
              ))}
              {data.recentPurchases.length === 0 && data.recentDonations.length === 0 && (
                <p className="text-sm text-slate-500">No recent purchases or donations.</p>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Section 2: Outings */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="text-lg font-bold text-slate-900">Outings</h3>
          <Link href="/outings" className="text-xs font-medium text-emerald-700 hover:underline">
            Go to Outings →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <StatCard
            label="Upcoming Outings"
            value={data.summary.upcomingOutingsCount}
            subtext="Planned & active trips"
            icon={<Tent className="h-5 w-5" />}
          />
          <StatCard
            label="Currently Borrowed"
            value={data.summary.currentlyBorrowedCount}
            subtext={`${data.summary.overdueCount} overdue return(s)`}
            icon={<ArrowLeftRight className="h-5 w-5" />}
          />
        </div>

        {/* Overdue Alert Banner */}
        {data.overdueEquipment.length > 0 && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <div className="flex items-center gap-2 text-rose-800 font-semibold text-sm">
              <AlertTriangle className="h-4 w-4" />
              <span>{data.overdueEquipment.length} Overdue Equipment Item(s)</span>
            </div>
            <ul className="mt-2 space-y-1 text-xs text-rose-700">
              {data.overdueEquipment.map((item) => (
                <li key={item.id}>
                  {item.item?.name ?? "Equipment"} (qty {item.quantity}) — borrowed by{" "}
                  <strong>{item.borrower_name}</strong> (due {item.expected_return_date})
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Upcoming Outings */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-slate-900">Upcoming Outings &amp; Campouts</h4>
              <Link href="/outings" className="text-xs font-medium text-emerald-700 hover:underline">
                View all
              </Link>
            </div>
            <div className="mt-4 space-y-3">
              {data.upcomingOutings.length === 0 ? (
                <p className="text-sm text-slate-500">No upcoming outings scheduled.</p>
              ) : (
                data.upcomingOutings.map((o) => (
                  <Link
                    key={o.id}
                    href={`/outings/${o.id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-100 p-3 hover:bg-slate-50"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">{o.name}</p>
                      <p className="text-xs text-slate-500">
                        {o.start_date} to {o.end_date} • {o.location ?? "Location TBD"}
                      </p>
                    </div>
                    <Badge variant="blue">{o.outing_type}</Badge>
                  </Link>
                ))
              )}
            </div>
          </section>

          {/* Borrowed Equipment */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-slate-900">Equipment Currently Borrowed</h4>
              <Link href="/borrowing" className="text-xs font-medium text-emerald-700 hover:underline">
                Manage
              </Link>
            </div>
            <div className="mt-4 space-y-3">
              {data.borrowedEquipment.length === 0 ? (
                <p className="text-sm text-slate-500">No equipment currently borrowed.</p>
              ) : (
                data.borrowedEquipment.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {b.item?.name ?? "Equipment"} (x{b.quantity})
                      </p>
                      <p className="text-xs text-slate-500">
                        Borrower: {b.borrower_name} • Due {b.expected_return_date}
                      </p>
                    </div>
                    <Badge variant={b.status === "overdue" ? "red" : "amber"}>
                      {b.status}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Section 3: Notifications */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="text-lg font-bold text-slate-900">Notifications</h3>
          <Link href="/notifications" className="text-xs font-medium text-emerald-700 hover:underline">
            View all →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-slate-900 flex items-center gap-2">
                <Bell className="h-4 w-4 text-emerald-700" />
                Notifications
              </h4>
              <Link href="/notifications" className="text-xs font-medium text-emerald-700 hover:underline">
                All
              </Link>
            </div>
            <div className="mt-3 space-y-2">
              {data.notifications.length === 0 ? (
                <p className="text-xs text-slate-500">You are all caught up.</p>
              ) : (
                data.notifications.slice(0, 4).map((n) => (
                  <div key={n.id} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                    <p className="font-medium text-slate-900">{n.title}</p>
                    <p className="text-slate-600">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          {isAdmin && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-slate-900">Recent Activity</h4>
                <Link href="/admin" className="text-xs font-medium text-emerald-700 hover:underline">
                  Audit log
                </Link>
              </div>
              <div className="mt-3 space-y-2 text-xs">
                {data.recentActivity.length === 0 ? (
                  <p className="text-slate-500">No recent activity.</p>
                ) : (
                  data.recentActivity.slice(0, 5).map((a) => (
                    <div key={a.id} className="flex justify-between text-slate-600">
                      <span className="font-medium text-slate-800">{a.action}</span>
                      <span>{new Date(a.created_at).toLocaleDateString()}</span>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
