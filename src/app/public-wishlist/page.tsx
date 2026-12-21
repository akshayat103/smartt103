"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Compass, HeartHandshake, ExternalLink, ArrowLeft, CheckCircle2 } from "lucide-react";

interface PublicWishlistItem {
  id: string;
  item_name: string;
  description: string | null;
  quantity_needed: number;
  quantity_committed: number;
  quantity_purchased: number;
  estimated_price: number | null;
  priority: "urgent" | "high" | "medium" | "low";
  product_url: string | null;
}

export default function PublicWishlistPage() {
  const [items, setItems] = useState<PublicWishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<PublicWishlistItem | null>(null);
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/public/wishlist");
    const data = await res.json();
    setItems(data.items ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDonate(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setSubmitting(true);
    setError(null);
    const res = await fetch("/api/public/wishlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        wishlist_item_id: target.id,
        donor_name: donorName,
        donor_email: donorEmail,
        quantity,
        donation_type: "equipment",
      }),
    });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setError(data.error || "Failed to record donation");
      return;
    }
    setNotice(`Thank you for pledging ${quantity}x ${target.item_name} to the troop!`);
    setTarget(null);
    setDonorName("");
    setDonorEmail("");
    setQuantity(1);
    load();
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <Compass className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">TroopHub Public Wishlist</h1>
              <p className="text-sm text-slate-600">
                Support our Scouts by donating needed camping and troop equipment — no login required.
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Troop Member Sign In
          </Link>
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-slate-500">Loading troop wishlist...</div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            All current troop wishlist items have been funded. Thank you for your support!
          </div>
        ) : (
          <div className="space-y-8">
            {(["urgent", "high", "medium", "low"] as const).map((level) => {
              const group = items.filter((i) => i.priority === level);
              if (group.length === 0) return null;
              return (
                <section key={level} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                        level === "urgent"
                          ? "bg-rose-100 text-rose-800"
                          : level === "high"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {level} priority
                    </span>
                    <span className="text-xs text-slate-500">{group.length} item(s)</span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {group.map((w) => {
                      const remaining = Math.max(
                        0,
                        w.quantity_needed - w.quantity_committed - w.quantity_purchased
                      );
                      return (
                        <div
                          key={w.id}
                          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between space-y-3"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-semibold text-slate-900">{w.item_name}</h3>
                              {w.estimated_price != null && (
                                <span className="text-sm font-bold text-slate-800">
                                  ~${Number(w.estimated_price).toFixed(2)}
                                </span>
                              )}
                            </div>
                            {w.description && (
                              <p className="mt-1 text-xs text-slate-600">{w.description}</p>
                            )}
                            <p className="mt-2 text-xs text-slate-500">
                              Needed: {w.quantity_needed} • Committed/Purchased:{" "}
                              {w.quantity_committed + w.quantity_purchased} • Remaining: {remaining}
                            </p>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                            {w.product_url ? (
                              <a
                                href={w.product_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                              >
                                View Product <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span />
                            )}
                            {remaining > 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setTarget(w);
                                  setQuantity(1);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                              >
                                <HeartHandshake className="h-3.5 w-3.5" />
                                Donate / Commit to Buy
                              </button>
                            ) : (
                              <span className="text-xs font-medium text-emerald-700">
                                Fully committed
                              </span>
                            )}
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
      </div>

      {target && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleDonate}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-bold text-slate-900">
              Donate: {target.item_name}
            </h3>
            <input
              placeholder="Your Name (optional — defaults to Anonymous)"
              value={donorName}
              onChange={(e) => setDonorName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="email"
              placeholder="Email (optional, for thank-you / coordination)"
              value={donorEmail}
              onChange={(e) => setDonorEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div>
              <label className="block text-xs font-medium text-slate-700">Quantity</label>
              <input
                type="number"
                min={1}
                max={Math.max(
                  1,
                  target.quantity_needed - target.quantity_committed - target.quantity_purchased
                )}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {submitting ? "Saving..." : "Confirm Donation"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
