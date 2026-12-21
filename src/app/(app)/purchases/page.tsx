"use client";

import React, { useEffect, useState } from "react";
import { Upload, Check, X } from "lucide-react";
import { Badge, PhotoModal, UserTag, type UserSummary } from "@/components/ui";

interface PurchaseSub {
  id: string;
  item_name: string;
  quantity: number;
  purchase_amount: number;
  purchase_date: string;
  vendor: string | null;
  status: string;
  submitter?: UserSummary | null;
  receipts?: Array<{
    id: string;
    file_name: string;
    storage_path: string;
    mime_type?: string | null;
  }>;
}

interface DonationRow {
  id: string;
  donor_name: string;
  donation_type: string;
  amount: number | null;
  donation_date: string;
  notes: string | null;
}

export default function PurchasesDonationsPage() {
  const [purchases, setPurchases] = useState<PurchaseSub[]>([]);
  const [donations, setDonations] = useState<DonationRow[]>([]);
  const [showPurchase, setShowPurchase] = useState(false);
  const [showDonation, setShowDonation] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [pForm, setPForm] = useState({
    item_name: "",
    quantity: 1,
    purchase_amount: "",
    purchase_date: new Date().toISOString().slice(0, 10),
    vendor: "",
    notes: "",
  });

  const [dForm, setDForm] = useState({
    donor_name: "",
    donation_type: "monetary",
    amount: "",
    item_description: "",
    donation_date: new Date().toISOString().slice(0, 10),
    notes: "",
  });

  async function load() {
    const [pRes, dRes] = await Promise.all([
      fetch("/api/purchases").then((r) => r.json()),
      fetch("/api/donations").then((r) => r.json()),
    ]);
    setPurchases(pRes.purchases ?? []);
    setDonations(dRes.donations ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSubmitPurchase(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const receipts = [];

    if (receiptFile) {
      const fd = new FormData();
      fd.append("file", receiptFile);
      fd.append("bucket", "receipts");
      const upRes = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await upRes.json();
      if (!upRes.ok) {
        setError(upData.error || "Receipt upload failed");
        return;
      }
      receipts.push(upData);
    }

    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...pForm,
        quantity: Number(pForm.quantity),
        purchase_amount: Number(pForm.purchase_amount),
        receipts,
      }),
    });
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Submission failed");
      return;
    }
    setShowPurchase(false);
    setReceiptFile(null);
    load();
  }

  async function handleReview(id: string, action: "approve" | "reject") {
    const res = await fetch(`/api/purchases/${id}/review`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, convert_to_inventory: true }),
    });
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Review failed");
      return;
    }
    load();
  }

  async function handleAddDonation(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/donations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...dForm,
        amount: dForm.amount ? Number(dForm.amount) : null,
      }),
    });
    if (res.ok) {
      setShowDonation(false);
      load();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Purchases & Donations</h2>
          <p className="text-sm text-slate-500">
            Submit parent purchase receipts for verification and record troop donations.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowDonation(true)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Record Donation
          </button>
          <button
            type="button"
            onClick={() => setShowPurchase(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            <Upload className="h-4 w-4" />
            Submit Purchase Receipt
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-semibold text-slate-900 mb-3">Purchase Submissions</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Submitted By</th>
                <th className="px-3 py-2">Amount</th>
                <th className="px-3 py-2">Receipts</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2.5 font-medium">
                    {p.item_name} (x{p.quantity})
                  </td>
                  <td className="px-3 py-2.5">
                    <UserTag user={p.submitter} fallback="Parent" />
                  </td>
                  <td className="px-3 py-2.5">${Number(p.purchase_amount).toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-xs text-slate-500">
                    {p.receipts && p.receipts.length > 0 ? (
                      <div className="flex flex-col gap-1">
                        {p.receipts.map((r) => {
                          const url = `/api/upload?bucket=receipts&path=${encodeURIComponent(
                            r.storage_path
                          )}`;
                          const isImage =
                            r.mime_type?.startsWith("image/") ||
                            /\.(png|jpe?g|webp)$/i.test(r.file_name);
                          return isImage ? (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() =>
                                setPreviewPhoto({ url, title: r.file_name })
                              }
                              className="text-left text-emerald-700 hover:underline truncate max-w-[140px]"
                            >
                              {r.file_name}
                            </button>
                          ) : (
                            <a
                              key={r.id}
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-emerald-700 hover:underline truncate max-w-[140px]"
                            >
                              {r.file_name}
                            </a>
                          );
                        })}
                      </div>
                    ) : (
                      "0 files"
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge
                      variant={
                        p.status === "converted" || p.status === "approved"
                          ? "green"
                          : p.status === "rejected"
                          ? "red"
                          : "amber"
                      }
                    >
                      {p.status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5">
                    {p.status === "pending" && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleReview(p.id, "approve")}
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                        >
                          <Check className="h-3.5 w-3.5" /> Approve & Add to Inventory
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReview(p.id, "reject")}
                          className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline"
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-semibold text-slate-900 mb-3">Donations</h3>
        <div className="divide-y divide-slate-100 text-sm">
          {donations.length === 0 ? (
            <p className="text-slate-500">No donations recorded yet.</p>
          ) : (
            donations.map((d) => (
              <div key={d.id} className="flex items-center justify-between py-2.5">
                <div>
                  <span className="font-medium text-slate-900">{d.donor_name}</span>
                  <span className="ml-2 text-xs text-slate-500">{d.donation_date}</span>
                </div>
                <span className="font-semibold text-emerald-700">
                  {d.amount ? `$${Number(d.amount).toFixed(2)}` : d.donation_type}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {showPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmitPurchase}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-bold text-slate-900">Submit Purchase & Receipt</h3>
            <input
              required
              placeholder="Item purchased *"
              value={pForm.item_name}
              onChange={(e) => setPForm({ ...pForm, item_name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min={1}
                placeholder="Quantity"
                value={pForm.quantity}
                onChange={(e) => setPForm({ ...pForm, quantity: Number(e.target.value) })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                step="0.01"
                required
                placeholder="Amount ($) *"
                value={pForm.purchase_amount}
                onChange={(e) => setPForm({ ...pForm, purchase_amount: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <input
              type="date"
              required
              value={pForm.purchase_date}
              onChange={(e) => setPForm({ ...pForm, purchase_date: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Vendor (e.g., REI)"
              value={pForm.vendor}
              onChange={(e) => setPForm({ ...pForm, vendor: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Receipt Image or PDF (max 10MB)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                className="mt-1 w-full text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPurchase(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
              >
                Submit
              </button>
            </div>
          </form>
        </div>
      )}

      {showDonation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAddDonation}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-bold text-slate-900">Record Donation</h3>
            <input
              placeholder="Donor Name (optional — defaults to Anonymous)"
              value={dForm.donor_name}
              onChange={(e) => setDForm({ ...dForm, donor_name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={dForm.donation_type}
              onChange={(e) => setDForm({ ...dForm, donation_type: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="monetary">Monetary</option>
              <option value="equipment">Equipment</option>
            </select>
            {dForm.donation_type === "equipment" ? (
              <>
                <input
                  required
                  placeholder="Equipment Type / Item Description (e.g. 2-person tent, camp stove) *"
                  value={dForm.item_description}
                  onChange={(e) =>
                    setDForm({ ...dForm, item_description: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Estimated Value ($) (optional)"
                  value={dForm.amount}
                  onChange={(e) => setDForm({ ...dForm, amount: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </>
            ) : (
              <input
                type="number"
                step="0.01"
                placeholder="Amount ($)"
                value={dForm.amount}
                onChange={(e) => setDForm({ ...dForm, amount: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            )}
            <input
              type="date"
              value={dForm.donation_date}
              onChange={(e) => setDForm({ ...dForm, donation_date: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDonation(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
              >
                Save Donation
              </button>
            </div>
          </form>
        </div>
      )}
      <PhotoModal
        url={previewPhoto?.url ?? null}
        title={previewPhoto?.title}
        onClose={() => setPreviewPhoto(null)}
      />
    </div>
  );
}
