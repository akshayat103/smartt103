"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Wrench, Layers, Camera, HandHelping, Trash2, AlertTriangle } from "lucide-react";
import {
  Badge,
  conditionBadgeVariant,
  EmptyState,
  PhotoModal,
  resolveStorageUrl,
} from "@/components/ui";
import type { InventoryCategory, InventoryItem, RoleName } from "@/lib/types";
import { hasAnyRole, hasPermission, LEADERSHIP_ROLES } from "@/lib/rbac";
import WishlistPage from "../wishlist/page";

export default function InventoryPage() {
  const [activeTab, setActiveTab] = useState<"inventory" | "wishlist">("inventory");
  const [canManageInventory, setCanManageInventory] = useState(false);
  const [canViewSpending, setCanViewSpending] = useState(false);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [spendingItems, setSpendingItems] = useState<InventoryItem[]>([]);
  const [storageLocations, setStorageLocations] = useState<string[]>([
    "Troop Shed",
    "With Parents",
    "Quartermaster Garage",
    "Trailer",
  ]);
  const [showNewLocationInput, setShowNewLocationInput] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [condition, setCondition] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [showCatModal, setShowCatModal] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [itemHistory, setItemHistory] = useState<{
    transactions?: Array<{
      id: string;
      transaction_type: string;
      quantity_change: number;
      notes: string | null;
      created_at: string;
    }>;
    inspections?: Array<{
      id: string;
      inspection_type: string;
      condition: string;
      notes: string | null;
      photos?: string[];
      created_at: string;
    }>;
  } | null>(null);
  const [itemPhotoFile, setItemPhotoFile] = useState<File | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);
  const [lendTarget, setLendTarget] = useState<InventoryItem | null>(null);
  const [lendForm, setLendForm] = useState({
    borrower_name: "",
    quantity: 1,
    checkout_date: new Date().toISOString().slice(0, 10),
    expected_return_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    notes: "",
  });
  const [alreadyInStorage, setAlreadyInStorage] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCondition, setBulkCondition] = useState("good");
  const [bulkLocation, setBulkLocation] = useState("");
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [archiveWarning, setArchiveWarning] = useState<
    | { mode: "single"; item: InventoryItem }
    | { mode: "bulk"; ids: string[] }
    | null
  >(null);
  const [archiving, setArchiving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: "",
    description: "",
    category_id: "",
    brand: "",
    model: "",
    tracking_mode: "quantity" as "quantity" | "individual",
    quantity_owned: 1,
    condition: "good",
    storage_location: "",
    purchase_price: "",
    vendor: "",
    owner_type: "troop" as "troop" | "individual",
    owner_name: "",
  });

  const [catForm, setCatForm] = useState({ name: "", parent_id: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (categoryId) params.set("categoryId", categoryId);
    if (condition) params.set("condition", condition);

    const [itemsRes, catsRes, meRes] = await Promise.all([
      fetch(`/api/inventory?${params.toString()}`).then((r) => r.json()),
      fetch("/api/inventory/categories").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
    ]);
    setItems(itemsRes.items ?? []);
    setSpendingItems(itemsRes.spendingItems ?? itemsRes.items ?? []);
    let savedCustomLocs: string[] = [];
    try {
      const raw = localStorage.getItem("troophub_storage_locations");
      if (raw) savedCustomLocs = JSON.parse(raw) as string[];
    } catch {
      savedCustomLocs = [];
    }
    const mergedLocs = Array.from(
      new Set([
        "Troop Shed",
        "With Parents",
        "Quartermaster Garage",
        "Trailer",
        ...(itemsRes.storageLocations ?? []),
        ...savedCustomLocs,
      ])
    ).filter(Boolean);
    setStorageLocations(mergedLocs);
    setSelectedIds((prev) =>
      prev.filter((id) => (itemsRes.items ?? []).some((it: InventoryItem) => it.id === id))
    );
    setCategories(catsRes.categories ?? []);
    const roles: RoleName[] = meRes.user?.roles ?? [];
    setCanManageInventory(hasAnyRole(roles, LEADERSHIP_ROLES));
    setCanViewSpending(roles.length > 0 && !roles.every((r) => r === "scout"));
    setLoading(false);
  }, [search, categoryId, condition]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function openInspect(item: InventoryItem) {
    setSelectedItem(item);
    setItemHistory(null);
    const res = await fetch(`/api/inventory/${item.id}`).then((r) => r.json());
    if (res.item) {
      setItemHistory({
        transactions: res.item.transactions ?? [],
        inspections: res.item.inspections ?? [],
      });
    }
  }

  async function handleLendGear(e: React.FormEvent) {
    e.preventDefault();
    if (!lendTarget) return;
    setError(null);
    const res = await fetch("/api/borrowing/lend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        item_id: lendTarget.id,
        borrower_name: lendForm.borrower_name,
        quantity: Number(lendForm.quantity),
        checkout_date: lendForm.checkout_date,
        expected_return_date: lendForm.expected_return_date,
        notes: lendForm.notes || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to lend gear");
      return;
    }
    setNotice(`Lent ${lendForm.quantity}x ${lendTarget.name} to ${lendForm.borrower_name}.`);
    setLendTarget(null);
    loadData();
  }

  async function handleCreateItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!form.storage_location.trim()) {
      setError("Storage location is required.");
      return;
    }

    if (
      !alreadyInStorage &&
      (form.purchase_price.trim() === "" ||
        Number.isNaN(Number(form.purchase_price)) ||
        Number(form.purchase_price) < 0)
    ) {
      setError("Purchase price is required unless the item is marked as pre-bought.");
      return;
    }

    let primaryPhotoUrl: string | null = null;
    if (itemPhotoFile) {
      const fd = new FormData();
      fd.append("file", itemPhotoFile);
      fd.append("bucket", "inventory-photos");
      const upRes = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await upRes.json();
      if (!upRes.ok) {
        setError(upData.error || "Photo upload failed");
        return;
      }
      primaryPhotoUrl = `${upData.bucket}:${upData.storage_path}`;
    }

    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        category_id: null,
        already_in_storage: alreadyInStorage,
        quantity_owned: Number(form.quantity_owned),
        purchase_price: alreadyInStorage
          ? 0
          : Number(form.purchase_price),
        notes: alreadyInStorage ? "Already in storage (bought beforehand)" : undefined,
        photo_urls: primaryPhotoUrl ? [primaryPhotoUrl] : [],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add item");
      return;
    }
    setShowAdd(false);
    setAlreadyInStorage(false);
    setItemPhotoFile(null);
    setForm({
      name: "",
      description: "",
      category_id: "",
      brand: "",
      model: "",
      tracking_mode: "quantity",
      quantity_owned: 1,
      condition: "good",
      storage_location: "",
      purchase_price: "",
      vendor: "",
      owner_type: "troop",
      owner_name: "",
    });
    loadData();
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/inventory/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: catForm.name,
        parent_id: catForm.parent_id || null,
      }),
    });
    if (res.ok) {
      setShowCatModal(false);
      setCatForm({ name: "", parent_id: "" });
      loadData();
    }
  }

  function handleAddStorageLocation() {
    const trimmed = newLocationName.trim();
    if (!trimmed) return;
    setStorageLocations((prev) => {
      const next = Array.from(new Set([...prev, trimmed]));
      try {
        localStorage.setItem("troophub_storage_locations", JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setForm((prev) => ({ ...prev, storage_location: trimmed }));
    setNewLocationName("");
    setShowNewLocationInput(false);
  }

  function toggleSelectAll() {
    if (selectedIds.length === items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((it) => it.id));
    }
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleBulkCondition() {
    if (selectedIds.length === 0) return;
    setBulkSubmitting(true);
    setError(null);
    const res = await fetch("/api/inventory/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_condition",
        item_ids: selectedIds,
        condition: bulkCondition,
      }),
    });
    const data = await res.json();
    setBulkSubmitting(false);
    if (!res.ok) {
      setError(data.error || "Failed to update status");
      return;
    }
    setNotice(`Updated status for ${selectedIds.length} item(s).`);
    setSelectedIds([]);
    loadData();
  }

  async function handleBulkLocation() {
    if (selectedIds.length === 0) return;
    setBulkSubmitting(true);
    setError(null);
    const res = await fetch("/api/inventory/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "move_location",
        item_ids: selectedIds,
        storage_location: bulkLocation,
      }),
    });
    const data = await res.json();
    setBulkSubmitting(false);
    if (!res.ok) {
      setError(data.error || "Failed to move location");
      return;
    }
    setNotice(`Moved ${selectedIds.length} item(s) to "${bulkLocation || "Unassigned"}".`);
    setBulkLocation("");
    setSelectedIds([]);
    loadData();
  }

  async function handleConfirmArchive() {
    if (!archiveWarning) return;
    setArchiving(true);
    setError(null);
    if (archiveWarning.mode === "single") {
      const res = await fetch(`/api/inventory/${archiveWarning.item.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      setArchiving(false);
      if (!res.ok) {
        setError(data.error || "Failed to remove gear");
        return;
      }
      setNotice(
        `Archived "${archiveWarning.item.name}" and removed it from the lend list.`
      );
      setSelectedIds((prev) => prev.filter((id) => id !== archiveWarning.item.id));
    } else {
      const res = await fetch("/api/inventory/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "archive",
          item_ids: archiveWarning.ids,
        }),
      });
      const data = await res.json();
      setArchiving(false);
      if (!res.ok) {
        setError(data.error || "Failed to remove selected gear");
        return;
      }
      setNotice(
        `Archived ${archiveWarning.ids.length} item(s) and removed them from the lend list.`
      );
      setSelectedIds([]);
    }
    setArchiveWarning(null);
    loadData();
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setActiveTab("inventory")}
          className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
            activeTab === "inventory"
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Inventory
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("wishlist")}
          className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
            activeTab === "wishlist"
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Wishlist
        </button>
      </div>

      {activeTab === "wishlist" ? (
        <WishlistPage />
      ) : (
        <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Troop Inventory</h2>
          <p className="text-sm text-slate-500">
            Track troop gear and equipment availability. Go to Outings to request gear.
          </p>
        </div>
        {canManageInventory && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowCatModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Layers className="h-4 w-4" />
              Custom Category
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" />
              Add Equipment
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, brand, model..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.parent_id ? `— ${c.name}` : c.name}
            </option>
          ))}
        </select>
        <select
          value={condition}
          onChange={(e) => setCondition(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">All Conditions</option>
          <option value="new">New</option>
          <option value="good">Good</option>
          <option value="fair">Fair</option>
          <option value="needs_repair">Needs repair</option>
          <option value="damaged">Damaged</option>
          <option value="retired">Retired</option>
        </select>
      </div>

      {notice && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>
      )}

      {canManageInventory && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
          <div className="font-semibold text-emerald-900">
            {selectedIds.length} item{selectedIds.length === 1 ? "" : "s"} selected
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <select
                value={bulkCondition}
                onChange={(e) => setBulkCondition(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="new">New</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs repair</option>
                <option value="damaged">Damaged</option>
                <option value="retired">Retired</option>
              </select>
              <button
                type="button"
                disabled={bulkSubmitting}
                onClick={handleBulkCondition}
                className="rounded-lg bg-slate-800 px-2.5 py-1.5 font-medium text-white hover:bg-slate-900 disabled:opacity-50"
              >
                Change Status
              </button>
            </div>
            <div className="flex items-center gap-1">
              <input
                type="text"
                placeholder="New location..."
                value={bulkLocation}
                onChange={(e) => setBulkLocation(e.target.value)}
                className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={bulkSubmitting}
                onClick={handleBulkLocation}
                className="rounded-lg bg-slate-800 px-2.5 py-1.5 font-medium text-white hover:bg-slate-900 disabled:opacity-50"
              >
                Move Location
              </button>
            </div>
            <button
              type="button"
              disabled={bulkSubmitting}
              onClick={() => setArchiveWarning({ mode: "bulk", ids: selectedIds })}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove Selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Inventory Table */}
      {loading ? (
        <div className="space-y-2 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 rounded-xl bg-slate-200" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No inventory items found"
          description="Try adjusting your filters or add new Scouting equipment."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                {canManageInventory && (
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={items.length > 0 && selectedIds.length === items.length}
                      onChange={toggleSelectAll}
                      aria-label="Select all gear"
                    />
                  </th>
                )}
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Available / Owned</th>
                <th className="px-4 py-3">Condition</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const thumbUrl = resolveStorageUrl(item.photo_urls?.[0]);
                const isSelected = selectedIds.includes(item.id);
                return (
                <tr key={item.id} className={`hover:bg-slate-50 ${isSelected ? "bg-emerald-50/40" : ""}`}>
                  {canManageInventory && (
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(item.id)}
                        aria-label={`Select ${item.name}`}
                      />
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {thumbUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhoto({ url: thumbUrl, title: item.name })
                          }
                          className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 hover:opacity-85"
                          title="View gear photo"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={thumbUrl}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                          <Camera className="h-4 w-4" />
                        </div>
                      )}
                      <div>
                        <button
                          type="button"
                          onClick={() => openInspect(item)}
                          className="text-left font-medium text-slate-900 hover:text-emerald-700 hover:underline"
                        >
                          {item.name}
                        </button>
                        {(item.brand || item.model) && (
                          <div className="text-xs text-slate-500">
                            {item.brand} {item.model}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {item.category?.name ?? "Uncategorized"}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {item.available_quantity} / {item.quantity_owned}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={conditionBadgeVariant(item.condition)}>
                      {item.condition.replace("_", " ")}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {item.storage_location || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openInspect(item)}
                        className="text-xs font-medium text-emerald-700 hover:underline"
                      >
                        History ({item.units?.length ?? 0})
                      </button>
                      {canManageInventory && (
                        <button
                          type="button"
                          onClick={() => setArchiveWarning({ mode: "single", item })}
                          className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Spending by Category (Visible to everyone except Scouts, includes archived items) */}
      {canViewSpending && !loading && spendingItems.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">Spending by Category</h3>
            <span className="text-sm font-bold text-emerald-800">
              Total: $
              {spendingItems
                .reduce(
                  (sum, it) => sum + Number(it.purchase_price ?? 0) * Math.max(1, it.quantity_owned),
                  0
                )
                .toFixed(2)}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(
              spendingItems.reduce<Record<string, { spent: number; count: number }>>((acc, it) => {
                const cat = it.category?.name ?? "Other";
                if (!acc[cat]) acc[cat] = { spent: 0, count: 0 };
                acc[cat].spent += Number(it.purchase_price ?? 0) * Math.max(1, it.quantity_owned);
                acc[cat].count += it.quantity_owned;
                return acc;
              }, {})
            )
              .sort((a, b) => b[1].spent - a[1].spent)
              .map(([cat, info]) => (
                <div
                  key={cat}
                  className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <div className="font-semibold text-slate-800 truncate">{cat}</div>
                  <div className="mt-1 text-base font-bold text-slate-900">
                    ${info.spent.toFixed(2)}
                  </div>
                  <div className="text-slate-500">{info.count} unit(s)</div>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Add Item Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateItem}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">Add Inventory Equipment</h3>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Item Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Quantity Owned</label>
                <input
                  type="number"
                  min={0}
                  value={form.quantity_owned}
                  onChange={(e) => setForm({ ...form, quantity_owned: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Condition</label>
                <select
                  value={form.condition}
                  onChange={(e) => setForm({ ...form, condition: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="new">New</option>
                  <option value="good">Good</option>
                  <option value="fair">Fair</option>
                  <option value="needs_repair">Needs repair</option>
                  <option value="damaged">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Brand</label>
                <input
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Model</label>
                <input
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700">
                    Storage Location *
                  </label>
                  {canManageInventory && (
                    <button
                      type="button"
                      onClick={() => setShowNewLocationInput((prev) => !prev)}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      {showNewLocationInput ? "Cancel new location" : "+ Add new location"}
                    </button>
                  )}
                </div>
                <select
                  required
                  value={form.storage_location}
                  onChange={(e) => setForm({ ...form, storage_location: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select storage location...</option>
                  {storageLocations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
                {canManageInventory && showNewLocationInput && (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      placeholder="e.g. Scout Hut Locker B"
                      value={newLocationName}
                      onChange={(e) => setNewLocationName(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={handleAddStorageLocation}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alreadyInStorage}
                    onChange={(e) => setAlreadyInStorage(e.target.checked)}
                  />
                  Already in storage (bought beforehand — no new purchase cost)
                </label>
              </div>
              {!alreadyInStorage && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Purchase Price ($) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={form.purchase_price}
                    onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Gear Photo (optional)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setItemPhotoFile(e.target.files?.[0] ?? null)}
                  className="mt-1 w-full text-xs text-slate-600"
                />
              </div>
            </div>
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
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
              >
                Save Item
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Category Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateCategory}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">Create Custom Category</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700">Category Name *</label>
              <input
                required
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Parent Category (optional)</label>
              <select
                value={catForm.parent_id}
                onChange={(e) => setCatForm({ ...catForm, parent_id: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">None (Top-level category)</option>
                {categories
                  .filter((c) => !c.parent_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inspect Item / Individual Units Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-emerald-700" />
                  {selectedItem.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedItem.description || "No description"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="text-sm text-slate-500 hover:text-slate-700"
              >
                Close
              </button>
            </div>

            {selectedItem.units && selectedItem.units.length > 0 ? (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 mb-2">
                  Individual Units ({selectedItem.units.length})
                </h4>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {selectedItem.units.map((u) => (
                    <div key={u.id} className="flex items-center justify-between p-3 text-sm">
                      <div>
                        <span className="font-medium text-slate-900">{u.unit_label}</span>
                        {u.serial_number && (
                          <span className="ml-2 text-xs text-slate-500">
                            SN: {u.serial_number}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={conditionBadgeVariant(u.condition)}>
                          {u.condition}
                        </Badge>
                        <Badge variant={u.status === "available" ? "green" : "amber"}>
                          {u.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                Tracked by quantity ({selectedItem.available_quantity} available of{" "}
                {selectedItem.quantity_owned} owned).
              </p>
            )}

            {itemHistory?.transactions && itemHistory.transactions.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 mb-2">
                  Activity History
                </h4>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
                  {itemHistory.transactions.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between p-2.5">
                      <div>
                        <span className="font-semibold text-slate-800">
                          {tx.transaction_type.replace("_", " ")}
                        </span>
                        {tx.notes && <span className="ml-2 text-slate-600">— {tx.notes}</span>}
                      </div>
                      <span className="text-slate-400">
                        {new Date(tx.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {itemHistory?.inspections && itemHistory.inspections.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 mb-2">
                  Return Inspections & Damage Photos
                </h4>
                <div className="space-y-2">
                  {itemHistory.inspections.map((ins) => (
                    <div key={ins.id} className="rounded-lg border border-slate-200 p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <Badge variant={conditionBadgeVariant(ins.condition)}>
                          {ins.condition.replace("_", " ")}
                        </Badge>
                        <span className="text-slate-400">
                          {new Date(ins.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      {ins.notes && <p className="mt-1 text-slate-700">{ins.notes}</p>}
                      {ins.photos && ins.photos.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {ins.photos.map((p, idx) => {
                            const url = resolveStorageUrl(p);
                            if (!url) return null;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() =>
                                  setPreviewPhoto({
                                    url,
                                    title: `${selectedItem.name} Inspection`,
                                  })
                                }
                                className="overflow-hidden rounded border border-slate-200"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={url}
                                  alt="Inspection"
                                  className="h-14 w-14 object-cover"
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lend Gear Modal (Quartermaster / Leadership) */}
      {lendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleLendGear}
            className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-lg font-bold text-slate-900">
              Lend Gear: {lendTarget.name}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Borrower Name (Scout / Parent / Leader) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Alex Smith"
                  value={lendForm.borrower_name}
                  onChange={(e) =>
                    setLendForm({ ...lendForm, borrower_name: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Quantity (Available: {lendTarget.available_quantity})
                </label>
                <input
                  type="number"
                  min={1}
                  max={lendTarget.available_quantity}
                  required
                  value={lendForm.quantity}
                  onChange={(e) =>
                    setLendForm({ ...lendForm, quantity: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Checkout Date</label>
                <input
                  type="date"
                  required
                  value={lendForm.checkout_date}
                  onChange={(e) =>
                    setLendForm({ ...lendForm, checkout_date: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Expected Return</label>
                <input
                  type="date"
                  required
                  value={lendForm.expected_return_date}
                  onChange={(e) =>
                    setLendForm({ ...lendForm, expected_return_date: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700">Notes</label>
                <input
                  type="text"
                  placeholder="e.g. Point Reyes Campout"
                  value={lendForm.notes}
                  onChange={(e) => setLendForm({ ...lendForm, notes: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLendTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
              >
                Confirm Lend
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Archive / Remove Gear Warning Modal */}
      {archiveWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-rose-100 p-2 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {archiveWarning.mode === "single"
                    ? `Remove "${archiveWarning.item.name}"?`
                    : `Remove ${archiveWarning.ids.length} selected gear item(s)?`}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Warning: Removing gear will mark it as <strong>archived</strong> and remove it
                  from the active inventory and lend list.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveWarning(null)}
                disabled={archiving}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmArchive}
                disabled={archiving}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {archiving ? "Archiving..." : "Yes, Remove & Archive"}
              </button>
            </div>
          </div>
        </div>
      )}

      <PhotoModal
        url={previewPhoto?.url ?? null}
        title={previewPhoto?.title}
        onClose={() => setPreviewPhoto(null)}
      />
        </>
      )}
    </div>
  );
}
