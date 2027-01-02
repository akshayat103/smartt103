"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileUp,
  Mail,
  UserCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui";
import {
  ALL_NEW_HIRE_STEP_IDS,
  MEMBERSHIP_TEAM_CONTACTS,
  NEW_HIRE_SECTIONS,
} from "@/lib/new-hire-checklist";

interface NewHireProgressRow {
  id: string;
  full_name: string;
  email: string;
  status: string;
  completedIds: string[];
  driveLink?: string;
  scoutName?: string;
  scoutEmail?: string;
  adultBsaId?: string;
  scoutBsaId?: string;
  updatedAt: string | null;
}

export default function NewHirePage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [driveLink, setDriveLink] = useState("");
  const [scoutName, setScoutName] = useState("");
  const [scoutEmail, setScoutEmail] = useState("");
  const [adultBsaId, setAdultBsaId] = useState("");
  const [scoutBsaId, setScoutBsaId] = useState("");
  const [canReviewNewHires, setCanReviewNewHires] = useState(false);
  const [newHires, setNewHires] = useState<NewHireProgressRow[]>([]);
  const [selectedHireId, setSelectedHireId] = useState<string | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    section_0_drive: true,
    section_1_adult: true,
    section_2_scout: true,
    section_3_purchases: true,
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/new-hire", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) {
      setCompletedIds(data.completedIds ?? []);
      setDriveLink(typeof data.driveLink === "string" ? data.driveLink : "");
      setScoutName(typeof data.scoutName === "string" ? data.scoutName : "");
      setScoutEmail(typeof data.scoutEmail === "string" ? data.scoutEmail : "");
      setAdultBsaId(typeof data.adultBsaId === "string" ? data.adultBsaId : "");
      setScoutBsaId(typeof data.scoutBsaId === "string" ? data.scoutBsaId : "");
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

  function toggleSection(secId: string) {
    setExpandedSections((prev) => ({ ...prev, [secId]: !prev[secId] }));
  }

  async function saveProgress(
    nextCompletedIds: string[],
    nextDriveLink: string,
    nextScoutName = scoutName,
    nextScoutEmail = scoutEmail,
    nextAdultBsaId = adultBsaId,
    nextScoutBsaId = scoutBsaId
  ) {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await fetch("/api/new-hire", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        completedIds: nextCompletedIds,
        driveLink: nextDriveLink,
        scoutName: nextScoutName,
        scoutEmail: nextScoutEmail,
        adultBsaId: nextAdultBsaId,
        scoutBsaId: nextScoutBsaId,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Failed to save progress");
      return false;
    }
    setNotice("Progress saved!");
    return true;
  }

  async function toggleStep(stepId: string) {
    const isChecking = !completedIds.includes(stepId);
    if (stepId === "drive_1_setup" && isChecking && !driveLink.trim()) {
      setError("Please paste your Google Drive folder link before checking this step.");
      setNotice(null);
      return;
    }
    if (stepId === "scout_0_info" && isChecking && (!scoutName.trim() || !scoutEmail.trim())) {
      setError("Please enter Scout's Name and Email before checking this step.");
      setNotice(null);
      return;
    }
    const next = isChecking
      ? [...completedIds, stepId]
      : completedIds.filter((id) => id !== stepId);
    setCompletedIds(next);

    // For BSA ID steps, checking reveals the BSA ID field; only persist once BSA ID is entered
    if (stepId === "adult_3_application" && isChecking && !adultBsaId.trim()) {
      setError("Please enter the Adult BSA ID below and click Save BSA ID.");
      setNotice(null);
      return;
    }
    if (stepId === "scout_2_application" && isChecking && !scoutBsaId.trim()) {
      setError("Please enter the Scout BSA ID below and click Save BSA ID.");
      setNotice(null);
      return;
    }

    await saveProgress(next, driveLink, scoutName, scoutEmail, adultBsaId, scoutBsaId);
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Loading New Hire checklist...</div>;
  }

  const totalSteps = ALL_NEW_HIRE_STEP_IDS.length;

  const membershipTeamBanner = (
    <section
      id="membership-team"
      className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <h3 className="text-sm font-bold text-emerald-950 flex items-center gap-2">
          <Mail className="h-4 w-4 text-emerald-700" />
          Troop 103 Membership Team
        </h3>
        <span className="text-xs text-emerald-800">
          Share your Google Drive folder &amp; forward registration invoices here
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {MEMBERSHIP_TEAM_CONTACTS.map((c) => (
          <div
            key={c.email}
            className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs"
          >
            <div>
              <p className="font-semibold text-slate-900">{c.name}</p>
              {c.note && <p className="text-[11px] text-slate-500">{c.note}</p>}
            </div>
            <a
              href={`mailto:${c.email}`}
              className="font-medium text-emerald-700 hover:underline"
            >
              {c.email}
            </a>
          </div>
        ))}
      </div>
    </section>
  );

  // Admin / Scoutmaster view: list of New Hires in progress + click name to view progress
  if (canReviewNewHires) {
    const selectedHire = newHires.find((h) => h.id === selectedHireId) ?? null;
    const selectedSet = new Set(selectedHire?.completedIds ?? []);

    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">New Hire Onboarding</h2>
          <p className="text-sm text-slate-500">
            Track new Freshman members&apos; progress through Google Drive setup, Adult &amp; Scout registration, and Purchases.
          </p>
        </div>

        {membershipTeamBanner}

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
            <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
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
                      {(selectedHire.scoutName || selectedHire.scoutEmail) && (
                        <p className="mt-1 text-xs text-slate-700">
                          <strong>Scout:</strong> {selectedHire.scoutName || "—"}
                          {selectedHire.scoutEmail ? ` (${selectedHire.scoutEmail})` : ""}
                        </p>
                      )}
                      {(selectedHire.adultBsaId || selectedHire.scoutBsaId) && (
                        <p className="mt-0.5 text-xs text-slate-700">
                          {selectedHire.adultBsaId && (
                            <span className="mr-3">
                              <strong>Adult BSA ID:</strong> {selectedHire.adultBsaId}
                            </span>
                          )}
                          {selectedHire.scoutBsaId && (
                            <span>
                              <strong>Scout BSA ID:</strong> {selectedHire.scoutBsaId}
                            </span>
                          )}
                        </p>
                      )}
                      {selectedHire.driveLink && (
                        <a
                          href={selectedHire.driveLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                        >
                          Google Drive Folder <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <Badge
                      variant={
                        selectedHire.completedIds.length === totalSteps ? "green" : "blue"
                      }
                    >
                      {selectedHire.completedIds.length} / {totalSteps} steps completed
                    </Badge>
                  </div>

                  {NEW_HIRE_SECTIONS.map((sec) => {
                    const secDone = sec.steps.filter((st) => selectedSet.has(st.id)).length;
                    const secTotal = sec.steps.length;
                    const isOpen = expandedSections[sec.id] ?? true;

                    return (
                      <div
                        key={sec.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/40"
                      >
                        <button
                          type="button"
                          onClick={() => toggleSection(sec.id)}
                          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
                        >
                          <div className="flex items-center gap-2">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4 text-slate-500" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-slate-500" />
                            )}
                            <div>
                              <h4 className="font-semibold text-sm text-slate-900">{sec.title}</h4>
                              {sec.subtitle && (
                                <p className="text-xs text-slate-500">{sec.subtitle}</p>
                              )}
                            </div>
                          </div>
                          <Badge variant={secDone === secTotal ? "green" : "amber"}>
                            {secDone}/{secTotal}
                          </Badge>
                        </button>

                        {isOpen && (
                          <div className="space-y-1.5 border-t border-slate-200 bg-white p-3">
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
                                  <div className="space-y-0.5">
                                    <span className={done ? "line-through text-slate-500" : ""}>
                                      {st.label}
                                    </span>
                                    {st.recommendedFileName && (
                                      <p className="text-[11px] text-slate-500">
                                        File: <code>{st.recommendedFileName}</code>
                                        {st.driveSubfolder ? ` (${st.driveSubfolder})` : ""}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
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
              Complete each step below and check it off as you finish. Your progress is saved automatically.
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

      {membershipTeamBanner}

      {NEW_HIRE_SECTIONS.map((sec) => {
        const secDone = sec.steps.filter((st) => completedIds.includes(st.id)).length;
        const secTotal = sec.steps.length;
        const isOpen = expandedSections[sec.id] ?? true;

        return (
          <section
            key={sec.id}
            className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden"
          >
            <button
              type="button"
              onClick={() => toggleSection(sec.id)}
              className="flex w-full items-center justify-between gap-3 p-5 text-left hover:bg-slate-50/70 transition"
            >
              <div className="flex items-center gap-2.5">
                {isOpen ? (
                  <ChevronDown className="h-5 w-5 text-slate-500 shrink-0" />
                ) : (
                  <ChevronRight className="h-5 w-5 text-slate-500 shrink-0" />
                )}
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{sec.title}</h3>
                  {sec.subtitle && (
                    <p className="text-xs font-medium text-slate-500 mt-0.5">{sec.subtitle}</p>
                  )}
                </div>
              </div>
              <Badge variant={secDone === secTotal ? "green" : "amber"}>
                {secDone}/{secTotal}
              </Badge>
            </button>

            {isOpen && (
              <div className="border-t border-slate-100 p-5 space-y-3">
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
                        <div className="space-y-1.5 text-sm">
                          <div
                            className={`font-medium ${
                              checked ? "line-through text-slate-500" : "text-slate-900"
                            }`}
                          >
                            {st.label}
                            {st.mentionsMembershipTeam && (
                              <>
                                {" "}
                                (
                                <a
                                  href="#membership-team"
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-emerald-700 underline hover:text-emerald-800"
                                >
                                  View Membership Team
                                </a>
                                )
                              </>
                            )}
                          </div>
                          {st.details && (
                            <p className="text-xs text-slate-600 leading-relaxed">{st.details}</p>
                          )}
                          {st.id === "scout_0_info" && (
                            <div
                              className="mt-2 flex flex-wrap items-center gap-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                value={scoutName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setScoutName(val);
                                  if (!val.trim() && completedIds.includes("scout_0_info")) {
                                    setCompletedIds(
                                      completedIds.filter((id) => id !== "scout_0_info")
                                    );
                                  }
                                }}
                                placeholder="Scout Full Name *"
                                className="flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                              />
                              <input
                                type="email"
                                value={scoutEmail}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setScoutEmail(val);
                                  if (!val.trim() && completedIds.includes("scout_0_info")) {
                                    setCompletedIds(
                                      completedIds.filter((id) => id !== "scout_0_info")
                                    );
                                  }
                                }}
                                placeholder="Scout Email *"
                                className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={saving || !scoutName.trim() || !scoutEmail.trim()}
                                onClick={() =>
                                  saveProgress(completedIds, driveLink, scoutName, scoutEmail)
                                }
                                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                              >
                                Save Scout Info
                              </button>
                            </div>
                          )}
                          {(st.id === "adult_3_application" || st.id === "scout_2_application") &&
                            checked && (
                              <div
                                className="mt-2 flex flex-wrap items-center gap-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="text"
                                  value={
                                    st.id === "adult_3_application" ? adultBsaId : scoutBsaId
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (st.id === "adult_3_application") {
                                      setAdultBsaId(val);
                                    } else {
                                      setScoutBsaId(val);
                                    }
                                  }}
                                  placeholder={
                                    st.id === "adult_3_application"
                                      ? "Enter Adult BSA ID *"
                                      : "Enter Scout BSA ID *"
                                  }
                                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    saving ||
                                    !(st.id === "adult_3_application"
                                      ? adultBsaId.trim()
                                      : scoutBsaId.trim())
                                  }
                                  onClick={() =>
                                    saveProgress(
                                      completedIds,
                                      driveLink,
                                      scoutName,
                                      scoutEmail,
                                      adultBsaId,
                                      scoutBsaId
                                    )
                                  }
                                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                                >
                                  Save BSA ID
                                </button>
                              </div>
                            )}
                          {st.id === "drive_1_setup" && (
                            <div
                              className="mt-2 flex flex-wrap items-center gap-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="url"
                                value={driveLink}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDriveLink(val);
                                  if (!val.trim() && completedIds.includes("drive_1_setup")) {
                                    const unchecked = completedIds.filter(
                                      (id) => id !== "drive_1_setup"
                                    );
                                    setCompletedIds(unchecked);
                                  }
                                }}
                                placeholder="Paste your Google Drive folder link (https://drive.google.com/...) *"
                                className="flex-1 min-w-[260px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={saving || !driveLink.trim()}
                                onClick={() => saveProgress(completedIds, driveLink)}
                                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                              >
                                Save Link
                              </button>
                            </div>
                          )}
                          {st.recommendedFileName && (
                            <p className="inline-flex flex-wrap items-center gap-1.5 rounded bg-sky-50 px-2.5 py-1 text-xs text-sky-900 border border-sky-200">
                              <FileUp className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                              <span>
                                Recommended file name:{" "}
                                <code className="font-semibold">{st.recommendedFileName}</code>
                                {st.driveSubfolder && (
                                  <>
                                    {" "}
                                    → upload to <strong>{st.driveSubfolder}</strong>
                                  </>
                                )}
                              </span>
                            </p>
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

                {sec.footerNote && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-900">
                    {sec.footerNote}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
