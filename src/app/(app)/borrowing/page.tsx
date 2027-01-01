"use client";

import React, { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui";
import type { InventoryItem } from "@/lib/types";

interface BorrowReq {
  id: string;
  quantity: number;
  direction: string;
  checkout_date: string;
  expected_return_date: string;
  purpose: string | null;
  status: string;
  requester?: { full_name: string; email: string } | null;
  item?: { name: string } | null;
}

interface BorrowRec {
  id: string;
  borrower_name: string;
  direction: string;
  quantity: number;
  checkout_date: string;
  expected_return_date: string;
  actual_return_date: string | null;
  status: string;
  item?: { name: string } | null;
}

export default function BorrowingPage() {
  const [requests, setRequests] = useState<BorrowReq[]>([]);
  const [records, setRecords] = useState<BorrowRec[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [outings, setOutings] = useState<Array<{ id: string; name: string; start_date: string }>>([]);
  const [isQuartermaster, setIsQuartermaster] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    item_id: "",
    quantity: 1,
    direction: "troop_to_user",
    lender_name: "",
    checkout_date: "",
    expected_return_date: "",
    purpose: "",
  });

  async function load() {
    const [bRes, invRes, outRes, meRes] = await Promise.all([
      fetch("/api/borrowing").then((r) => r.json()),
      fetch("/api/inventory").then((r) => r.json()),
      fetch("/api/outings").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
    ]);
    setRequests(bRes.requests ?? []);
    setRecords(bRes.records ?? []);
    setInventory(invRes.items ?? []);
    setOutings(outRes.outings ?? []);
    const roles: string[] = meRes.user?.roles ?? [];
    setIsQuartermaster(roles.includes("quartermaster"));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/borrowing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, quantity: Number(form.quantity) }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to submit request");
      return;
    }
    setShowModal(false);
    load();
  }

  async function handleAction(id: string, action: "approve" | "reject" | "checkout" | "return") {
    const res = await fetch(`/api/borrowing/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Action failed");
      return;
    }
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Equipment Borrowing & Lending</h2>
          <p className="text-sm text-slate-500">
            Request troop gear, prevent double-booking, and track returns.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          New Borrowing Request
        </button>
      </div>

      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}

      {/* Requests */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-semibold text-slate-900 mb-3">Borrowing Requests</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Requester</th>
                <th className="px-3 py-2">Qty</th>
                <th className="px-3 py-2">Dates</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                    No borrowing requests.
                  </td>
                </tr>
              ) : (
                requests.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5 font-medium">{r.item?.name ?? "Item"}</td>
                    <td className="px-3 py-2.5">{r.requester?.full_name ?? "Member"}</td>
                    <td className="px-3 py-2.5">{r.quantity}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">
                      {r.checkout_date} → {r.expected_return_date}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          r.status === "approved" || r.status === "checked_out"
                            ? "green"
                            : r.status === "rejected"
                            ? "red"
                            : "amber"
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 flex gap-2">
                      {isQuartermaster && r.status === "pending" && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleAction(r.id, "approve")}
                            className="text-xs font-medium text-emerald-700 hover:underline"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAction(r.id, "reject")}
                            className="text-xs font-medium text-rose-600 hover:underline"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {isQuartermaster && r.status === "approved" && (
                        <button
                          type="button"
                          onClick={() => handleAction(r.id, "checkout")}
                          className="text-xs font-medium text-sky-700 hover:underline"
                        >
                          Check Out
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active & Historical Borrowing Records */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-semibold text-slate-900 mb-3">Borrowing Records</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Borrower</th>
                <th className="px-3 py-2">Qty</th>
                <th className="px-3 py-2">Due Date</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                    No borrowing records yet.
                  </td>
                </tr>
              ) : (
                records.map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-3 py-2.5 font-medium">{rec.item?.name ?? "Item"}</td>
                    <td className="px-3 py-2.5">{rec.borrower_name}</td>
                    <td className="px-3 py-2.5">{rec.quantity}</td>
                    <td className="px-3 py-2.5 text-xs">{rec.expected_return_date}</td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          rec.status === "returned"
                            ? "green"
                            : rec.status === "overdue"
                            ? "red"
                            : "amber"
                        }
                      >
                        {rec.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      {isQuartermaster && (rec.status === "active" || rec.status === "overdue") && (
                        <button
                          type="button"
                          onClick={() => handleAction(rec.id, "return")}
                          className="text-xs font-medium text-emerald-700 hover:underline"
                        >
                          Mark Returned
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-bold text-slate-900">Request Equipment</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700">Equipment *</label>
              <select
                required
                value={form.item_id}
                onChange={(e) => setForm({ ...form, item_id: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select equipment...</option>
                {inventory
                  .filter((i) => i.available_quantity > 0)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} (Avail: {i.available_quantity})
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Quantity</label>
                <input
                  type="number"
                  min={1}
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Direction</label>
                <select
                  value={form.direction}
                  onChange={(e) => setForm({ ...form, direction: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="troop_to_user">Borrow from Troop</option>
                  <option value="user_to_troop">Lent to Troop</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Checkout Date *</label>
                <input
                  type="date"
                  required
                  value={form.checkout_date}
                  onChange={(e) => setForm({ ...form, checkout_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Return Date *</label>
                <input
                  type="date"
                  required
                  value={form.expected_return_date}
                  onChange={(e) => setForm({ ...form, expected_return_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Event / Outing</label>
              <select
                required
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select event...</option>
                {outings.map((o) => (
                  <option key={o.id} value={o.name}>
                    {o.name} ({o.start_date})
                  </option>
                ))}
                <option value="Other / General Troop Use">Other / General Troop Use</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
              >
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
