"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Download,
  CheckCircle2,
  Users,
  ClipboardList,
  GripVertical,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { Badge, ConfirmModal, UserTag, type UserSummary } from "@/components/ui";
import {
  DEFAULT_RSVP_FIELDS,
  RSVP_TEMPLATE_PACKS,
  type RsvpField,
  type RsvpFieldType,
  type RsvpFormConfig,
} from "@/lib/outing-rsvp";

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
  isRegisteredScout?: boolean;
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

const BASIC_BLOCKS: Array<{
  type: RsvpFieldType;
  label: string;
  defaultTitle: string;
  placeholder?: string;
  options?: string[];
}> = [
  { type: "text", label: "Short Text", defaultTitle: "New Question", placeholder: "Your answer" },
  { type: "email", label: "Email", defaultTitle: "Email Address", placeholder: "name@example.com" },
  { type: "tel", label: "Phone Number", defaultTitle: "Phone Number", placeholder: "(555) 123-4567" },
  { type: "number", label: "Number", defaultTitle: "Number", placeholder: "0" },
  { type: "textarea", label: "Long Text / Notes", defaultTitle: "Notes", placeholder: "Enter details..." },
  { type: "select", label: "Dropdown Choice", defaultTitle: "Select One", options: ["Yes", "No"] },
  { type: "section", label: "Section Header / Text", defaultTitle: "Section Title" },
];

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
  const [splEmails, setSplEmails] = useState<string[]>([]);
  const [splCandidates, setSplCandidates] = useState<SplCandidate[]>([]);
  const [canManageRsvp, setCanManageRsvp] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loggedInUserEmail, setLoggedInUserEmail] = useState("");
  const [responses, setResponses] = useState<RsvpResponseRow[]>([]);
  const [myResponses, setMyResponses] = useState<RsvpResponseRow[]>([]);
  const [editingResponseId, setEditingResponseId] = useState<string | null>(null);

  // Member submission state
  const [participantType, setParticipantType] = useState<"scout" | "adult">("scout");
  const [rsvpStatus, setRsvpStatus] = useState<"confirmed" | "declined">("confirmed");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentStep, setCurrentStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Drag-and-drop state
  const [dragFieldIndex, setDragFieldIndex] = useState<number | null>(null);
  const [dragPaletteItem, setDragPaletteItem] = useState<
    | { kind: "template"; templateId: string }
    | { kind: "basic"; blockType: RsvpFieldType }
    | null
  >(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rsvpDeadline, setRsvpDeadline] = useState<string>("");
  const [pastDeadline, setPastDeadline] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/outings/${outingId}/rsvp`);
    const data = await res.json();
    if (res.ok) {
      setRsvpForm(data.rsvpForm ?? null);
      setSplUserIds(data.splUserIds ?? []);
      setSplEmails(data.splEmails ?? []);
      setSplCandidates(data.splCandidates ?? []);
      setCanManageRsvp(Boolean(data.canManageRsvp));
      setIsAdmin(Boolean(data.isAdmin));
      setRsvpDeadline(data.rsvpDeadline ?? "");
      setPastDeadline(Boolean(data.pastDeadline));
      setLoggedInUserEmail(data.userEmail ?? "");
      setResponses(data.responses ?? []);
      const mine: RsvpResponseRow[] = data.myResponses ?? (data.myResponse ? [data.myResponse] : []);
      setMyResponses(mine);

      if (mine.length > 0 && !editingResponseId) {
        const first = mine[0];
        setEditingResponseId(first.id);
        setParticipantType(first.participant_type ?? "scout");
        setRsvpStatus(
          first.rsvp_status === "declined" ? "declined" : "confirmed"
        );
        const parsed = parseAnswers(first.role);
        if (!parsed.dietary_restrictions) parsed.dietary_restrictions = "No";
        if (!parsed.parents_email && data.userEmail) parsed.parents_email = data.userEmail;
        setAnswers(parsed);
      } else if (mine.length === 0) {
        setAnswers((prev) => ({
          dietary_restrictions: "No",
          ...(data.userEmail ? { parents_email: data.userEmail } : {}),
          ...prev,
        }));
      }
    }
    setLoading(false);
  }, [outingId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmitRsvp(e: React.FormEvent) {
    e.preventDefault();
    if (!rsvpForm) return;
    setError(null);
    setNotice(null);

    // Validate email fields explicitly
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const f of rsvpForm.fields) {
      if (f.type === "email" && answers[f.id]) {
        if (!emailRegex.test(answers[f.id].trim())) {
          setError(`Please enter a valid email address for "${f.label}".`);
          return;
        }
      }
    }

    const derivedName =
      participantType === "adult"
        ? answers.adult_name?.trim() ||
          answers.parent_signature_name?.trim() ||
          "Adult Member"
        : answers.scout_name?.trim() ||
          answers[
            rsvpForm.fields.find((f) => f.label.toLowerCase().includes("scout name"))
              ?.id ?? ""
          ]?.trim() ||
          "Member";

    setSubmitting(true);
    const res = await fetch(`/api/outings/${outingId}/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        response_id: editingResponseId,
        participant_name: derivedName,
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
    if (data.response?.id) {
      setEditingResponseId(data.response.id);
    }
    setNotice("Your RSVP response has been saved!");
    load();
  }

  function startEditScout(row: RsvpResponseRow) {
    setError(null);
    setNotice(null);
    setEditingResponseId(row.id);
    setParticipantType(row.participant_type ?? "scout");
    setRsvpStatus(row.rsvp_status === "declined" ? "declined" : "confirmed");
    setAnswers(parseAnswers(row.role));
    setCurrentStep(0);
  }

  function startAnotherScout() {
    setError(null);
    setNotice(null);
    setEditingResponseId(null);
    setParticipantType("scout");
    setRsvpStatus("confirmed");

    // Pre-fill shared parent, vehicle, emergency & permission fields from first RSVP
    const base = myResponses[0] ? parseAnswers(myResponses[0].role) : {};
    const sharedKeys = [
      "parents_email",
      "adult_name",
      "adult_phone",
      "attending_driving_choice",
      "seat_belts",
      "vehicle_make_model_year",
      "emergency_contact_name",
      "emergency_contact_number",
      "medical_insurance_company",
      "alternate_pickup",
      "parent_signature_name",
    ];
    const prefilled: Record<string, string> = {
      dietary_restrictions: "No",
      ...(loggedInUserEmail ? { parents_email: loggedInUserEmail } : {}),
    };
    for (const k of sharedKeys) {
      if (base[k]) prefilled[k] = base[k];
    }
    setAnswers(prefilled);
    setCurrentStep(0);
  }

  async function handleCancelRegistration() {
    if (!editingResponseId) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    const res = await fetch(`/api/outings/${outingId}/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "cancel",
        response_id: editingResponseId,
      }),
    });
    const data = await res.json();
    setSubmitting(false);
    setShowCancelConfirm(false);
    if (!res.ok) {
      setError(data.error || "Failed to cancel registration");
      return;
    }
    setRsvpStatus("declined");
    setNotice("Your registration has been cancelled.");
    load();
  }

  async function saveManageSettings(
    updatedForm?: RsvpFormConfig,
    updatedSpls?: string[],
    updatedSplEmails?: string[]
  ) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/rsvp`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rsvpForm: updatedForm ?? rsvpForm,
        ...(isAdmin
          ? {
              splUserIds: updatedSpls ?? splUserIds,
              splEmails: updatedSplEmails ?? splEmails,
            }
          : {}),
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

  function insertFieldsAt(newFields: RsvpField[], atIndex?: number) {
    if (!rsvpForm) return;
    const list = [...rsvpForm.fields];
    const insertIdx = atIndex !== undefined ? atIndex : list.length;
    list.splice(insertIdx, 0, ...newFields);
    setRsvpForm({ ...rsvpForm, fields: list });
  }

  function addTemplatePack(templateId: string, atIndex?: number) {
    const pack = RSVP_TEMPLATE_PACKS.find((p) => p.id === templateId);
    if (!pack) return;
    const stamp = Date.now().toString().slice(-4);
    const created: RsvpField[] = pack.fields.map((f, idx) => ({
      ...f,
      id: `${pack.id}_${idx}_${stamp}`,
    }));
    insertFieldsAt(created, atIndex);
  }

  function addBasicBlock(blockType: RsvpFieldType, atIndex?: number) {
    const def = BASIC_BLOCKS.find((b) => b.type === blockType);
    if (!def) return;
    const field: RsvpField = {
      id: `field_${blockType}_${Date.now().toString().slice(-5)}`,
      label: def.defaultTitle,
      type: def.type,
      required: blockType !== "section",
      placeholder: def.placeholder,
      options: def.options ? [...def.options] : undefined,
    };
    insertFieldsAt([field], atIndex);
  }

  function moveField(fromIdx: number, toIdx: number) {
    if (!rsvpForm || fromIdx === toIdx) return;
    if (toIdx < 0 || toIdx >= rsvpForm.fields.length) return;
    const next = [...rsvpForm.fields];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setRsvpForm({ ...rsvpForm, fields: next });
  }

  function updateField(idx: number, patch: Partial<RsvpField>) {
    if (!rsvpForm) return;
    const next = rsvpForm.fields.map((f, i) => (i === idx ? { ...f, ...patch } : f));
    setRsvpForm({ ...rsvpForm, fields: next });
  }

  function exportCsv() {
    if (!rsvpForm) return;
    const dataFields = rsvpForm.fields.filter((f) => f.type !== "section");
    const headers = [
      "Participant Name",
      "Type",
      "RSVP Status",
      "Submitted By",
      ...dataFields.map((f) => f.label),
      "Submitted At",
    ];
    const rows = responses.map((r) => {
      const ans = parseAnswers(r.role);
      return [
        r.participant_name,
        r.participant_type,
        r.rsvp_status,
        r.user?.full_name || "",
        ...dataFields.map((f) => ans[f.id] ?? ""),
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
          The RSVP form for this outing is not open. Please check back later or contact
          your Senior Patrol Leader / Scoutmaster.
        </div>
      );
    }

    // Group fields into pages split by `section` items
    const pages: Array<{
      title: string;
      helperText?: string;
      fields: RsvpField[];
    }> = [];
    let currentPage: { title: string; helperText?: string; fields: RsvpField[] } = {
      title: "Scout & Contact Info",
      fields: [],
    };
    for (const f of rsvpForm.fields) {
      if (f.type === "section") {
        if (currentPage.fields.length > 0 || currentPage.helperText) {
          pages.push(currentPage);
        }
        currentPage = {
          title: f.label,
          helperText: f.helperText,
          fields: [],
        };
      } else {
        currentPage.fields.push(f);
      }
    }
    if (currentPage.fields.length > 0 || currentPage.helperText || pages.length === 0) {
      pages.push(currentPage);
    }

    const drivingField = rsvpForm.fields.find(
      (f) =>
        f.id.includes("attending_driving_choice") ||
        f.label.toLowerCase().includes("my scout is attending and i will")
    );
    const drivingChoice = drivingField ? (answers[drivingField.id] ?? "") : "";
    const isParentDriving = drivingChoice.startsWith("Drive");
    const leadershipField = rsvpForm.fields.find(
      (f) =>
        f.id === "leadership_role" ||
        f.label.toLowerCase().includes("patrol leader") ||
        f.label.toLowerCase().includes("lead the event")
    );
    const leadershipChoice = leadershipField
      ? (answers[leadershipField.id] ?? "").trim()
      : (answers["leadership_role"] ?? "").trim();

    function isFieldVisible(f: RsvpField): boolean {
      const lower = f.label.toLowerCase();
      if (participantType === "adult") {
        if (
          f.id === "scout_name" ||
          f.id === "scout_email" ||
          f.id === "leadership_role" ||
          f.id === "scout_rank" ||
          f.id === "parent_signature_name" ||
          lower.includes("scout name") ||
          lower === "email" ||
          lower.includes("patrol leader") ||
          lower === "scout rank" ||
          lower.includes("parent name")
        ) {
          return false;
        }
      }
      if (
        f.id === "scout_rank" ||
        lower === "scout rank"
      ) {
        return (
          participantType === "scout" &&
          Boolean(leadershipChoice) &&
          leadershipChoice !== "None at all" &&
          leadershipChoice !== "No"
        );
      }
      if (
        f.id.includes("seat_belts") ||
        f.id.includes("vehicle_make_model_year") ||
        lower.includes("seat belt") ||
        lower.includes("make / model / year")
      ) {
        return isParentDriving;
      }
      return true;
    }

    const visiblePages = pages.filter((pg) => {
      if (
        participantType === "adult" &&
        pg.title.toLowerCase().includes("parent permission")
      ) {
        return false;
      }
      return pg.fields.some((f) => isFieldVisible(f));
    });
    const activePages = visiblePages.length > 0 ? visiblePages : pages;
    const activeSafeStep = Math.min(currentStep, activePages.length - 1);
    const activePageFinal = activePages[activeSafeStep];
    const isLastStepFinal = activeSafeStep === activePages.length - 1;

    function isFieldRequired(f: RsvpField): boolean {
      if (!isFieldVisible(f)) return false;
      const lower = f.label.toLowerCase();
      if (participantType === "adult" && f.id === "adult_name") {
        return true;
      }
      if (
        f.id === "scout_name" ||
        f.id === "scout_email" ||
        f.id === "emergency_contact_name" ||
        f.id === "emergency_contact_number" ||
        f.id === "seat_belts" ||
        f.id === "vehicle_make_model_year" ||
        f.id === "leadership_role" ||
        f.id === "scout_rank" ||
        lower.includes("scout name") ||
        lower === "email" ||
        lower.includes("emergency contact") ||
        lower.includes("seat belt") ||
        lower.includes("make / model / year") ||
        lower.includes("patrol leader") ||
        lower === "scout rank"
      ) {
        return true;
      }
      return f.required;
    }

    function validatePage(pageFields: RsvpField[]): string | null {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      for (const f of pageFields) {
        if (!isFieldVisible(f)) continue;
        const val = (answers[f.id] ?? "").trim();
        if (isFieldRequired(f) && !val) {
          return `Please fill out "${f.label}".`;
        }
        if (f.type === "email" && val && !emailRegex.test(val)) {
          return `Please enter a valid email address for "${f.label}".`;
        }
      }
      return null;
    }

    function handleNext(e: React.MouseEvent<HTMLButtonElement>) {
      e.preventDefault();
      e.stopPropagation();
      const errMsg = validatePage(activePageFinal.fields);
      if (errMsg) {
        setError(errMsg);
        return;
      }
      setError(null);
      setCurrentStep((s) => Math.min(s + 1, activePages.length - 1));
    }

    return (
      <div className="mx-auto w-full max-w-3xl space-y-4">
        {pastDeadline && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <strong>Registration Deadline Passed ({rsvpDeadline}):</strong> You can no longer submit or re-register through this form. If you need to register, please contact the SPL of this event.
          </div>
        )}
        {myResponses.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  My Family&apos;s RSVPs ({myResponses.length})
                </h4>
                <p className="text-xs text-slate-500">
                  Select a Scout to view or edit their RSVP, or register another Scout.
                </p>
              </div>
              {!pastDeadline && (
                <button
                  type="button"
                  onClick={startAnotherScout}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Register Another Scout
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {myResponses.map((row, idx) => {
                const isSelected = editingResponseId === row.id;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => startEditScout(row)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isSelected
                        ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span>
                      Scout #{idx + 1}: {row.participant_name}
                    </span>
                    <Badge variant={row.rsvp_status === "declined" ? "red" : "green"}>
                      {row.rsvp_status === "declined" ? "Backed-off" : "Saved"}
                    </Badge>
                  </button>
                );
              })}
              {editingResponseId === null && (
                <span className="inline-flex items-center rounded-lg border border-dashed border-emerald-500 bg-emerald-50/50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                  New Scout #{myResponses.length + 1} (Draft)
                </span>
              )}
            </div>
          </div>
        )}

      <form
        onSubmit={handleSubmitRsvp}
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{rsvpForm.title}</h3>
            {rsvpForm.instructions && (
              <p className="mt-1 text-sm text-slate-600">{rsvpForm.instructions}</p>
            )}
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            Step {activeSafeStep + 1} of {activePages.length}
          </span>
        </div>

        {/* Step progress bar */}
        <div className="flex gap-1.5">
          {activePages.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                if (idx <= activeSafeStep) {
                  setError(null);
                  setCurrentStep(idx);
                }
              }}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                idx <= activeSafeStep ? "bg-emerald-700" : "bg-slate-200"
              }`}
              title={p.title}
            />
          ))}
        </div>

        <div className="rounded-lg bg-slate-50 p-4 space-y-1">
          <h4 className="text-sm font-bold text-slate-900">{activePageFinal.title}</h4>
          {activePageFinal.helperText && (
            <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
              {activePageFinal.helperText}
            </p>
          )}
        </div>

        {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        {notice && (
          <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" /> {notice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {activePageFinal.fields.filter(isFieldVisible).map((field) => {
            const required = isFieldRequired(field);
            return (
            <div
              key={field.id}
              className={
                field.type === "textarea" || field.label.length > 55
                  ? "sm:col-span-2"
                  : ""
              }
            >
              <label className="block text-xs font-medium text-slate-700">
                {field.label} {required && <span className="text-rose-600">*</span>}
              </label>
              {field.type === "textarea" ? (
                <textarea
                  rows={2}
                  required={required}
                  placeholder={field.placeholder}
                  value={answers[field.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [field.id]: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              ) : field.type === "select" ? (
                <select
                  required={required}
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
                  type={field.type}
                  required={required}
                  placeholder={field.placeholder}
                  value={answers[field.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [field.id]: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              )}
            </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={activeSafeStep === 0}
              onClick={() => {
                setError(null);
                setCurrentStep((s) => Math.max(0, s - 1));
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              &larr; Back
            </button>
            {editingResponseId && rsvpStatus === "confirmed" && (
              <button
                type="button"
                onClick={() => {
                  if (pastDeadline) {
                    setShowCancelConfirm(true);
                  } else {
                    handleCancelRegistration();
                  }
                }}
                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
              >
                Back Off Registration
              </button>
            )}
          </div>

          {!isLastStepFinal ? (
            <button
              key="rsvp-next-btn"
              type="button"
              onClick={handleNext}
              className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Next &rarr;
            </button>
          ) : !pastDeadline ? (
            <button
              key="rsvp-submit-btn"
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : rsvpStatus === "declined"
                  ? "Re-submit Registration"
                  : "Submit RSVP"}
            </button>
          ) : null}
        </div>
      </form>

      <ConfirmModal
        open={showCancelConfirm}
        danger
        title="Cancel Registration After Deadline?"
        message="The registration deadline has passed. If you cancel your registration now, you will NOT be able to sign up again through this form and will have to contact the SPL of this event to register again."
        confirmLabel="Yes, Cancel Registration"
        onCancel={() => setShowCancelConfirm(false)}
        onConfirm={handleCancelRegistration}
      />
      </div>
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

  const dataFields = rsvpForm.fields.filter((f) => f.type !== "section");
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
            Pick an SPL from registered Scouts (or active troop members). Assigned SPLs can design the RSVP form, toggle it open/closed, and assign Scouts to patrols.
          </p>
          <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {splCandidates.map((u) => {
              const normEmail = u.email.trim().toLowerCase();
              const checked =
                splUserIds.includes(u.id) ||
                (Boolean(normEmail) && splEmails.includes(normEmail));
              return (
                <label
                  key={`${u.id}-${u.email}`}
                  className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        if (!u.isRegisteredScout && !splUserIds.includes(u.id)) {
                          setSplUserIds([...splUserIds, u.id]);
                        }
                        if (normEmail && !splEmails.includes(normEmail)) {
                          setSplEmails([...splEmails, normEmail]);
                        }
                      } else {
                        setSplUserIds(splUserIds.filter((id) => id !== u.id));
                        if (normEmail) {
                          setSplEmails(splEmails.filter((em) => em !== normEmail));
                        }
                      }
                    }}
                  />
                  <span className="font-medium">{u.full_name}</span>
                  {u.isRegisteredScout && <Badge variant="green">Registered Scout</Badge>}
                  <span className="text-slate-400 truncate">({u.email || "no email"})</span>
                </label>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => saveManageSettings(rsvpForm, splUserIds, splEmails)}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
          >
            Save Assigned SPLs
          </button>
        </section>
      )}

      {/* Kid-Friendly Visual Drag-and-Drop RSVP Form Designer */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-slate-900 flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-emerald-700" />
              Visual RSVP Form Designer
            </h3>
            <p className="text-xs text-slate-500">
              Drag &amp; drop blocks from the left (or click + Add) into your form, and drag items to reorder.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() =>
                setRsvpForm({ ...rsvpForm, fields: [...DEFAULT_RSVP_FIELDS] })
              }
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Load 5-Page Scouting Template
            </button>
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

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Left Palette */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Ready-to-Use Scouting Sections
              </h4>
              <div className="space-y-2">
                {RSVP_TEMPLATE_PACKS.map((pack) => (
                  <div
                    key={pack.id}
                    draggable
                    onDragStart={() => {
                      setDragPaletteItem({ kind: "template", templateId: pack.id });
                      setDragFieldIndex(null);
                    }}
                    onDragEnd={() => setDragPaletteItem(null)}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs shadow-2xs cursor-grab active:cursor-grabbing hover:border-emerald-400"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{pack.title}</div>
                      <div className="text-[11px] text-slate-500">{pack.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => addTemplatePack(pack.id)}
                      className="shrink-0 rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Basic Blocks
              </h4>
              <div className="grid grid-cols-1 gap-1.5">
                {BASIC_BLOCKS.map((b) => (
                  <div
                    key={b.type}
                    draggable
                    onDragStart={() => {
                      setDragPaletteItem({ kind: "basic", blockType: b.type });
                      setDragFieldIndex(null);
                    }}
                    onDragEnd={() => setDragPaletteItem(null)}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs cursor-grab active:cursor-grabbing hover:border-emerald-400"
                  >
                    <span className="font-medium text-slate-800">{b.label}</span>
                    <button
                      type="button"
                      onClick={() => addBasicBlock(b.type)}
                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      <Plus className="h-3 w-3" /> Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Drop Canvas */}
          <div
            className="lg:col-span-2 space-y-2.5 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 p-4"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragPaletteItem?.kind === "template") {
                addTemplatePack(dragPaletteItem.templateId);
              } else if (dragPaletteItem?.kind === "basic") {
                addBasicBlock(dragPaletteItem.blockType);
              }
              setDragPaletteItem(null);
              setDragFieldIndex(null);
            }}
          >
            <div className="flex items-center justify-between text-xs text-slate-500 pb-1">
              <span>Form Preview &amp; Order ({rsvpForm.fields.length} items)</span>
              <span>Drag items to reorder</span>
            </div>

            {rsvpForm.fields.map((f, idx) => (
              <div
                key={f.id}
                draggable
                onDragStart={() => {
                  setDragFieldIndex(idx);
                  setDragPaletteItem(null);
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragFieldIndex !== null) {
                    moveField(dragFieldIndex, idx);
                  } else if (dragPaletteItem?.kind === "template") {
                    addTemplatePack(dragPaletteItem.templateId, idx);
                  } else if (dragPaletteItem?.kind === "basic") {
                    addBasicBlock(dragPaletteItem.blockType, idx);
                  }
                  setDragFieldIndex(null);
                  setDragPaletteItem(null);
                }}
                className={`rounded-lg border p-3 shadow-2xs space-y-2 ${
                  f.type === "section"
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 shrink-0 text-slate-400 cursor-grab" />
                  <input
                    type="text"
                    value={f.label}
                    onChange={(e) => updateField(idx, { label: e.target.value })}
                    className="flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-semibold text-slate-900 hover:border-slate-300 focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                  <Badge variant="slate">{f.type}</Badge>
                  {f.type !== "section" && (
                    <label className="flex items-center gap-1 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        checked={f.required}
                        onChange={(e) => updateField(idx, { required: e.target.checked })}
                      />
                      Required
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => moveField(idx, idx - 1)}
                    disabled={idx === 0}
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    title="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveField(idx, idx + 1)}
                    disabled={idx === rsvpForm.fields.length - 1}
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    title="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRsvpForm({
                        ...rsvpForm,
                        fields: rsvpForm.fields.filter((_, i) => i !== idx),
                      })
                    }
                    className="p-0.5 text-slate-400 hover:text-rose-600"
                    title="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {f.type === "section" && (
                  <textarea
                    rows={2}
                    placeholder="Optional section description / legal consent text..."
                    value={f.helperText ?? ""}
                    onChange={(e) => updateField(idx, { helperText: e.target.value })}
                    className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                  />
                )}

                {f.type === "select" && (
                  <div>
                    <label className="block text-[11px] text-slate-500">
                      Dropdown Options (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={(f.options ?? []).join(", ")}
                      onChange={(e) =>
                        updateField(idx, {
                          options: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => saveManageSettings(rsvpForm, splUserIds)}
          className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-800"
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
                {dataFields.map((f) => (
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
                    colSpan={5 + dataFields.length}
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
                      {dataFields.map((f) => (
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
