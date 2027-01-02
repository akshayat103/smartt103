"use client";

import React, { useEffect, useState } from "react";

export interface EditOutingDetailsFormState {
  name: string;
  outing_type: string;
  start_date: string;
  end_date: string;
  location: string;
  locationAddress: string;
  googleMapsUrl: string;
  status: string;
  scoutLeader: string;
  adultLeader: string;
  eventLabel: string;
  permissionSlipDeadline: string;
  summary: string;
}

interface EditOutingDetailsModalProps {
  open: boolean;
  outingId: string | null;
  initialForm: EditOutingDetailsFormState;
  scoutOptions?: string[];
  adultOptions?: string[];
  onClose: () => void;
  onSaved: () => void;
}

function parseParticipantAnswers(roleField: string | null): Record<string, string> {
  if (!roleField || !roleField.startsWith("{")) return {};
  try {
    const parsed = JSON.parse(roleField) as { answers?: Record<string, string> };
    return parsed.answers ?? {};
  } catch {
    return {};
  }
}

export function EditOutingDetailsModal({
  open,
  outingId,
  initialForm,
  scoutOptions,
  adultOptions,
  onClose,
  onSaved,
}: EditOutingDetailsModalProps) {
  const [form, setForm] = useState<EditOutingDetailsFormState>(initialForm);
  const [loadedScouts, setLoadedScouts] = useState<string[]>(scoutOptions ?? []);
  const [loadedAdults, setLoadedAdults] = useState<string[]>(adultOptions ?? []);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(initialForm);
  }, [initialForm]);

  useEffect(() => {
    if (scoutOptions) setLoadedScouts(scoutOptions);
  }, [scoutOptions]);

  useEffect(() => {
    if (adultOptions) setLoadedAdults(adultOptions);
  }, [adultOptions]);

  useEffect(() => {
    if (!open || !outingId) return;
    if (scoutOptions !== undefined && adultOptions !== undefined) return;

    let cancelled = false;
    setLoadingDetails(true);
    Promise.all([
      fetch(`/api/outings/${outingId}`).then((r) => r.json()),
      fetch(`/api/outings/${outingId}/rsvp`).then((r) => r.json()),
    ])
      .then(([oRes, rsvpRes]) => {
        if (cancelled) return;
        const o = oRes.outing;
        if (o) {
          setForm({
            name: o.name ?? "",
            outing_type: o.outing_type ?? "campout",
            start_date: o.start_date ?? "",
            end_date: o.end_date ?? "",
            location: o.location ?? "",
            locationAddress: o.details?.locationAddress ?? "",
            googleMapsUrl: o.details?.googleMapsUrl ?? "",
            status: o.status ?? "planned",
            scoutLeader: o.details?.scoutLeader ?? "TBD",
            adultLeader: o.details?.adultLeader ?? "TBD",
            eventLabel: o.details?.eventLabel ?? "",
            permissionSlipDeadline: o.details?.permissionSlipDeadline ?? "",
            summary: o.details?.summary ?? o.description ?? "",
          });
        }
        const respRows = (rsvpRes.responses ?? []) as Array<{
          participant_name: string;
          participant_type: string;
          rsvp_status: string;
          role: string | null;
        }>;
        const scoutSet = new Set<string>();
        const adultSet = new Set<string>();
        for (const r of respRows) {
          if (r.rsvp_status !== "confirmed") continue;
          if (r.participant_type === "scout") {
            scoutSet.add(r.participant_name);
            const ans = parseParticipantAnswers(r.role);
            const driving = (ans.attending_driving_choice || "").trim();
            if (driving.startsWith("Drive") || driving.includes("will attend")) {
              const parentName = (ans.parent_signature_name || "").trim();
              if (parentName) adultSet.add(parentName);
            }
          } else if (r.participant_type === "adult") {
            adultSet.add(r.participant_name);
          }
        }
        setLoadedScouts(Array.from(scoutSet));
        setLoadedAdults(Array.from(adultSet));
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, outingId, scoutOptions, adultOptions]);

  if (!open || !outingId) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!outingId) return;
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/outings/${outingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        outing_type: form.outing_type,
        start_date: form.start_date,
        end_date: form.end_date,
        location: form.location || null,
        status: form.status,
        details: {
          scoutLeader: form.scoutLeader,
          adultLeader: form.adultLeader,
          eventLabel: form.eventLabel,
          permissionSlipDeadline: form.permissionSlipDeadline,
          summary: form.summary,
          locationAddress: form.locationAddress,
          googleMapsUrl: form.googleMapsUrl,
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Failed to save outing details");
      return;
    }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">Edit Outing Details</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-slate-500 hover:text-slate-700"
          >
            Close
          </button>
        </div>
        {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        {loadingDetails && (
          <div className="text-xs text-slate-500">Loading outing details &amp; registered participants...</div>
        )}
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
            <label className="block text-xs font-medium text-slate-700">SPL (Registered Scouts)</label>
            <select
              value={loadedScouts.includes(form.scoutLeader) ? form.scoutLeader : ""}
              onChange={(e) => {
                setForm({
                  ...form,
                  scoutLeader: e.target.value || "TBD",
                });
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">
                {loadedScouts.length === 0 ? "No scouts registered yet" : "Select SPL..."}
              </option>
              {loadedScouts.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Scoutmaster / Adult Leader (Registered Adults)
            </label>
            <select
              value={loadedAdults.includes(form.adultLeader) ? form.adultLeader : ""}
              onChange={(e) => {
                setForm({
                  ...form,
                  adultLeader: e.target.value || "TBD",
                });
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">
                {loadedAdults.length === 0 ? "No adults registered yet" : "Select Scoutmaster..."}
              </option>
              {loadedAdults.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Event Description</label>
            <input
              placeholder="e.g. 12th Dec 2026 backpack hiking camping"
              value={form.eventLabel}
              onChange={(e) => setForm({ ...form, eventLabel: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Deadline for Permission Slip
            </label>
            <input
              type="date"
              value={form.permissionSlipDeadline}
              onChange={(e) => setForm({ ...form, permissionSlipDeadline: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Location</label>
            <input
              placeholder="e.g. Point Reyes"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Location Address</label>
            <input
              placeholder="e.g. 1 Bear Valley Rd, Point Reyes Station, CA"
              value={form.locationAddress}
              onChange={(e) => setForm({ ...form, locationAddress: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">Google Maps Link</label>
            <input
              type="url"
              placeholder="https://maps.google.com/..."
              value={form.googleMapsUrl}
              onChange={(e) => setForm({ ...form, googleMapsUrl: e.target.value })}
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
            <label className="block text-xs font-medium text-slate-700">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="planned">Planned</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Start Date *</label>
            <input
              type="date"
              required
              value={form.start_date}
              onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">End Date *</label>
            <input
              type="date"
              required
              value={form.end_date}
              onChange={(e) => setForm({ ...form, end_date: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">
              Summary &amp; Camping Details
            </label>
            <textarea
              rows={4}
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              placeholder="Share trip details, weather expectations, carpool timing, and notes..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Details"}
          </button>
        </div>
      </form>
    </div>
  );
}
