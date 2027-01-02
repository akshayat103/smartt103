"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Calendar, MapPin, Pencil, Archive, ArchiveRestore, ChevronDown, ChevronRight, Trash2, Lock, Unlock } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import BorrowingPage from "../borrowing/page";

interface OutingRow {
  id: string;
  name: string;
  outing_type: string;
  start_date: string;
  end_date: string;
  location: string | null;
  expected_attendance: number;
  patrol_count: number;
  status: string;
  rsvp_enabled?: boolean;
  spl_user_ids?: string[];
  archived?: boolean;
  pending_gear_requests_count?: number;
  outing_inventory?: Array<{ id: string }>;
}

interface SplCandidate {
  id: string;
  full_name: string;
  email: string;
}

export default function OutingsPage() {
  const [activeTab, setActiveTab] = useState<"outings" | "borrowing">("outings");
  const [outings, setOutings] = useState<OutingRow[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canManageEquipment, setCanManageEquipment] = useState(false);
  const [splCandidates, setSplCandidates] = useState<SplCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<OutingRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editTarget, setEditTarget] = useState<OutingRow | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    outing_type: "campout",
    start_date: "",
    end_date: "",
    location: "",
    status: "planned",
    spl_user_ids: [] as string[],
  });
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    outing_type: "campout",
    description: "",
    start_date: "",
    end_date: "",
    rsvp_deadline: "",
    location: "",
    patrol_count: 2,
    expected_attendance: 20,
    spl_user_ids: [] as string[],
    rsvp_enabled: false,
  });

  async function loadOutings() {
    setLoading(true);
    const res = await fetch("/api/outings");
    const data = await res.json();
    setOutings(data.outings ?? []);
    setIsAdmin(Boolean(data.isAdmin));
    setCanManageEquipment(Boolean(data.canManageEquipment));
    setSplCandidates(data.splCandidates ?? []);
    setLoading(false);
  }

  useEffect(() => {
    loadOutings();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/outings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        patrol_count: Number(form.patrol_count),
        expected_attendance: Number(form.expected_attendance),
        details: {
          permissionSlipDeadline: form.rsvp_deadline,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to create outing");
      return;
    }
    setShowAdd(false);
    setForm({
      name: "",
      outing_type: "campout",
      description: "",
      start_date: "",
      end_date: "",
      rsvp_deadline: "",
      location: "",
      patrol_count: 2,
      expected_attendance: 20,
      spl_user_ids: [],
      rsvp_enabled: false,
    });
    loadOutings();
  }

  function openEdit(o: OutingRow) {
    setEditTarget(o);
    setEditForm({
      name: o.name,
      outing_type: o.outing_type,
      start_date: o.start_date,
      end_date: o.end_date,
      location: o.location ?? "",
      status: o.status,
      spl_user_ids: o.spl_user_ids ?? [],
    });
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setError(null);
    const res = await fetch(`/api/outings/${editTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update outing");
      return;
    }
    setEditTarget(null);
    loadOutings();
  }

  async function toggleArchive(o: OutingRow) {
    setError(null);
    const res = await fetch(`/api/outings/${o.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: !o.archived }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "Failed to update archive status");
      return;
    }
    loadOutings();
  }

  async function toggleInterestForm(o: OutingRow) {
    setError(null);
    const res = await fetch(`/api/outings/${o.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rsvp_enabled: !o.rsvp_enabled }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Failed to update Interest Form status");
      return;
    }
    loadOutings();
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    const res = await fetch(`/api/outings/${deleteTarget.id}`, {
      method: "DELETE",
    });
    setDeleting(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Failed to delete outing");
      return;
    }
    setDeleteTarget(null);
    loadOutings();
  }

  const activeOutings = outings.filter((o) => !o.archived);
  const archivedOutings = outings.filter((o) => o.archived);

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setActiveTab("outings")}
          className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
            activeTab === "outings"
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Outings
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("borrowing")}
          className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
            activeTab === "borrowing"
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Borrowing &amp; Requests
        </button>
      </div>

      {activeTab === "borrowing" ? (
        <BorrowingPage />
      ) : (
        <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Outings & Campouts</h2>
          <p className="text-sm text-slate-500">
            Plan troop trips, assign equipment checklists, and track checkout/return.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            New Outing
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-slate-200" />
          ))}
        </div>
      ) : activeOutings.length === 0 && archivedOutings.length === 0 ? (
        <EmptyState
          title="No outings planned yet"
          description="Create your first campout or hike."
        />
      ) : (
        <div className="space-y-6">
          {activeOutings.length === 0 ? (
            <EmptyState
              title="No active outings"
              description="Create a new outing or unarchive a past outing below."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {activeOutings.map((o) => (
                <div
                  key={o.id}
                  className="relative flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-500"
                >
                  {canManageEquipment && (o.pending_gear_requests_count ?? 0) > 0 && (
                    <span
                      title={`${o.pending_gear_requests_count} pending gear request(s)`}
                      className="absolute -top-2 -right-2 flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-rose-600 px-1.5 text-xs font-bold text-white shadow-sm"
                    >
                      {o.pending_gear_requests_count}
                    </span>
                  )}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="blue">{o.outing_type}</Badge>
                        {o.rsvp_enabled && <Badge variant="green">RSVP Open</Badge>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant={o.status === "completed" ? "green" : "amber"}>
                          {o.status}
                        </Badge>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleInterestForm(o)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-emerald-700"
                              title={o.rsvp_enabled ? "Close Interest Form" : "Open Interest Form"}
                            >
                              {o.rsvp_enabled ? (
                                <Lock className="h-3.5 w-3.5" />
                              ) : (
                                <Unlock className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(o)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="Edit Outing"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleArchive(o)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-amber-700"
                              title="Archive Outing"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(o)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Delete Outing"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <Link href={`/outings/${o.id}`} className="block group">
                      <h3 className="mt-3 text-lg font-semibold text-slate-900 group-hover:text-emerald-700">
                        {o.name}
                      </h3>
                      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          {o.start_date} to {o.end_date}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          {o.location || "Location TBD"}
                        </div>
                      </div>
                    </Link>
                  </div>
                  <Link
                    href={`/outings/${o.id}`}
                    className="mt-4 block border-t border-slate-100 pt-3 text-xs font-medium text-emerald-700 hover:underline"
                  >
                    Open Outing &amp; RSVP ({o.outing_inventory?.length ?? 0} gear items) →
                  </Link>
                </div>
              ))}
            </div>
          )}

          {archivedOutings.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="flex w-full items-center justify-between text-left text-sm font-semibold text-slate-700 hover:text-slate-900"
              >
                <span className="flex items-center gap-2">
                  {showArchived ? (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  )}
                  <Archive className="h-4 w-4 text-slate-500" />
                  Archived Outings ({archivedOutings.length})
                </span>
                <span className="text-xs font-normal text-slate-500">
                  {showArchived ? "Hide" : "Show"}
                </span>
              </button>

              {showArchived && (
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {archivedOutings.map((o) => (
                    <div
                      key={o.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="slate">{o.outing_type}</Badge>
                          {isAdmin && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleArchive(o)}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                                title="Restore from Archive"
                              >
                                <ArchiveRestore className="h-3.5 w-3.5" /> Restore
                              </button>
                            </div>
                          )}
                        </div>
                        <Link href={`/outings/${o.id}`} className="block group">
                          <h3 className="mt-2.5 font-semibold text-slate-800 group-hover:text-emerald-700">
                            {o.name}
                          </h3>
                          <div className="mt-2 space-y-1 text-xs text-slate-500">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-slate-400" />
                              {o.start_date} to {o.end_date}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-slate-400" />
                              {o.location || "Location TBD"}
                            </div>
                          </div>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Delete Outing?</h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to permanently delete{" "}
              <span className="font-semibold text-slate-900">{deleteTarget.name}</span>? All
              RSVPs, patrol assignments, and gear checklists for this outing will be removed.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete Outing"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">Create Outing</h3>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Outing Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Type</label>
                <select
                  value={form.outing_type}
                  onChange={(e) => setForm({ ...form, outing_type: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="campout">Campout</option>
                  <option value="hike">Hike</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Location</label>
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Start Date *</label>
                <input
                  key={`start-${showAdd}`}
                  type="date"
                  required
                  value={form.start_date}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((prev) => ({ ...prev, start_date: val }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">End Date *</label>
                <input
                  key={`end-${showAdd}`}
                  type="date"
                  required
                  min={form.start_date || undefined}
                  value={form.end_date}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((prev) => ({ ...prev, end_date: val }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Interest Form / RSVP Deadline *
                </label>
                <input
                  key={`deadline-${showAdd}`}
                  type="date"
                  required
                  max={form.start_date || undefined}
                  value={form.rsvp_deadline}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((prev) => ({ ...prev, rsvp_deadline: val }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.rsvp_enabled}
                onChange={(e) => setForm({ ...form, rsvp_enabled: e.target.checked })}
              />
              Open RSVP Form for members immediately
            </label>
            <div className="flex justify-end gap-2">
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
                Create Outing
              </button>
            </div>
          </form>
        </div>
      )}

      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleUpdate}
            className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">Edit Outing</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Outing Name *</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Type</label>
                <select
                  value={editForm.outing_type}
                  onChange={(e) => setEditForm({ ...editForm, outing_type: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="campout">Campout</option>
                  <option value="hike">Hike</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="planned">Planned</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Location</label>
                <input
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Start Date *</label>
                <input
                  type="date"
                  required
                  value={editForm.start_date}
                  onChange={(e) => setEditForm({ ...editForm, start_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">End Date *</label>
                <input
                  type="date"
                  required
                  value={editForm.end_date}
                  onChange={(e) => setEditForm({ ...editForm, end_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            {isAdmin && splCandidates.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assign Senior Patrol Leaders (SPLs)
                </label>
                <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-300 p-2 space-y-1">
                  {splCandidates.map((u) => {
                    const checked = editForm.spl_user_ids.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              spl_user_ids: e.target.checked
                                ? [...prev.spl_user_ids, u.id]
                                : prev.spl_user_ids.filter((id) => id !== u.id),
                            }))
                          }
                        />
                        <span>{u.full_name}</span>
                        <span className="text-slate-400">({u.email})</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
              >
                Save Changes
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
