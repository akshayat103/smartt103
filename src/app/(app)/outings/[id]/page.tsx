"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Printer, Plus, CheckCircle2, ArrowDownToLine } from "lucide-react";
import { Badge } from "@/components/ui";
import { OutingRsvpPanel } from "@/components/OutingRsvpPanel";
import type { InventoryItem } from "@/lib/types";

interface OutingDetail {
  id: string;
  name: string;
  outing_type: string;
  start_date: string;
  end_date: string;
  location: string | null;
  patrol_count: number;
  expected_attendance: number;
  description: string | null;
  status: string;
  equipment: Array<{
    id: string;
    required_quantity: number;
    assigned_quantity: number;
    checked_out_quantity: number;
    returned_quantity: number;
    damaged_quantity: number;
    missing_quantity: number;
    status: string;
    checkout_condition: string | null;
    return_condition: string | null;
    item: {
      id: string;
      name: string;
      available_quantity: number;
      storage_location: string | null;
    };
    unit?: { unit_label: string } | null;
    responsible_user?: { full_name: string } | null;
  }>;
}

export default function OutingDetailPage() {
  const params = useParams<{ id: string }>();
  const outingId = params.id;

  const [activeTab, setActiveTab] = useState<"equipment" | "rsvp" | "manage-rsvp">("equipment");
  const [canManageRsvp, setCanManageRsvp] = useState(false);
  const [outing, setOuting] = useState<OutingDetail | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [assignForm, setAssignForm] = useState({ item_id: "", quantity: 1 });
  const [returnTarget, setReturnTarget] = useState<{
    id: string;
    name: string;
    checkedOutQty: number;
  } | null>(null);
  const [returnForm, setReturnForm] = useState({
    returned_qty: 1,
    damaged_qty: 0,
    missing_qty: 0,
    condition: "good",
    notes: "",
  });
  const [returnPhoto, setReturnPhoto] = useState<File | null>(null);
  const [returning, setReturning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [oRes, invRes, rsvpRes] = await Promise.all([
      fetch(`/api/outings/${outingId}`).then((r) => r.json()),
      fetch("/api/inventory").then((r) => r.json()),
      fetch(`/api/outings/${outingId}/rsvp`).then((r) => r.json()),
    ]);
    setOuting(oRes.outing ?? null);
    setInventory(invRes.items ?? []);
    setCanManageRsvp(Boolean(rsvpRes.canManageRsvp));
    setLoading(false);
  }, [outingId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/outings/${outingId}/equipment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "assign",
        item_id: assignForm.item_id,
        quantity: Number(assignForm.quantity),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to assign equipment");
      return;
    }
    setAssignForm({ item_id: "", quantity: 1 });
    load();
  }

  async function handleCheckout(outingInventoryId: string) {
    setError(null);
    const res = await fetch(`/api/outings/${outingId}/equipment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "checkout",
        outing_inventory_id: outingInventoryId,
        condition: "good",
      }),
    });
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Checkout failed");
      return;
    }
    load();
  }

  function openReturnModal(eqId: string, itemName: string, checkedOutQty: number) {
    setReturnTarget({ id: eqId, name: itemName, checkedOutQty });
    setReturnForm({
      returned_qty: checkedOutQty,
      damaged_qty: 0,
      missing_qty: 0,
      condition: "good",
      notes: "",
    });
    setReturnPhoto(null);
  }

  async function handleReturnSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!returnTarget) return;
    setError(null);
    setReturning(true);

    let photoUrl: string | null = null;
    if (returnPhoto) {
      const fd = new FormData();
      fd.append("file", returnPhoto);
      fd.append("bucket", "outing-attachments");
      const upRes = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await upRes.json();
      if (!upRes.ok) {
        setReturning(false);
        setError(upData.error || "Photo upload failed");
        return;
      }
      photoUrl = `${upData.bucket}:${upData.storage_path}`;
    }

    const res = await fetch(`/api/outings/${outingId}/equipment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "return",
        outing_inventory_id: returnTarget.id,
        returned_qty: Number(returnForm.returned_qty),
        damaged_qty: Number(returnForm.damaged_qty),
        missing_qty: Number(returnForm.missing_qty),
        condition: returnForm.condition,
        notes: returnForm.notes || null,
        photo_url: photoUrl,
      }),
    });
    setReturning(false);
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Return failed");
      return;
    }
    setReturnTarget(null);
    load();
  }

  if (loading) return <div className="text-sm text-slate-500">Loading outing...</div>;
  if (!outing) return <div className="text-sm text-rose-600">Outing not found.</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-900">{outing.name}</h2>
            <Badge variant="blue">{outing.outing_type}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {outing.start_date} to {outing.end_date} • {outing.location || "Location TBD"} •{" "}
            {outing.expected_attendance} expected ({outing.patrol_count} patrols)
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-4 w-4" />
          Print Checklist
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>
      )}

      {/* Outing Sub-Tabs */}
      <div className="no-print flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("equipment")}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "equipment"
              ? "bg-emerald-700 text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Equipment Checklist
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("rsvp")}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "rsvp"
              ? "bg-emerald-700 text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          RSVP Form
        </button>
        {canManageRsvp && (
          <button
            type="button"
            onClick={() => setActiveTab("manage-rsvp")}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === "manage-rsvp"
                ? "bg-emerald-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Manage RSVP &amp; Responses
          </button>
        )}
      </div>

      {activeTab === "rsvp" ? (
        <OutingRsvpPanel outingId={outingId} mode="member" />
      ) : activeTab === "manage-rsvp" && canManageRsvp ? (
        <OutingRsvpPanel outingId={outingId} mode="manage" />
      ) : (
        <>

      {/* Assign Equipment Form */}
      <form
        onSubmit={handleAssign}
        className="no-print flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-medium text-slate-700">
            Add Equipment to Outing Checklist
          </label>
          <select
            required
            value={assignForm.item_id}
            onChange={(e) => setAssignForm({ ...assignForm, item_id: e.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select inventory item...</option>
            {inventory.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name} (Available: {it.available_quantity} / {it.quantity_owned})
              </option>
            ))}
          </select>
        </div>
        <div className="w-28">
          <label className="block text-xs font-medium text-slate-700">Quantity</label>
          <input
            type="number"
            min={1}
            value={assignForm.quantity}
            onChange={(e) => setAssignForm({ ...assignForm, quantity: Number(e.target.value) })}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          Assign
        </button>
      </form>

      {/* Equipment Checklist Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Equipment</th>
              <th className="px-4 py-3">Required / Assigned</th>
              <th className="px-4 py-3">Available Now</th>
              <th className="px-4 py-3">Checked Out / Returned</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 no-print">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {outing.equipment.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No equipment assigned to this outing yet.
                </td>
              </tr>
            ) : (
              outing.equipment.map((eq) => (
                <tr key={eq.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {eq.item.name}
                    {eq.unit && (
                      <span className="ml-2 text-xs text-slate-500">({eq.unit.unit_label})</span>
                    )}
                    <div className="text-xs font-normal text-slate-500">
                      Location: {eq.item.storage_location || "N/A"}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {eq.required_quantity} req / {eq.assigned_quantity} assigned
                  </td>
                  <td className="px-4 py-3">{eq.item.available_quantity}</td>
                  <td className="px-4 py-3">
                    {eq.checked_out_quantity} out / {eq.returned_quantity} returned
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        eq.status === "returned"
                          ? "green"
                          : eq.status === "checked_out"
                          ? "amber"
                          : "blue"
                      }
                    >
                      {eq.status.replace("_", " ")}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 no-print">
                    {eq.status === "assigned" && (
                      <button
                        type="button"
                        onClick={() => handleCheckout(eq.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Check Out
                      </button>
                    )}
                    {eq.status === "checked_out" && (
                      <button
                        type="button"
                        onClick={() => openReturnModal(eq.id, eq.item.name, eq.checked_out_quantity)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        <ArrowDownToLine className="h-3.5 w-3.5" />
                        Return Gear
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleReturnSubmit}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Return Gear: {returnTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="text-sm text-slate-500"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Returned Good</label>
                <input
                  type="number"
                  min={0}
                  max={returnTarget.checkedOutQty}
                  value={returnForm.returned_qty}
                  onChange={(e) =>
                    setReturnForm({ ...returnForm, returned_qty: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Damaged</label>
                <input
                  type="number"
                  min={0}
                  max={returnTarget.checkedOutQty}
                  value={returnForm.damaged_qty}
                  onChange={(e) =>
                    setReturnForm({ ...returnForm, damaged_qty: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Missing</label>
                <input
                  type="number"
                  min={0}
                  max={returnTarget.checkedOutQty}
                  value={returnForm.missing_qty}
                  onChange={(e) =>
                    setReturnForm({ ...returnForm, missing_qty: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Return Condition</label>
              <select
                value={returnForm.condition}
                onChange={(e) => setReturnForm({ ...returnForm, condition: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs Repair</option>
                <option value="damaged">Damaged</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Condition / Damage Notes</label>
              <textarea
                rows={2}
                value={returnForm.notes}
                onChange={(e) => setReturnForm({ ...returnForm, notes: e.target.value })}
                placeholder="e.g. Zipper stuck, missing tent stake..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Return / Damage Photo (optional)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setReturnPhoto(e.target.files?.[0] ?? null)}
                className="mt-1 w-full text-xs text-slate-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={returning}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {returning ? "Saving..." : "Confirm Return"}
              </button>
            </div>
          </form>
        </div>
      )}
        </>
      )}
    </div>
  );
}
