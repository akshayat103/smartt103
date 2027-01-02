"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, UserCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui";
import {
  ALL_NEW_HIRE_STEP_IDS,
  NEW_HIRE_SECTIONS,
} from "@/lib/new-hire-checklist";

interface NewHireProgressRow {
  id: string;
  full_name: string;
  email: string;
  status: string;
  completedIds: string[];
  updatedAt: string | null;
}

export default function NewHirePage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [canReviewNewHires, setCanReviewNewHires] = useState(false);
  const [newHires, setNewHires] = useState<NewHireProgressRow[]>([]);
  const [selectedHireId, setSelectedHireId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/new-hire", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) {
      setCompletedIds(data.completedIds ?? []);
      setCanReviewNewHires(Boolean(data.canReviewNewHires));
      const list: NewHireProgressRow[] = data.newHires ?? [];
      setNewHires(list);
      if (list.length > 0 && !selectedHireId) {
        setSelectedHireId(list[0].id);
      }
    }
    setLoading(false);
  }, [selectedHireId]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleStep(stepId: string) {
    const next = completedIds.includes(stepId)
      ? completedIds.filter((id) => id !== stepId)
      : [...completedIds, stepId];
    setCompletedIds(next);
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await fetch("/api/new-hire", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completedIds: next }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Failed to save progress");
      return;
    }
    setNotice("Progress saved!");
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Loading New Hire checklist...</div>;
  }

  const totalSteps = ALL_NEW_HIRE_STEP_IDS.length;

  // Admin / Scoutmaster view: list of New Hires in progress + click name to view progress
  if (canReviewNewHires) {
    const selectedHire = newHires.find((h) => h.id === selectedHireId) ?? null;
    const selectedSet = new Set(selectedHire?.completedIds ?? []);

    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">New Hire Onboarding</h2>
          <p className="text-sm text-slate-500">
            Track new Freshman members&apos; progress through Adult and Scout registration steps.
          </p>
        </div>

        {newHires.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No Freshman / New Hire members are currently in progress. Assign the{" "}
            <strong>Freshman</strong> role to a new member in Administration to track their onboarding.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Left: List of New Hires */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <h3 className="font-semibold text-slate-900 flex items-center gap-2 text-sm">
                <Users className="h-4 w-4 text-emerald-700" />
                New Hires in Progress ({newHires.length})
              </h3>
              <div className="space-y-2">
                {newHires.map((h) => {
                  const pct = Math.round((h.completedIds.length / totalSteps) * 100);
                  const isSelected = h.id === selectedHireId;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setSelectedHireId(h.id)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        isSelected
                          ? "border-emerald-600 bg-emerald-50"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900">
                          {h.full_name}
                        </span>
                        <Badge variant={pct === 100 ? "green" : "amber"}>
                          {h.completedIds.length}/{totalSteps}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500 truncate">{h.email}</p>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Right: Individual Progress Detail */}
            <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
              {selectedHire ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                        <UserCheck className="h-5 w-5 text-emerald-700" />
                        {selectedHire.full_name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {selectedHire.email}
                        {selectedHire.updatedAt &&
                          ` • Last updated ${new Date(selectedHire.updatedAt).toLocaleString()}`}
                      </p>
                    </div>
                    <Badge
                      variant={
                        selectedHire.completedIds.length === totalSteps ? "green" : "blue"
                      }
                    >
                      {selectedHire.completedIds.length} of {totalSteps} steps completed
                    </Badge>
                  </div>

                  {NEW_HIRE_SECTIONS.map((sec) => (
                    <div key={sec.id} className="space-y-2.5">
                      <div>
                        <h4 className="font-semibold text-sm text-slate-900">{sec.title}</h4>
                        {sec.subtitle && (
                          <p className="text-xs text-slate-500">{sec.subtitle}</p>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {sec.steps.map((st) => {
                          const done = selectedSet.has(st.id);
                          return (
                            <div
                              key={st.id}
                              className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                                done
                                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                                  : "border-slate-200 bg-slate-50/50 text-slate-700"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={done}
                                readOnly
                                className="mt-0.5 pointer-events-none"
                              />
                              <span className={done ? "line-through text-slate-500" : ""}>
                                {st.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <p className="text-sm text-slate-500">
                  Select a New Hire on the left to view their onboarding progress.
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    );
  }

  // Freshman View: Interactive Onboarding Checklist
  const pct = Math.round((completedIds.length / totalSteps) * 100);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              Welcome to Troop 103 — New Hire Checklist
            </h2>
            <p className="text-sm text-slate-600">
              Complete each step below for Adult &amp; Scout registration and check it off as you finish. Your progress is saved automatically.
            </p>
          </div>
          <Badge variant={pct === 100 ? "green" : "blue"}>
            {completedIds.length} / {totalSteps} Completed ({pct}%)
          </Badge>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        {saving && <p className="text-xs text-slate-500">Saving progress...</p>}
        {notice && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" /> {notice}
          </p>
        )}
        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
      </div>

      {NEW_HIRE_SECTIONS.map((sec) => (
        <section
          key={sec.id}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-lg font-bold text-slate-900">{sec.title}</h3>
            {sec.subtitle && (
              <p className="text-xs font-medium text-slate-500 mt-0.5">{sec.subtitle}</p>
            )}
          </div>

          <div className="space-y-3">
            {sec.steps.map((st) => {
              const checked = completedIds.includes(st.id);
              return (
                <div
                  key={st.id}
                  className={`rounded-lg border p-3.5 transition ${
                    checked
                      ? "border-emerald-300 bg-emerald-50/50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleStep(st.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <div className="space-y-1 text-sm">
                      <div
                        className={`font-medium ${
                          checked ? "line-through text-slate-500" : "text-slate-900"
                        }`}
                      >
                        {st.label}
                      </div>
                      {st.details && (
                        <p className="text-xs text-slate-600 leading-relaxed">{st.details}</p>
                      )}
                      {st.note && (
                        <p className="rounded bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 border border-amber-200">
                          {st.note}
                        </p>
                      )}
                      {st.links && st.links.length > 0 && (
                        <div className="flex flex-wrap gap-3 pt-0.5">
                          {st.links.map((lk) => (
                            <a
                              key={lk.url}
                              href={lk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                            >
                              {lk.label} <ExternalLink className="h-3 w-3" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </label>
                </div>
              );
            })}
          </div>

          {sec.footerNote && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-900">
              {sec.footerNote}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
