"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Download, CheckCircle2, Users, ClipboardList } from "lucide-react";
import { Badge, UserTag, type UserSummary } from "@/components/ui";
import type { RsvpField, RsvpFormConfig } from "@/lib/outing-rsvp";

interface RsvpResponseRow {
  id: string;
  user_id: string | null;
  participant_name: string;
  participant_type: "scout" | "adult";
  patrol_name: string | null;
  role: string | null;
  rsvp_status: "invited" | "confirmed" | "declined";
  created_at: string;
  user?: UserSummary | null;
}

interface SplCandidate {
  id: string;
  full_name: string;
  email: string;
}

function parseAnswers(roleField: string | null): Record<string, string> {
  if (!roleField || !roleField.startsWith("{")) return {};
  try {
    const parsed = JSON.parse(roleField) as { answers?: Record<string, string> };
    return parsed.answers ?? {};
  } catch {
    return {};
  }
}

export function OutingRsvpPanel({
  outingId,
  mode,
}: {
  outingId: string;
  mode: "member" | "manage";
}) {
  const [loading, setLoading] = useState(true);
  const [rsvpForm, setRsvpForm] = useState<RsvpFormConfig | null>(null);
  const [splUserIds, setSplUserIds] = useState<string[]>([]);
  const [splCandidates, setSplCandidates] = useState<SplCandidate[]>([]);
  const [canManageRsvp, setCanManageRsvp] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [responses, setResponses] = useState<RsvpResponseRow[]>([]);

  // Member submission state
  const [participantName, setParticipantName] = useState("");
  const [participantType, setParticipantType] = useState<"scout" | "adult">("scout");
  const [rsvpStatus, setRsvpStatus] = useState<"confirmed" | "declined">("confirmed");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Builder state
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<"text" | "textarea" | "select">("text");
  const [newFieldOptions, setNewFieldOptions] = useState("");
  const [newFieldRequired, setNewFieldRequired] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/outings/${outingId}/rsvp`);
    const data = await res.json();
    if (res.ok) {
      setRsvpForm(data.rsvpForm ?? null);
      setSplUserIds(data.splUserIds ?? []);
      setSplCandidates(data.splCandidates ?? []);
      setCanManageRsvp(Boolean(data.canManageRsvp));
      setIsAdmin(Boolean(data.isAdmin));
      setResponses(data.responses ?? []);

      if (data.myResponse) {
        setParticipantName(data.myResponse.participant_name ?? "");
        setParticipantType(data.myResponse.participant_type ?? "scout");
        setRsvpStatus(
          data.myResponse.rsvp_status === "declined" ? "declined" : "confirmed"
        );
        setAnswers(parseAnswers(data.myResponse.role));
      }
    }
    setLoading(false);
  }, [outingId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmitRsvp(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);

    const res = await fetch(`/api/outings/${outingId}/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        participant_name: participantName,
        participant_type: participantType,
        rsvp_status: rsvpStatus,
        patrol_name: answers.patrol ?? "",
        answers,
      }),
    });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setError(data.error || "Failed to submit RSVP");
      return;
    }
    setNotice("Your RSVP response has been saved!");
    load();
  }

  async function saveManageSettings(
    updatedForm?: RsvpFormConfig,
    updatedSpls?: string[]
  ) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/rsvp`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rsvpForm: updatedForm ?? rsvpForm,
        ...(isAdmin ? { splUserIds: updatedSpls ?? splUserIds } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to save RSVP settings");
      return;
    }
    setNotice("RSVP form & SPL settings saved.");
    load();
  }

  function addCustomField() {
    if (!rsvpForm || !newFieldLabel.trim()) return;
    const id = newFieldLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    const field: RsvpField = {
      id: `${id}_${Date.now().toString().slice(-4)}`,
      label: newFieldLabel.trim(),
      type: newFieldType,
      required: newFieldRequired,
      options:
        newFieldType === "select"
          ? newFieldOptions
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
    };
    setRsvpForm({ ...rsvpForm, fields: [...rsvpForm.fields, field] });
    setNewFieldLabel("");
    setNewFieldOptions("");
    setNewFieldRequired(false);
  }

  function exportCsv() {
    if (!rsvpForm) return;
    const headers = [
      "Participant Name",
      "Type",
      "RSVP Status",
      "Submitted By",
      ...rsvpForm.fields.map((f) => f.label),
      "Submitted At",
    ];
    const rows = responses.map((r) => {
      const ans = parseAnswers(r.role);
      return [
        r.participant_name,
        r.participant_type,
        r.rsvp_status,
        r.user?.full_name || "",
        ...rsvpForm.fields.map((f) => ans[f.id] ?? ""),
        new Date(r.created_at).toLocaleString(),
      ];
    });
    const escape = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `outing-rsvp-${outingId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Loading RSVP...</div>;
  }

  if (mode === "member") {
    if (!rsvpForm?.enabled) {
      return (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          The RSVP form for this outing is not open yet. Please check back later or contact
          your Senior Patrol Leader / Scoutmaster.
        </div>
      );
    }

    return (
      <form
        onSubmit={handleSubmitRsvp}
        className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
      >
        <div>
          <h3 className="text-lg font-bold text-slate-900">{rsvpForm.title}</h3>
          {rsvpForm.instructions && (
            <p className="mt-1 text-sm text-slate-600">{rsvpForm.instructions}</p>
          )}
        </div>

        {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        {notice && (
          <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" /> {notice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">
              Scout / Participant Full Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Alex Smith"
              value={participantName}
              onChange={(e) => setParticipantName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Participant Type *
            </label>
            <select
              value={participantType}
              onChange={(e) => setParticipantType(e.target.value as "scout" | "adult")}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="scout">Scout</option>
              <option value="adult">Adult Leader / Parent</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Attending? *
            </label>
            <select
              value={rsvpStatus}
              onChange={(e) =>
                setRsvpStatus(e.target.value as "confirmed" | "declined")
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="confirmed">Yes — Attending</option>
              <option value="declined">No — Cannot Attend</option>
            </select>
          </div>

          {rsvpForm.fields.map((field) => (
            <div
              key={field.id}
              className={field.type === "textarea" ? "sm:col-span-2" : ""}
            >
              <label className="block text-xs font-medium text-slate-700">
                {field.label} {field.required && "*"}
              </label>
              {field.type === "textarea" ? (
                <textarea
                  rows={2}
                  required={field.required}
                  placeholder={field.placeholder}
                  value={answers[field.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [field.id]: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              ) : field.type === "select" ? (
                <select
                  required={field.required}
                  value={answers[field.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [field.id]: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select an option...</option>
                  {(field.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required={field.required}
                  placeholder={field.placeholder}
                  value={answers[field.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [field.id]: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              )}
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          {submitting ? "Saving..." : "Submit RSVP"}
        </button>
      </form>
    );
  }

  // Manage Mode (SPL, Scoutmaster, Troop Admin, Super Admin)
  if (!canManageRsvp || !rsvpForm) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-rose-600">
        Only assigned Senior Patrol Leaders, Scoutmasters, or Troop Admins can manage RSVP
        forms and view all responses.
      </div>
    );
  }

  const confirmedScouts = responses.filter(
    (r) => r.rsvp_status === "confirmed" && r.participant_type === "scout"
  ).length;
  const confirmedAdults = responses.filter(
    (r) => r.rsvp_status === "confirmed" && r.participant_type === "adult"
  ).length;
  const declinedCount = responses.filter((r) => r.rsvp_status === "declined").length;

  return (
    <div className="space-y-6">
      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>
      )}

      {/* Assign Senior Patrol Leaders (Admins / Scoutmaster only) */}
      {isAdmin && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="font-semibold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-700" />
            Assigned Senior Patrol Leaders (SPLs)
          </h3>
          <p className="text-xs text-slate-500">
            Assigned SPLs can build/edit the RSVP form and view all Scout RSVP responses for this outing.
          </p>
          <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {splCandidates.map((u) => {
              const checked = splUserIds.includes(u.id);
              return (
                <label
                  key={u.id}
                  className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...splUserIds, u.id]
                        : splUserIds.filter((id) => id !== u.id);
                      setSplUserIds(next);
                    }}
                  />
                  <span className="font-medium">{u.full_name}</span>
                  <span className="text-slate-400 truncate">({u.email})</span>
                </label>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => saveManageSettings(rsvpForm, splUserIds)}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
          >
            Save Assigned SPLs
          </button>
        </section>
      )}

      {/* RSVP Form Builder */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-emerald-700" />
            RSVP Form Builder
          </h3>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={rsvpForm.enabled}
              onChange={(e) =>
                setRsvpForm({ ...rsvpForm, enabled: e.target.checked })
              }
            />
            RSVP Form Open to Members
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">Form Title</label>
            <input
              type="text"
              value={rsvpForm.title}
              onChange={(e) => setRsvpForm({ ...rsvpForm, title: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Instructions</label>
            <input
              type="text"
              value={rsvpForm.instructions}
              onChange={(e) =>
                setRsvpForm({ ...rsvpForm, instructions: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {rsvpForm.fields.map((f, idx) => (
            <div key={f.id} className="flex items-center justify-between gap-2 p-2.5 text-xs">
              <div>
                <span className="font-medium text-slate-900">{f.label}</span>
                <span className="ml-2 text-slate-400">({f.type})</span>
                {f.required && (
                  <span className="ml-2 text-emerald-700 font-medium">Required</span>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  setRsvpForm({
                    ...rsvpForm,
                    fields: rsvpForm.fields.filter((_, i) => i !== idx),
                  })
                }
                className="text-slate-400 hover:text-rose-600"
                title="Remove field"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[11px] font-medium text-slate-600">
              Add Custom Question
            </label>
            <input
              type="text"
              placeholder="e.g. Swimming ability / Medical form on file?"
              value={newFieldLabel}
              onChange={(e) => setNewFieldLabel(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600">Type</label>
            <select
              value={newFieldType}
              onChange={(e) =>
                setNewFieldType(e.target.value as "text" | "textarea" | "select")
              }
              className="mt-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="text">Short Text</option>
              <option value="textarea">Long Text</option>
              <option value="select">Dropdown</option>
            </select>
          </div>
          {newFieldType === "select" && (
            <div className="min-w-[180px]">
              <label className="block text-[11px] font-medium text-slate-600">
                Options (comma-separated)
              </label>
              <input
                type="text"
                placeholder="Yes, No, Maybe"
                value={newFieldOptions}
                onChange={(e) => setNewFieldOptions(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          )}
          <label className="flex items-center gap-1 text-xs text-slate-700 pb-1.5">
            <input
              type="checkbox"
              checked={newFieldRequired}
              onChange={(e) => setNewFieldRequired(e.target.checked)}
            />
            Required
          </label>
          <button
            type="button"
            onClick={addCustomField}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5" /> Add Field
          </button>
        </div>

        <button
          type="button"
          onClick={() => saveManageSettings(rsvpForm, splUserIds)}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
        >
          Save RSVP Form
        </button>
      </section>

      {/* Tabular RSVP Responses */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-900">
              RSVP Responses ({responses.length})
            </h3>
            <p className="text-xs text-slate-500">
              {confirmedScouts} Scouts confirmed • {confirmedAdults} Adults confirmed •{" "}
              {declinedCount} Declined
            </p>
          </div>
          {responses.length > 0 && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Participant</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Submitted By</th>
                {rsvpForm.fields.map((f) => (
                  <th key={f.id} className="px-3 py-2">
                    {f.label}
                  </th>
                ))}
                <th className="px-3 py-2">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {responses.length === 0 ? (
                <tr>
                  <td
                    colSpan={5 + rsvpForm.fields.length}
                    className="px-3 py-6 text-center text-slate-500"
                  >
                    No RSVP responses submitted yet.
                  </td>
                </tr>
              ) : (
                responses.map((r) => {
                  const ans = parseAnswers(r.role);
                  return (
                    <tr key={r.id}>
                      <td className="px-3 py-2.5 font-medium text-slate-900">
                        {r.participant_name}
                      </td>
                      <td className="px-3 py-2.5 capitalize">{r.participant_type}</td>
                      <td className="px-3 py-2.5">
                        <Badge
                          variant={
                            r.rsvp_status === "confirmed"
                              ? "green"
                              : r.rsvp_status === "declined"
                              ? "red"
                              : "amber"
                          }
                        >
                          {r.rsvp_status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <UserTag user={r.user} fallback="Member" />
                      </td>
                      {rsvpForm.fields.map((f) => (
                        <td key={f.id} className="px-3 py-2.5 text-slate-600">
                          {ans[f.id] || "—"}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-slate-400">
                        {new Date(r.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
