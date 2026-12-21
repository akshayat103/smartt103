"use client";

import React, { useEffect, useState } from "react";
import { Plus, ExternalLink, HeartHandshake, Trash2 } from "lucide-react";
import { Badge, EmptyState, UserTag, type UserSummary } from "@/components/ui";

interface WishlistItem {
  id: string;
  item_name: string;
  description: string | null;
  quantity_needed: number;
  quantity_committed: number;
  quantity_purchased: number;
  estimated_price: number | null;
  product_url: string | null;
  priority: string;
  status: string;
  commitments?: Array<{
    id: string;
    quantity_committed: number;
    status: string;
    user?: UserSummary | null;
  }>;
}

export default function WishlistPage() {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    item_name: "",
    description: "",
    quantity_needed: 1,
    estimated_price: "",
    product_url: "",
    priority: "medium",
  });

  const [canManageWishlist, setCanManageWishlist] = useState(false);
  const [canRemoveWishlist, setCanRemoveWishlist] = useState(false);
  const [canCommitWishlist, setCanCommitWishlist] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<WishlistItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function load() {
    setLoading(true);
    const [res, meRes] = await Promise.all([
      fetch("/api/wishlist"),
      fetch("/api/settings"),
    ]);
    const data = await res.json();
    const meData = await meRes.json();
    const roles = meData.user?.roles ?? [];
    setCanManageWishlist(
      roles.some((r: string) =>
        ["super_admin", "troop_admin", "scoutmaster", "quartermaster", "committee_member"].includes(r)
      )
    );
    setCanRemoveWishlist(
      roles.some((r: string) =>
        ["super_admin", "troop_admin", "scoutmaster", "quartermaster"].includes(r)
      )
    );
    setCanCommitWishlist(
      roles.some((r: string) => r !== "scout")
    );
    setItems(data.items ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/wishlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        quantity_needed: Number(form.quantity_needed),
        estimated_price: form.estimated_price ? Number(form.estimated_price) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add wishlist item");
      return;
    }
    setShowAdd(false);
    load();
  }

  async function handleCommit(itemId: string) {
    setError(null);
    const res = await fetch(`/api/wishlist/${itemId}/commit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity_committed: 1 }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not commit");
      return;
    }
    load();
  }

  async function handleConfirmRemove() {
    if (!removeTarget) return;
    setRemoving(true);
    setError(null);
    const res = await fetch(`/api/wishlist/${removeTarget.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    setRemoving(false);
    if (!res.ok) {
      setError(data.error || "Failed to remove wishlist item");
      return;
    }
    setRemoveTarget(null);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Troop Wishlist</h2>
          <p className="text-sm text-slate-500">
            View needed equipment and commit to purchasing items to avoid duplicates.
          </p>
        </div>
        {canManageWishlist && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            Add Wishlist Item
          </button>
        )}
      </div>

      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}

      {loading ? (
        <div className="text-sm text-slate-500">Loading wishlist...</div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No wishlist items"
          description="Administrators and Quartermasters can add equipment needed by the troop."
        />
      ) : (
        <div className="space-y-8">
          {(["urgent", "high", "medium", "low"] as const).map((level) => {
            const group = items.filter((i) => i.priority === level);
            if (group.length === 0) return null;
            const labelMap = {
              urgent: "Urgent Priority",
              high: "High Priority",
              medium: "Medium Priority",
              low: "Low Priority",
            };
            const badgeVariant =
              level === "urgent"
                ? "red"
                : level === "high"
                ? "amber"
                : level === "medium"
                ? "blue"
                : "slate";

            return (
              <section key={level} className="space-y-3">
                <div className="flex items-center gap-2">
                  <Badge variant={badgeVariant}>{labelMap[level]}</Badge>
                  <span className="text-xs text-slate-500">
                    {group.length} item{group.length === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {group.map((w) => {
                    const remaining = Math.max(
                      0,
                      w.quantity_needed -
                        Math.max(w.quantity_committed, w.quantity_purchased)
                    );
                    return (
                      <div
                        key={w.id}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant={badgeVariant}>
                              {w.priority} priority
                            </Badge>
                            <Badge variant={w.status === "received" ? "green" : "blue"}>
                              {w.status.replace("_", " ")}
                            </Badge>
                          </div>
                          <h3 className="mt-3 text-lg font-semibold text-slate-900">
                            {w.item_name}
                          </h3>
                          {w.description && (
                            <p className="mt-1 text-sm text-slate-600">{w.description}</p>
                          )}
                          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
                            <span>Needed: {w.quantity_needed}</span>
                            <span>Committed: {w.quantity_committed}</span>
                            <span>Purchased: {w.quantity_purchased}</span>
                            {w.estimated_price && (
                              <span>Est. ${Number(w.estimated_price).toFixed(2)}</span>
                            )}
                          </div>
                          {w.commitments && w.commitments.length > 0 && (
                            <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span>Committed by:</span>
                              {w.commitments.map((c, idx) => (
                                <span key={c.id} className="inline-flex items-center gap-1">
                                  <UserTag user={c.user} fallback="Parent" /> ({c.quantity_committed})
                                  {idx < w.commitments!.length - 1 ? "," : ""}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                          {w.product_url ? (
                            <a
                              href={w.product_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
                            >
                              Product Link <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span />
                          )}

                          <div className="flex items-center gap-2">
                            {canRemoveWishlist && (
                              <button
                                type="button"
                                onClick={() => setRemoveTarget(w)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove
                              </button>
                            )}
                            {remaining > 0 && canCommitWishlist ? (
                              <button
                                type="button"
                                onClick={() => handleCommit(w.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                              >
                                <HeartHandshake className="h-3.5 w-3.5" />
                                Commit to Buy (1)
                              </button>
                            ) : remaining === 0 ? (
                              <span className="text-xs font-medium text-emerald-700">
                                Fully committed
                              </span>
                            ) : (
                              <span className="text-xs text-slate-500">
                                {remaining} needed
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {removeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Remove Wishlist Item</h3>
            <p className="text-sm text-slate-600">
              Warning: Are you sure you want to remove{" "}
              <span className="font-semibold text-slate-900">{removeTarget.item_name}</span> from
              the troop wishlist? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                disabled={removing}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRemove}
                disabled={removing}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {removing ? "Removing..." : "Remove Item"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAdd}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-bold text-slate-900">Add Wishlist Item</h3>
            <input
              required
              placeholder="Item name *"
              value={form.item_name}
              onChange={(e) => setForm({ ...form, item_name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min={1}
                placeholder="Qty needed"
                value={form.quantity_needed}
                onChange={(e) => setForm({ ...form, quantity_needed: Number(e.target.value) })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Est. price ($)"
                value={form.estimated_price}
                onChange={(e) => setForm({ ...form, estimated_price: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <input
              type="url"
              placeholder="Product URL (optional)"
              value={form.product_url}
              onChange={(e) => setForm({ ...form, product_url: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent Priority</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
              >
                Add Item
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
