"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Printer,
  Plus,
  CheckCircle2,
  ArrowDownToLine,
  Pencil,
  ClipboardCheck,
  ChevronDown,
  ChevronRight,
  MapPin,
  ExternalLink,
  Trash2,
  Lock,
  Unlock,
} from "lucide-react";
import { Badge } from "@/components/ui";
import { OutingRsvpPanel } from "@/components/OutingRsvpPanel";
import { OutingPatrolsPanel } from "@/components/OutingPatrolsPanel";
import { LEADERSHIP_ROLES, hasAnyRole, hasPermission } from "@/lib/rbac";
import {
  CAMPING_CHECKLIST_SECTIONS,
  CHECKLIST_ITEM_LINKS,
  type OutingDetails,
} from "@/lib/outing-rsvp";
import type { InventoryItem, RoleName } from "@/lib/types";

interface OutingDetail {
  id: string;
  name: string;
  outing_type: string;
  start_date: string;
  end_date: string;
  location: string | null;
  description: string | null;
  status: string;
  rsvp_enabled?: boolean;
  organizer?: { id: string; full_name: string; email: string } | null;
  spl_user_ids?: string[];
  spl_users?: Array<{ id: string; full_name: string; email: string }>;
  patrols?: Array<{
    id: string;
    name: string;
    memberIds: string[];
    patrolLeaderId: string | null;
    assistantPatrolLeaderId: string | null;
  }>;
  details?: OutingDetails;
  selected_checklist_items?: string[];
  participants?: Array<{
    id: string;
    user_id?: string | null;
    participant_name: string;
    participant_type: string;
    patrol_name: string | null;
    role: string | null;
    rsvp_status: string;
    user?: { id: string; full_name: string; email: string } | null;
  }>;
  equipment: Array<{
    id: string;
    required_quantity: number;
    assigned_quantity: number;
    checked_out_quantity: number;
    returned_quantity: number;
    damaged_quantity: number;
    missing_quantity: number;
    status: string;
    checkout_condition: string | null;
    return_condition: string | null;
    item: {
      id: string;
      name: string;
      available_quantity: number;
      storage_location: string | null;
    };
    unit?: { unit_label: string } | null;
    responsible_user?: { full_name: string } | null;
    requester?: { id: string; full_name: string; email: string } | null;
  }>;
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

export default function OutingDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const outingId = params.id;

  const [activeTab, setActiveTab] = useState<
    "equipment" | "participants" | "rsvp" | "manage-rsvp" | "patrols"
  >("equipment");
  const [canManageRsvp, setCanManageRsvp] = useState(false);
  const [isOutingAdmin, setIsOutingAdmin] = useState(false);
  const [canManageEquipment, setCanManageEquipment] = useState(false);
  const [isQuartermaster, setIsQuartermaster] = useState(false);
  const [canRequestGear, setCanRequestGear] = useState(false);
  const [canCreateChecklist, setCanCreateChecklist] = useState(false);
  const [checklistExpanded, setChecklistExpanded] = useState(false);
  const [isScoutOnly, setIsScoutOnly] = useState(false);
  const [reqForm, setReqForm] = useState({
    item_id: "",
    quantity: 1,
    checkout_date: new Date().toISOString().slice(0, 10),
    expected_return_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  });
  const [reqNotice, setReqNotice] = useState<string | null>(null);
  const [scoutLeaderOptions, setScoutLeaderOptions] = useState<string[]>([]);
  const [adultLeaderOptions, setAdultLeaderOptions] = useState<string[]>([]);
  const [selectedChecklist, setSelectedChecklist] = useState<string[]>([]);
  const [savingChecklist, setSavingChecklist] = useState(false);
  const [outing, setOuting] = useState<OutingDetail | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [pendingBorrowReqs, setPendingBorrowReqs] = useState<
    Array<{
      id: string;
      quantity: number;
      checkout_date: string;
      expected_return_date: string;
      purpose: string | null;
      status: string;
      created_at?: string;
      record_id?: string | null;
      record_status?: string | null;
      requester?: { full_name: string; email: string } | null;
      item?: { id: string; name: string; available_quantity: number } | null;
    }>
  >([]);
  const [myOutingBorrowReqs, setMyOutingBorrowReqs] = useState<
    Array<{
      id: string;
      quantity: number;
      checkout_date: string;
      expected_return_date: string;
      purpose: string | null;
      status: string;
      created_at?: string;
      item?: { id: string; name: string; available_quantity: number } | null;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [assignForm, setAssignForm] = useState({ item_id: "", quantity: 1 });
  const [returnTarget, setReturnTarget] = useState<{
    id: string;
    name: string;
    checkedOutQty: number;
  } | null>(null);
  const [returnForm, setReturnForm] = useState({
    returned_qty: 1,
    damaged_qty: 0,
    missing_qty: 0,
    condition: "good",
    notes: "",
  });
  const [returnPhoto, setReturnPhoto] = useState<File | null>(null);
  const [returning, setReturning] = useState(false);
  const [showEditDetails, setShowEditDetails] = useState(false);
  const [locationExpanded, setLocationExpanded] = useState(false);
  const [detailsForm, setDetailsForm] = useState({
    name: "",
    outing_type: "campout",
    start_date: "",
    end_date: "",
    location: "",
    locationAddress: "",
    googleMapsUrl: "",
    status: "planned",
    scoutLeader: "TBD",
    adultLeader: "TBD",
    eventLabel: "",
    permissionSlipDeadline: "",
    summary: "",
  });
  const [savingDetails, setSavingDetails] = useState(false);
  const [togglingRsvp, setTogglingRsvp] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingOuting, setDeletingOuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [oRes, rsvpRes, meRes] = await Promise.all([
      fetch(`/api/outings/${outingId}`).then((r) => r.json()),
      fetch(`/api/outings/${outingId}/rsvp`).then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
    ]);
    setOuting(oRes.outing ?? null);
    setSelectedChecklist(oRes.outing?.selected_checklist_items ?? []);
    setCanManageRsvp(Boolean(rsvpRes.canManageRsvp));
    setIsOutingAdmin(Boolean(rsvpRes.isAdmin));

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

    setScoutLeaderOptions(Array.from(scoutSet));
    setAdultLeaderOptions(Array.from(adultSet));
    const userRoles: RoleName[] = meRes.user?.roles ?? [];
    const canEditEquip = hasAnyRole(userRoles, LEADERSHIP_ROLES);
    setCanManageEquipment(canEditEquip);
    setIsQuartermaster(userRoles.includes("quartermaster"));
    const scoutOnly =
      userRoles.length > 0 &&
      userRoles.every((r) => r === "scout") &&
      !Boolean(rsvpRes.canManageRsvp);
    setIsScoutOnly(scoutOnly);
    if (scoutOnly) {
      setActiveTab((prev) => (prev === "equipment" || prev === "participants" ? "patrols" : prev));
    }
    const canReq = hasPermission(userRoles, "borrowing.request");
    setCanRequestGear(canReq);
    setCanCreateChecklist(
      Boolean(rsvpRes.canManageRsvp) ||
        canEditEquip ||
        userRoles.includes("scout_leader")
    );
    if (canEditEquip || canReq) {
      const invRes = await fetch("/api/inventory").then((r) => r.json());
      setInventory(invRes.items ?? []);
    }
    if ((canEditEquip || canReq) && oRes.outing?.name) {
      const bRes = await fetch("/api/borrowing").then((r) => r.json());
      const normName = String(oRes.outing.name).trim().toLowerCase();
      const allForOuting = ((bRes.requests ?? []) as Array<{
        id: string;
        quantity: number;
        checkout_date: string;
        expected_return_date: string;
        purpose: string | null;
        status: string;
        created_at?: string;
        requester?: { full_name: string; email: string } | null;
        item?: { id: string; name: string; available_quantity: number } | null;
      }>).filter((r) => {
        const p = (r.purpose ?? "").trim().toLowerCase();
        return p === normName || p === `outing: ${normName}`;
      });
      if (userRoles.includes("quartermaster")) {
        const recList = (bRes.records ?? []) as Array<{
          id: string;
          request_id?: string | null;
          status: string;
        }>;
        const recByReqId = new Map(
          recList
            .filter((rec) => Boolean(rec.request_id))
            .map((rec) => [String(rec.request_id), rec])
        );
        const qmReqs = allForOuting
          .filter((r) => r.status !== "rejected")
          .map((r) => {
            const rec = recByReqId.get(r.id);
            return {
              ...r,
              record_id: rec?.id ?? null,
              record_status: rec?.status ?? null,
            };
          })
          .filter((r) => r.record_status !== "returned");
        setPendingBorrowReqs(qmReqs);
      } else {
        setPendingBorrowReqs([]);
      }
      setMyOutingBorrowReqs(allForOuting);
    } else {
      setPendingBorrowReqs([]);
      setMyOutingBorrowReqs([]);
    }
    setLoading(false);
  }, [outingId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleRequestOutingGear(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setReqNotice(null);
    const selectedItem = inventory.find((it) => it.id === reqForm.item_id);
    if (selectedItem && Number(reqForm.quantity) > selectedItem.available_quantity) {
      setError(
        `You can only request up to ${selectedItem.available_quantity} available unit(s) of ${selectedItem.name}.`
      );
      return;
    }
    const returnDate =
      outing?.end_date && outing.end_date >= reqForm.checkout_date
        ? outing.end_date
        : reqForm.checkout_date;
    const res = await fetch("/api/borrowing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        item_id: reqForm.item_id,
        quantity: Number(reqForm.quantity),
        direction: "troop_to_user",
        checkout_date: reqForm.checkout_date,
        expected_return_date: returnDate,
        purpose: `Outing: ${outing?.name ?? outingId}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to request gear");
      return;
    }
    setReqForm((prev) => ({ ...prev, item_id: "", quantity: 1 }));
    setReqNotice("Gear request submitted to the Quartermaster!");
    load();
  }

  async function handleBorrowRequestReview(
    targetId: string,
    action: "approve" | "reject" | "checkout" | "return"
  ) {
    setError(null);
    const res = await fetch(`/api/borrowing/${targetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Failed to process gear request");
      return;
    }
    load();
  }

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/outings/${outingId}/equipment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "assign",
        item_id: assignForm.item_id,
        quantity: Number(assignForm.quantity),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to assign equipment");
      return;
    }
    setAssignForm({ item_id: "", quantity: 1 });
    load();
  }

  async function handleCheckout(outingInventoryId: string) {
    setError(null);
    const res = await fetch(`/api/outings/${outingId}/equipment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "checkout",
        outing_inventory_id: outingInventoryId,
        condition: "good",
      }),
    });
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Checkout failed");
      return;
    }
    load();
  }

  function openReturnModal(eqId: string, itemName: string, checkedOutQty: number) {
    setReturnTarget({ id: eqId, name: itemName, checkedOutQty });
    setReturnForm({
      returned_qty: checkedOutQty,
      damaged_qty: 0,
      missing_qty: 0,
      condition: "good",
      notes: "",
    });
    setReturnPhoto(null);
  }

  async function handleReturnSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!returnTarget) return;
    setError(null);
    setReturning(true);

    let photoUrl: string | null = null;
    if (returnPhoto) {
      const fd = new FormData();
      fd.append("file", returnPhoto);
      fd.append("bucket", "outing-attachments");
      const upRes = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await upRes.json();
      if (!upRes.ok) {
        setReturning(false);
        setError(upData.error || "Photo upload failed");
        return;
      }
      photoUrl = `${upData.bucket}:${upData.storage_path}`;
    }

    const res = await fetch(`/api/outings/${outingId}/equipment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "return",
        outing_inventory_id: returnTarget.id,
        returned_qty: Number(returnForm.returned_qty),
        damaged_qty: Number(returnForm.damaged_qty),
        missing_qty: Number(returnForm.missing_qty),
        condition: returnForm.condition,
        notes: returnForm.notes || null,
        photo_url: photoUrl,
      }),
    });
    setReturning(false);
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Return failed");
      return;
    }
    setReturnTarget(null);
    load();
  }

  function openEditDetails() {
    if (!outing) return;
    setDetailsForm({
      name: outing.name,
      outing_type: outing.outing_type,
      start_date: outing.start_date,
      end_date: outing.end_date,
      location: outing.location ?? "",
      locationAddress: outing.details?.locationAddress ?? "",
      googleMapsUrl: outing.details?.googleMapsUrl ?? "",
      status: outing.status,
      scoutLeader: outing.details?.scoutLeader ?? "TBD",
      adultLeader: outing.details?.adultLeader ?? "TBD",
      eventLabel: outing.details?.eventLabel ?? "",
      permissionSlipDeadline: outing.details?.permissionSlipDeadline ?? "",
      summary: outing.details?.summary ?? outing.description ?? "",
    });
    setShowEditDetails(true);
  }

  async function handleToggleInterestForm() {
    if (!outing) return;
    setTogglingRsvp(true);
    setError(null);
    const res = await fetch(`/api/outings/${outingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rsvp_enabled: !outing.rsvp_enabled }),
    });
    setTogglingRsvp(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Failed to update Interest Form status");
      return;
    }
    load();
  }

  async function handleDeleteOuting() {
    setDeletingOuting(true);
    setError(null);
    const res = await fetch(`/api/outings/${outingId}`, {
      method: "DELETE",
    });
    setDeletingOuting(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Failed to delete outing");
      return;
    }
    router.push("/outings");
  }

  async function handleSaveChecklist() {
    setSavingChecklist(true);
    setError(null);
    const res = await fetch(`/api/outings/${outingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ selected_checklist_items: selectedChecklist }),
    });
    const data = await res.json();
    setSavingChecklist(false);
    if (!res.ok) {
      setError(data.error || "Failed to save checklist");
      return;
    }
    load();
  }

  async function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    setSavingDetails(true);
    setError(null);
    const res = await fetch(`/api/outings/${outingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: detailsForm.name,
        outing_type: detailsForm.outing_type,
        start_date: detailsForm.start_date,
        end_date: detailsForm.end_date,
        location: detailsForm.location || null,
        status: detailsForm.status,
        details: {
          scoutLeader: detailsForm.scoutLeader,
          adultLeader: detailsForm.adultLeader,
          eventLabel: detailsForm.eventLabel,
          permissionSlipDeadline: detailsForm.permissionSlipDeadline,
          summary: detailsForm.summary,
          locationAddress: detailsForm.locationAddress,
          googleMapsUrl: detailsForm.googleMapsUrl,
        },
      }),
    });
    setSavingDetails(false);
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Failed to update outing details");
      return;
    }
    setShowEditDetails(false);
    load();
  }

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-64 rounded-lg bg-slate-200" />
        <div className="h-36 rounded-xl bg-slate-200" />
        <div className="h-48 rounded-xl bg-slate-200" />
      </div>
    );
  }
  if (!outing) return <div className="text-sm text-rose-600">Outing not found.</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-900">{outing.name}</h2>
            <Badge variant="blue">{outing.outing_type}</Badge>
            <Badge variant={outing.rsvp_enabled ? "green" : "slate"}>
              {outing.rsvp_enabled ? "Interest Form Open" : "Interest Form Closed"}
            </Badge>
          </div>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("rsvp")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            <ClipboardCheck className="h-4 w-4" />
            RSVP Now
          </button>
          {(isOutingAdmin || canManageRsvp) && (
            <button
              type="button"
              disabled={togglingRsvp}
              onClick={handleToggleInterestForm}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium ${
                outing.rsvp_enabled
                  ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              }`}
            >
              {outing.rsvp_enabled ? (
                <Lock className="h-4 w-4" />
              ) : (
                <Unlock className="h-4 w-4" />
              )}
              {outing.rsvp_enabled ? "Close Interest Form" : "Open Interest Form"}
            </button>
          )}
          {isOutingAdmin && (
            <>
              <button
                type="button"
                onClick={openEditDetails}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-4 w-4" />
                Edit Details
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-4 w-4" />
                Delete Outing
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" />
            Print Checklist
          </button>
        </div>
      </div>

      {/* Outing Details & Camping Info Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="block text-[11px] font-semibold uppercase text-slate-400">
              SPL
            </span>
            {(outing.spl_users ?? []).length > 0 ? (
              <div className="space-y-1">
                {(outing.spl_users ?? []).map((u) => (
                  <div key={u.id}>
                    <span className="block font-medium text-slate-900">{u.full_name}</span>
                    {u.email && (
                      <span className="block text-xs text-slate-500">{u.email}</span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              (() => {
                const name = outing.details?.scoutLeader || "TBD";
                const match = (outing.participants ?? []).find(
                  (p) =>
                    p.participant_name?.trim().toLowerCase() === name.trim().toLowerCase() ||
                    p.user?.full_name?.trim().toLowerCase() === name.trim().toLowerCase()
                );
                const ans = match ? parseParticipantAnswers(match.role) : {};
                const email = ans.scout_email || match?.user?.email || "";
                return (
                  <div>
                    <span className="block font-medium text-slate-900">{name}</span>
                    {email && <span className="block text-xs text-slate-500">{email}</span>}
                  </div>
                );
              })()
            )}
          </div>
          <div>
            <span className="block text-[11px] font-semibold uppercase text-slate-400">
              Adult Leader
            </span>
            {(() => {
              const name =
                outing.details?.adultLeader && outing.details.adultLeader !== "TBD"
                  ? outing.details.adultLeader
                  : outing.organizer?.full_name || outing.details?.adultLeader || "TBD";
              const match = (outing.participants ?? []).find(
                (p) =>
                  p.participant_name?.trim().toLowerCase() === name.trim().toLowerCase() ||
                  p.user?.full_name?.trim().toLowerCase() === name.trim().toLowerCase()
              );
              const ans = match ? parseParticipantAnswers(match.role) : {};
              const email =
                (outing.organizer &&
                outing.organizer.full_name.trim().toLowerCase() === name.trim().toLowerCase()
                  ? outing.organizer.email
                  : "") ||
                match?.user?.email ||
                ans.parents_email ||
                "";
              return (
                <div>
                  <span className="block font-medium text-slate-900">{name}</span>
                  {email && <span className="block text-xs text-slate-500">{email}</span>}
                </div>
              );
            })()}
          </div>
          <div>
            <span className="block text-[11px] font-semibold uppercase text-slate-400">
              Permission Slip Deadline
            </span>
            <span className="font-medium text-slate-900">
              {outing.details?.permissionSlipDeadline || "TBD"}
            </span>
          </div>
          <div>
            <span className="block text-[11px] font-semibold uppercase text-slate-400">
              When
            </span>
            <div className="font-medium text-slate-900">
              <span>{outing.start_date} to {outing.end_date}</span>
              {(() => {
                const startMs = Date.parse(outing.start_date);
                const endMs = Date.parse(outing.end_date);
                if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
                const nights = Math.max(0, Math.round((endMs - startMs) / 86400000));
                const label = nights === 0 ? "Day trip" : `${nights} ${nights === 1 ? "night" : "nights"}`;
                return (
                  <span className="block text-xs font-normal text-slate-500">
                    {label}
                  </span>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Collapsible Location Section */}
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setLocationExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between text-left text-sm font-medium text-slate-800 hover:text-emerald-800"
          >
            <span className="flex items-center gap-2">
              {locationExpanded ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
              <MapPin className="h-4 w-4 text-emerald-700" />
              <span className="text-[11px] font-semibold uppercase text-slate-400">
                Location:
              </span>
              <span className="font-medium text-slate-900">
                {outing.location || "TBD"}
              </span>
            </span>
          </button>
          {locationExpanded && (
            <div className="mt-2.5 ml-6 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <div>
                <span className="font-semibold text-slate-700">Address: </span>
                <span className="text-slate-600">
                  {outing.details?.locationAddress || outing.location || "Not provided"}
                </span>
              </div>
              {(() => {
                const rawUrl = (outing.details?.googleMapsUrl || "").trim();
                const queryTarget = (
                  outing.details?.locationAddress ||
                  outing.location ||
                  ""
                ).trim();
                const mapsHref =
                  rawUrl ||
                  (queryTarget
                    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryTarget)}`
                    : "");
                if (!mapsHref) return null;
                return (
                  <div>
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in Google Maps
                    </a>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {(outing.details?.summary || outing.description) && (
          <div className="border-t border-slate-100 pt-3">
            <span className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
              Summary &amp; Camping Details
            </span>
            <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
              {outing.details?.summary || outing.description}
            </p>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>
      )}

      {/* Outing Sub-Tabs */}
      <div className="no-print inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {!isScoutOnly && (
          <button
            type="button"
            onClick={() => setActiveTab("equipment")}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
              activeTab === "equipment"
                ? "bg-white text-emerald-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Equipment Checklist
          </button>
        )}
        {!isScoutOnly && (
          <button
            type="button"
            onClick={() => {
              setActiveTab("participants");
              load();
            }}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
              activeTab === "participants"
                ? "bg-white text-emerald-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Participants
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab("rsvp")}
          className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
            activeTab === "rsvp"
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          RSVP Form
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("patrols")}
          className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
            activeTab === "patrols"
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Patrol Assignment
        </button>
        {canManageRsvp && (
          <button
            type="button"
            onClick={() => setActiveTab("manage-rsvp")}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
              activeTab === "manage-rsvp"
                ? "bg-white text-emerald-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Manage RSVP &amp; Responses
          </button>
        )}
      </div>

      {activeTab === "rsvp" ? (
        <OutingRsvpPanel outingId={outingId} mode="member" />
      ) : activeTab === "participants" ? (
        (() => {
          const confirmed = (outing.participants ?? []).filter(
            (p) => p.rsvp_status === "confirmed"
          );
          const scoutRows = (outing.participants ?? []).filter(
            (p) =>
              p.participant_type === "scout" &&
              (p.rsvp_status === "confirmed" || p.rsvp_status === "declined")
          );
          const confirmedScoutCount = scoutRows.filter(
            (p) => p.rsvp_status === "confirmed"
          ).length;
          const backedOffScoutCount = scoutRows.filter(
            (p) => p.rsvp_status === "declined"
          ).length;

          // Participating Adults: explicit adult RSVPs + parents who chose "Drive and attend" or "Cannot drive, but will attend"
          const explicitAdults = confirmed.filter((p) => p.participant_type === "adult");
          const attendingParentRows: Array<{
            id: string;
            name: string;
            email: string;
            drivingChoice: string;
            seatBelts: string;
            vehicle: string;
            forScout: string;
          }> = [];
          const seenAdultEmails = new Set<string>();

          for (const a of explicitAdults) {
            const ans = parseParticipantAnswers(a.role);
            const email = ans.parents_email || a.user?.email || "";
            if (email) seenAdultEmails.add(email.toLowerCase());
            attendingParentRows.push({
              id: a.id,
              name: a.participant_name,
              email,
              drivingChoice: ans.attending_driving_choice || "Attending",
              seatBelts: ans.seat_belts || "—",
              vehicle: ans.vehicle_make_model_year || "—",
              forScout: ans.for_scout || "Self (Adult RSVP)",
            });
          }

          for (const s of scoutRows) {
            const ans = parseParticipantAnswers(s.role);
            const choice = ans.attending_driving_choice || "";
            if (
              choice === "Drive and attend" ||
              choice === "Cannot drive, but will attend"
            ) {
              const email = (ans.parents_email || s.user?.email || "").trim();
              if (email && seenAdultEmails.has(email.toLowerCase())) continue;
              if (email) seenAdultEmails.add(email.toLowerCase());
              attendingParentRows.push({
                id: `${s.id}-adult`,
                name: ans.parent_signature_name || s.user?.full_name || "Parent/Guardian",
                email,
                drivingChoice: choice,
                seatBelts: ans.seat_belts || "—",
                vehicle: ans.vehicle_make_model_year || "—",
                forScout: s.participant_name,
              });
            }
          }

          return (
            <div className="space-y-6">
              {/* Participating Scouts Table */}
              <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900">
                    Participating Scouts ({confirmedScoutCount} confirmed
                    {backedOffScoutCount > 0 ? `, ${backedOffScoutCount} backed-off` : ""})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Scout Name</th>
                        {!isScoutOnly && (
                          <>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Email</th>
                            <th className="px-4 py-3">Patrol</th>
                            <th className="px-4 py-3">Leadership Role</th>
                            <th className="px-4 py-3">Dietary Restrictions</th>
                            <th className="px-4 py-3">Emergency Contact</th>
                            <th className="px-4 py-3">Registered By</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {scoutRows.length === 0 ? (
                        <tr>
                          <td colSpan={isScoutOnly ? 1 : 8} className="px-4 py-6 text-center text-slate-500">
                            No Scouts registered yet.
                          </td>
                        </tr>
                      ) : (
                        scoutRows.map((s) => {
                          const ans = parseParticipantAnswers(s.role);
                          const splIdSet = new Set(outing.spl_user_ids ?? []);
                          const splEmailSet = new Set(
                            (outing.spl_users ?? []).map((u) => u.email.trim().toLowerCase())
                          );
                          const splNameSet = new Set(
                            (outing.spl_users ?? []).map((u) => u.full_name.trim().toLowerCase())
                          );
                          const scoutEmail = (ans.scout_email || s.user?.email || "").trim().toLowerCase();
                          const scoutName = (s.participant_name || "").trim().toLowerCase();
                          const scoutUserId = s.user_id ?? s.user?.id ?? null;
                          const isSpl =
                            (scoutUserId ? splIdSet.has(scoutUserId) : false) ||
                            (scoutEmail ? splEmailSet.has(scoutEmail) : false) ||
                            (scoutName ? splNameSet.has(scoutName) : false);
                          const assignedPatrol = (outing.patrols ?? []).find((p) =>
                            p.memberIds.includes(s.id)
                          );
                          const assignedRole = isSpl
                            ? "SPL"
                            : assignedPatrol?.patrolLeaderId === s.id
                              ? "Patrol Leader"
                              : assignedPatrol?.assistantPatrolLeaderId === s.id
                                ? "Assistant Patrol Leader"
                                : "—";
                          return (
                            <tr key={s.id} className="hover:bg-slate-50/60">
                              <td className="px-4 py-3 font-medium text-slate-900">
                                {s.participant_name}
                              </td>
                              {!isScoutOnly && (
                                <>
                                  <td className="px-4 py-3 text-xs">
                                    <Badge
                                      variant={s.rsvp_status === "confirmed" ? "green" : "red"}
                                    >
                                      {s.rsvp_status === "confirmed" ? "Confirmed" : "Backed-off"}
                                    </Badge>
                                  </td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    {ans.scout_email || s.user?.email || "—"}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    {isSpl ? "SPL" : s.patrol_name || "Unassigned"}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    {assignedRole}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    {ans.dietary_restrictions || "None"}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    {ans.emergency_contact_name
                                      ? `${ans.emergency_contact_name}${
                                          ans.emergency_contact_number
                                            ? ` (${ans.emergency_contact_number})`
                                            : ""
                                        }`
                                      : "—"}
                                  </td>
                                  <td
                                    className="px-4 py-3 text-xs text-slate-500"
                                    title={`Parent: ${
                                      ans.parent_signature_name || s.user?.full_name || "—"
                                    } (${ans.parents_email || s.user?.email || "no email"})`}
                                  >
                                    <div className="font-medium text-slate-700">
                                      {ans.parent_signature_name || s.user?.full_name || "—"}
                                    </div>
                                    {(ans.parents_email || s.user?.email) && (
                                      <div className="text-[11px] text-slate-400">
                                        {ans.parents_email || s.user?.email}
                                      </div>
                                    )}
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Participating Adults Table */}
              <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900">
                    Participating Adults ({attendingParentRows.length})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Adult Name</th>
                        {!isScoutOnly && (
                          <>
                            <th className="px-4 py-3">Email</th>
                            <th className="px-4 py-3">Attendance / Driving</th>
                            <th className="px-4 py-3">Seat Belts (excl. driver)</th>
                            <th className="px-4 py-3">Vehicle</th>
                            <th className="px-4 py-3">Linked Scout</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {attendingParentRows.length === 0 ? (
                        <tr>
                          <td colSpan={isScoutOnly ? 1 : 6} className="px-4 py-6 text-center text-slate-500">
                            No confirmed Adults yet.
                          </td>
                        </tr>
                      ) : (
                        attendingParentRows.map((a) => (
                          <tr key={a.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3 font-medium text-slate-900">{a.name}</td>
                            {!isScoutOnly && (
                              <>
                                <td className="px-4 py-3 text-xs text-slate-600">
                                  {a.email || "—"}
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-700">
                                  {a.drivingChoice}
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-600">{a.seatBelts}</td>
                                <td className="px-4 py-3 text-xs text-slate-600">{a.vehicle}</td>
                                <td className="px-4 py-3 text-xs text-slate-500">{a.forScout}</td>
                              </>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          );
        })()
      ) : activeTab === "patrols" ? (
        <OutingPatrolsPanel outingId={outingId} />
      ) : activeTab === "manage-rsvp" && canManageRsvp ? (
        <OutingRsvpPanel outingId={outingId} mode="manage" />
      ) : (
        <>
      {/* Requested Gear Banner at Top of Equipment Checklist for Quartermaster / Leadership */}
      {isQuartermaster &&
        (pendingBorrowReqs.length > 0 ||
          outing.equipment.some(
            (eq) =>
              eq.status === "requested" ||
              (eq.status === "assigned" && eq.checked_out_quantity === 0)
          )) && (
          <section className="no-print rounded-xl border-2 border-rose-200 bg-rose-50/60 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-rose-900">
                Requested Gear for This Outing (
                {pendingBorrowReqs.length +
                  outing.equipment.filter(
                    (eq) =>
                      eq.status === "requested" ||
                      (eq.status === "assigned" && eq.checked_out_quantity === 0)
                  ).length}
                )
              </h3>
              <Badge variant="red">Action Needed</Badge>
            </div>
            <div className="space-y-2">
              {pendingBorrowReqs.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-white p-3 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      {r.item?.name ?? "Equipment"}
                    </span>{" "}
                    <span className="text-slate-600">
                      — Qty: <strong>{r.quantity}</strong> (Available:{" "}
                      {r.item?.available_quantity ?? 0})
                    </span>
                    <div className="text-slate-500 mt-0.5">
                      Requested by: <strong>{r.requester?.full_name ?? "Member"}</strong> •{" "}
                      {r.checkout_date} to {r.expected_return_date}
                      {r.created_at && (
                        <> • Submitted: {new Date(r.created_at).toLocaleString()}</>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.status === "pending" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleBorrowRequestReview(r.id, "approve")}
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBorrowRequestReview(r.id, "reject")}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-100"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {r.status === "approved" && (
                      <button
                        type="button"
                        onClick={() => handleBorrowRequestReview(r.id, "checkout")}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700"
                      >
                        Check Out
                      </button>
                    )}
                    {r.status === "checked_out" && r.record_id && (
                      <button
                        type="button"
                        onClick={() => handleBorrowRequestReview(r.record_id!, "return")}
                        className="rounded-lg bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800"
                      >
                        Mark Returned
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {outing.equipment
                .filter(
                  (eq) =>
                    eq.status === "requested" ||
                    (eq.status === "assigned" && eq.checked_out_quantity === 0)
                )
                .map((eq) => (
                  <div
                    key={eq.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-white p-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">
                        {eq.item?.name ?? "Equipment"}
                      </span>{" "}
                      <span className="text-slate-600">
                        — Assigned: <strong>{eq.assigned_quantity}</strong> (Available:{" "}
                        {eq.item?.available_quantity ?? 0})
                      </span>
                      {eq.requester?.full_name && (
                        <div className="text-slate-500 mt-0.5">
                          Requested by: <strong>{eq.requester.full_name}</strong>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCheckout(eq.id)}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800"
                    >
                      Checkout Gear
                    </button>
                  </div>
                ))}
            </div>
          </section>
        )}

      {/* Request Gear for This Outing (Dropdown Menu) */}
      {canRequestGear && !canManageEquipment && (() => {
        const selectedReqItem = inventory.find((it) => it.id === reqForm.item_id);
        const maxAvailable = selectedReqItem ? Math.max(1, selectedReqItem.available_quantity) : undefined;
        return (
        <form
          onSubmit={handleRequestOutingGear}
          className="no-print flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
        >
          <div className="flex-1 min-w-[220px]">
            <label className="block text-xs font-medium text-slate-700">
              Request Troop Gear for {outing.name}
            </label>
            <select
              required
              value={reqForm.item_id}
              onChange={(e) => {
                const nextId = e.target.value;
                const nextItem = inventory.find((it) => it.id === nextId);
                setReqForm((prev) => ({
                  ...prev,
                  item_id: nextId,
                  quantity: nextItem
                    ? Math.min(Math.max(1, prev.quantity), Math.max(1, nextItem.available_quantity))
                    : 1,
                }));
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select equipment...</option>
              {inventory
                .filter((it) => it.available_quantity > 0)
                .map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} (Available: {it.available_quantity} / {it.quantity_owned})
                  </option>
                ))}
            </select>
          </div>
          <div className="w-28">
            <label className="block text-xs font-medium text-slate-700">
              Qty{selectedReqItem ? ` (Max ${selectedReqItem.available_quantity})` : ""}
            </label>
            <input
              type="number"
              min={1}
              max={maxAvailable}
              required
              value={reqForm.quantity}
              onChange={(e) => {
                const val = Number(e.target.value);
                const clamped = maxAvailable ? Math.min(val, maxAvailable) : val;
                setReqForm({ ...reqForm, quantity: Math.max(1, clamped) });
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Checkout</label>
            <input
              type="date"
              required
              value={reqForm.checkout_date}
              onChange={(e) => setReqForm({ ...reqForm, checkout_date: e.target.value })}
              className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            Request Gear
          </button>
          {reqNotice && (
            <p className="w-full text-xs font-medium text-emerald-700">{reqNotice}</p>
          )}
        </form>
        );
      })()}

      {/* My Gear Requests Status for This Outing (Visible to Scout Leader / Requester) */}
      {canRequestGear && !canManageEquipment && myOutingBorrowReqs.length > 0 && (
        <section className="no-print rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Gear Requests Status for {outing.name}
          </h3>
          <div className="space-y-2">
            {myOutingBorrowReqs.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900">
                    {r.item?.name ?? "Equipment"}
                  </span>{" "}
                  <span className="text-slate-600">
                    — Qty: <strong>{r.quantity}</strong> • {r.checkout_date} to{" "}
                    {r.expected_return_date}
                  </span>
                  {r.created_at && (
                    <span className="ml-2 text-slate-400">
                      (Submitted {new Date(r.created_at).toLocaleString()})
                    </span>
                  )}
                </div>
                <Badge
                  variant={
                    r.status === "approved" || r.status === "checked_out"
                      ? "green"
                      : r.status === "rejected"
                        ? "red"
                        : "amber"
                  }
                >
                  {r.status === "approved"
                    ? "Approved by Quartermaster"
                    : r.status === "checked_out"
                      ? "Checked Out"
                      : r.status === "rejected"
                        ? "Rejected"
                        : "Pending Quartermaster"}
                </Badge>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Assign Equipment Form */}
      {canManageEquipment && (
        <form
          onSubmit={handleAssign}
          className="no-print flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
        >
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-medium text-slate-700">
            Add Equipment to Outing Checklist
          </label>
          <select
            required
            value={assignForm.item_id}
            onChange={(e) => setAssignForm({ ...assignForm, item_id: e.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select inventory item...</option>
            {inventory
              .filter((it) => it.available_quantity > 0)
              .map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name} (Available: {it.available_quantity} / {it.quantity_owned})
                </option>
              ))}
          </select>
        </div>
        <div className="w-28">
          <label className="block text-xs font-medium text-slate-700">Quantity</label>
          <input
            type="number"
            min={1}
            value={assignForm.quantity}
            onChange={(e) => setAssignForm({ ...assignForm, quantity: Number(e.target.value) })}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          Assign
        </button>
        </form>
      )}

      {/* Equipment Checklist Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Equipment</th>
              <th className="px-4 py-3">Required / Assigned</th>
              <th className="px-4 py-3">Available Now</th>
              <th className="px-4 py-3">Checked Out / Returned</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 no-print">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {outing.equipment.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No equipment assigned to this outing yet.
                </td>
              </tr>
            ) : (
              outing.equipment.map((eq) => (
                <tr key={eq.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {eq.item.name}
                    {eq.unit && (
                      <span className="ml-2 text-xs text-slate-500">({eq.unit.unit_label})</span>
                    )}
                    <div className="text-xs font-normal text-slate-500">
                      Location: {eq.item.storage_location || "N/A"}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {eq.required_quantity} req / {eq.assigned_quantity} assigned
                  </td>
                  <td className="px-4 py-3">{eq.item.available_quantity}</td>
                  <td className="px-4 py-3">
                    {eq.checked_out_quantity} out / {eq.returned_quantity} returned
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        eq.status === "returned"
                          ? "green"
                          : eq.status === "checked_out"
                          ? "amber"
                          : "blue"
                      }
                    >
                      {eq.status.replace("_", " ")}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 no-print">
                    {isQuartermaster && eq.status === "assigned" && (
                      <button
                        type="button"
                        onClick={() => handleCheckout(eq.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Check Out
                      </button>
                    )}
                    {isQuartermaster && eq.status === "checked_out" && (
                      <button
                        type="button"
                        onClick={() => openReturnModal(eq.id, eq.item.name, eq.checked_out_quantity)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        <ArrowDownToLine className="h-3.5 w-3.5" />
                        Return Gear
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Camping Packing Checklist (Collapsible) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setChecklistExpanded((prev) => !prev)}
            className="flex items-center gap-2 text-left"
          >
            {checklistExpanded ? (
              <ChevronDown className="h-4 w-4 text-slate-500" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-500" />
            )}
            <div>
              <h3 className="font-semibold text-slate-900">
                Camping Packing Checklist ({selectedChecklist.length} selected)
              </h3>
              <p className="text-xs text-slate-500">
                {canCreateChecklist
                  ? "Click to expand. Leaders and the assigned SPL can pick what Scouts should bring for this event."
                  : "Click to expand. Read-only packing checklist selected by your Troop Leaders / SPL."}
              </p>
            </div>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setChecklistExpanded((prev) => !prev)}
              className="no-print rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {checklistExpanded ? "Hide" : "Show"}
            </button>
            {checklistExpanded && canCreateChecklist && (
              <button
                type="button"
                onClick={handleSaveChecklist}
                disabled={savingChecklist}
                className="no-print rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingChecklist ? "Saving..." : "Save Packing Checklist"}
              </button>
            )}
          </div>
        </div>

        {checklistExpanded && (canCreateChecklist ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {CAMPING_CHECKLIST_SECTIONS.map((sec) => {
              const allInSec = sec.items.every((it) => selectedChecklist.includes(it));
              return (
                <div
                  key={sec.category}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                      {sec.category}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (allInSec) {
                          setSelectedChecklist((prev) =>
                            prev.filter((x) => !sec.items.includes(x))
                          );
                        } else {
                          setSelectedChecklist((prev) =>
                            Array.from(new Set([...prev, ...sec.items]))
                          );
                        }
                      }}
                      className="no-print text-[11px] font-medium text-emerald-700 hover:underline"
                    >
                      {allInSec ? "Clear" : "Select all"}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {sec.items.map((itemLabel) => {
                      const checked = selectedChecklist.includes(itemLabel);
                      const linkInfo = CHECKLIST_ITEM_LINKS[itemLabel];
                      return (
                        <div
                          key={`${sec.category}-${itemLabel}`}
                          className="flex items-start gap-2 text-xs text-slate-700"
                          title={linkInfo?.details}
                        >
                          <label className="flex items-start gap-2 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedChecklist((prev) =>
                                    Array.from(new Set([...prev, itemLabel]))
                                  );
                                } else {
                                  setSelectedChecklist((prev) =>
                                    prev.filter((x) => x !== itemLabel)
                                  );
                                }
                              }}
                              className="mt-0.5"
                            />
                            <span>{itemLabel}</span>
                          </label>
                          {linkInfo && (
                            <a
                              href={linkInfo.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={linkInfo.details}
                              className="no-print shrink-0 font-medium text-emerald-700 hover:underline"
                            >
                              {linkInfo.label} ↗
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : selectedChecklist.length === 0 ? (
          <p className="text-sm text-slate-500">
            Leaders / SPL have not selected packing checklist items for this event yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {CAMPING_CHECKLIST_SECTIONS.map((sec) => {
              const chosen = sec.items.filter((it) => selectedChecklist.includes(it));
              if (chosen.length === 0) return null;
              return (
                <div
                  key={sec.category}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2"
                >
                  <div className="border-b border-slate-200 pb-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                    {sec.category}
                  </div>
                  <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                    {chosen.map((itemLabel) => {
                      const linkInfo = CHECKLIST_ITEM_LINKS[itemLabel];
                      return (
                        <li
                          key={`${sec.category}-${itemLabel}`}
                          title={linkInfo?.details}
                        >
                          <span>{itemLabel}</span>
                          {linkInfo && (
                            <a
                              href={linkInfo.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={linkInfo.details}
                              className="no-print ml-1.5 font-medium text-emerald-700 hover:underline"
                            >
                              ({linkInfo.label} ↗)
                            </a>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        ))}
      </section>

      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleReturnSubmit}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Return Gear: {returnTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="text-sm text-slate-500"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Returned Good</label>
                <input
                  type="number"
                  min={0}
                  max={returnTarget.checkedOutQty}
                  value={returnForm.returned_qty}
                  onChange={(e) =>
                    setReturnForm({ ...returnForm, returned_qty: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Damaged</label>
                <input
                  type="number"
                  min={0}
                  max={returnTarget.checkedOutQty}
                  value={returnForm.damaged_qty}
                  onChange={(e) =>
                    setReturnForm({ ...returnForm, damaged_qty: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Missing</label>
                <input
                  type="number"
                  min={0}
                  max={returnTarget.checkedOutQty}
                  value={returnForm.missing_qty}
                  onChange={(e) =>
                    setReturnForm({ ...returnForm, missing_qty: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Return Condition</label>
              <select
                value={returnForm.condition}
                onChange={(e) => setReturnForm({ ...returnForm, condition: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs Repair</option>
                <option value="damaged">Damaged</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Condition / Damage Notes</label>
              <textarea
                rows={2}
                value={returnForm.notes}
                onChange={(e) => setReturnForm({ ...returnForm, notes: e.target.value })}
                placeholder="e.g. Zipper stuck, missing tent stake..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Return / Damage Photo (optional)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setReturnPhoto(e.target.files?.[0] ?? null)}
                className="mt-1 w-full text-xs text-slate-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={returning}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {returning ? "Saving..." : "Confirm Return"}
              </button>
            </div>
          </form>
        </div>
      )}
        </>
      )}

      {/* Edit Outing Details Modal */}
      {showEditDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveDetails}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Edit Outing Details</h3>
              <button
                type="button"
                onClick={() => setShowEditDetails(false)}
                className="text-sm text-slate-500"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Outing Name *</label>
                <input
                  required
                  value={detailsForm.name}
                  onChange={(e) => setDetailsForm({ ...detailsForm, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Scout Leader(s)</label>
                {scoutLeaderOptions.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const picked = e.target.value;
                      if (!picked) return;
                      const current = detailsForm.scoutLeader
                        .split(",")
                        .map((s) => s.trim())
                        .filter((s) => s && s.toLowerCase() !== "tbd");
                      if (!current.includes(picked)) {
                        setDetailsForm({
                          ...detailsForm,
                          scoutLeader: [...current, picked].join(", "),
                        });
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">+ Pick from Registered Scouts...</option>
                    {scoutLeaderOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  placeholder="e.g. TBD or Alex Smith"
                  value={detailsForm.scoutLeader}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, scoutLeader: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Adult Leader(s)</label>
                {adultLeaderOptions.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const picked = e.target.value;
                      if (!picked) return;
                      const current = detailsForm.adultLeader
                        .split(",")
                        .map((s) => s.trim())
                        .filter((s) => s && s.toLowerCase() !== "tbd");
                      if (!current.includes(picked)) {
                        setDetailsForm({
                          ...detailsForm,
                          adultLeader: [...current, picked].join(", "),
                        });
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">+ Pick from Registered Adults / Leaders...</option>
                    {adultLeaderOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  placeholder="e.g. TBD or Ravi S."
                  value={detailsForm.adultLeader}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, adultLeader: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Event Description</label>
                <input
                  placeholder="e.g. 12th Dec 2026 backpack hiking camping"
                  value={detailsForm.eventLabel}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, eventLabel: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Deadline for Permission Slip
                </label>
                <input
                  placeholder="e.g. 21st Nov 2026 @ 8PM"
                  value={detailsForm.permissionSlipDeadline}
                  onChange={(e) =>
                    setDetailsForm({
                      ...detailsForm,
                      permissionSlipDeadline: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Location</label>
                <input
                  placeholder="e.g. Point Reyes"
                  value={detailsForm.location}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, location: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Location Address</label>
                <input
                  placeholder="e.g. 1 Bear Valley Rd, Point Reyes Station, CA"
                  value={detailsForm.locationAddress}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, locationAddress: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Google Maps Link</label>
                <input
                  type="url"
                  placeholder="https://maps.google.com/..."
                  value={detailsForm.googleMapsUrl}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, googleMapsUrl: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Status</label>
                <select
                  value={detailsForm.status}
                  onChange={(e) => setDetailsForm({ ...detailsForm, status: e.target.value })}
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
                  value={detailsForm.start_date}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, start_date: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">End Date *</label>
                <input
                  type="date"
                  required
                  value={detailsForm.end_date}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, end_date: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Summary &amp; Camping Details
                </label>
                <textarea
                  rows={6}
                  placeholder="Distance, elevation gain, staging area, camping details..."
                  value={detailsForm.summary}
                  onChange={(e) =>
                    setDetailsForm({ ...detailsForm, summary: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEditDetails(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDetails}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingDetails ? "Saving..." : "Save Details"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Delete Outing?</h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to permanently delete{" "}
              <span className="font-semibold text-slate-900">{outing.name}</span>? All
              RSVPs, patrol assignments, and gear checklists for this outing will be removed.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deletingOuting}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteOuting}
                disabled={deletingOuting}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingOuting ? "Deleting..." : "Delete Outing"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
