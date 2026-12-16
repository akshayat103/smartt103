"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Wrench, Layers } from "lucide-react";
import { Badge, conditionBadgeVariant, EmptyState } from "@/components/ui";
import type { InventoryCategory, InventoryItem } from "@/lib/types";

export default function InventoryPage() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [condition, setCondition] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [showCatModal, setShowCatModal] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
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

    const [itemsRes, catsRes] = await Promise.all([
      fetch(`/api/inventory?${params.toString()}`).then((r) => r.json()),
      fetch("/api/inventory/categories").then((r) => r.json()),
    ]);
    setItems(itemsRes.items ?? []);
    setCategories(catsRes.categories ?? []);
    setLoading(false);
  }, [search, categoryId, condition]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        category_id: form.category_id || null,
        quantity_owned: Number(form.quantity_owned),
        purchase_price: form.purchase_price ? Number(form.purchase_price) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add item");
      return;
    }
    setShowAdd(false);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Troop Inventory</h2>
          <p className="text-sm text-slate-500">
            Track quantity-based gear and individually serialized units.
          </p>
        </div>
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

      {/* Inventory Table */}
      {loading ? (
        <div className="text-sm text-slate-500">Loading inventory...</div>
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
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Tracking</th>
                <th className="px-4 py-3">Available / Owned</th>
                <th className="px-4 py-3">Condition</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{item.name}</div>
                    {(item.brand || item.model) && (
                      <div className="text-xs text-slate-500">
                        {item.brand} {item.model}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {item.category?.name ?? "Uncategorized"}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={item.tracking_mode === "individual" ? "purple" : "slate"}>
                      {item.tracking_mode}
                    </Badge>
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
                    <button
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Inspect ({item.units?.length ?? 0} units)
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
                <label className="block text-xs font-medium text-slate-700">Category</label>
                <select
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Tracking Mode</label>
                <select
                  value={form.tracking_mode}
                  onChange={(e) =>
                    setForm({ ...form, tracking_mode: e.target.value as "quantity" | "individual" })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="quantity">Quantity-based</option>
                  <option value="individual">Individual units</option>
                </select>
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
              <div>
                <label className="block text-xs font-medium text-slate-700">Storage Location</label>
                <input
                  value={form.storage_location}
                  onChange={(e) => setForm({ ...form, storage_location: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Purchase Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.purchase_price}
                  onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
          </div>
        </div>
      )}
    </div>
  );
}
