"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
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
} from "lucide-react";
import { Badge } from "@/components/ui";
import { compressImageForUpload } from "@/lib/image-compress";
import { OutingRsvpPanel } from "@/components/OutingRsvpPanel";
import { OutingPatrolsPanel } from "@/components/OutingPatrolsPanel";
import { LEADERSHIP_ROLES, hasAnyRole } from "@/lib/rbac";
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
  details?: OutingDetails;
  leader_emails?: Record<string, string>;
  spl_user_ids?: string[];
  spl_emails?: string[];
  patrols?: Array<{
    id: string;
    name: string;
    patrolLeaderId: string | null;
    assistantPatrolLeaderId: string | null;
    memberIds: string[];
  }>;
  selected_checklist_items?: string[];
  participants?: Array<{
    id: string;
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
    notes?: string | null;
    responsible_user?: { id: string; full_name: string; email: string } | null;
    requester?: { id: string; full_name: string; email: string } | null;
    item: {
      id: string;
      name: string;
      available_quantity: number;
      storage_location: string | null;
    };
    unit?: { unit_label: string } | null;
    responsible_user?: { full_name: string } | null;
  }>;
}

export default function OutingDetailPage() {
  const params = useParams<{ id: string }>();
  const outingId = params.id;

  const [activeTab, setActiveTab] = useState<
    "equipment" | "participants" | "rsvp" | "manage-rsvp" | "patrols"
  >("equipment");
  const [canManageRsvp, setCanManageRsvp] = useState(false);
  const [isOutingAdmin, setIsOutingAdmin] = useState(false);
  const [canManageEquipment, setCanManageEquipment] = useState(false);
  const [canRequestEquipment, setCanRequestEquipment] = useState(false);
  const [scoutLeaderOptions, setScoutLeaderOptions] = useState<string[]>([]);
  const [adultLeaderOptions, setAdultLeaderOptions] = useState<string[]>([]);
  const [leaderEmailByName, setLeaderEmailByName] = useState<Record<string, string>>({});
  const [selectedChecklist, setSelectedChecklist] = useState<string[]>([]);
  const [savingChecklist, setSavingChecklist] = useState(false);
  const [outing, setOuting] = useState<OutingDetail | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [assignForm, setAssignForm] = useState({
    item_id: "",
    quantity: 1,
    patrol_name: "Troop",
  });
  const [checkoutTarget, setCheckoutTarget] = useState<{
    id: string;
    itemId: string;
    name: string;
    patrolName: string;
  } | null>(null);
  const [checkoutForm, setCheckoutForm] = useState({
    unit_id: "",
    unit_label: "",
    condition: "good",
  });
  const [checkingOut, setCheckingOut] = useState(false);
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
      role?: string | null;
      user?: { email?: string } | null;
    }>;
    const candRows = (rsvpRes.splCandidates ?? []) as Array<{
      full_name: string;
      email?: string;
      isRegisteredScout?: boolean;
    }>;

    const emailMap: Record<string, string> = {
      ...(oRes.outing?.leader_emails ?? {}),
    };
    for (const c of candRows) {
      if (c.full_name && c.email) {
        emailMap[c.full_name.trim().toLowerCase()] = c.email.trim();
      }
    }
    for (const r of respRows) {
      let respEmail = r.user?.email || "";
      if (r.role && r.role.startsWith("{")) {
        try {
          const parsed = JSON.parse(r.role) as { answers?: Record<string, string> };
          respEmail =
            parsed.answers?.scout_email || parsed.answers?.parents_email || respEmail;
        } catch {
          // ignore
        }
      }
      if (r.participant_name && respEmail && !emailMap[r.participant_name.trim().toLowerCase()]) {
        emailMap[r.participant_name.trim().toLowerCase()] = respEmail.trim();
      }
    }
    for (const p of oRes.outing?.participants ?? []) {
      let pEmail = p.user?.email || "";
      if (p.role && p.role.startsWith("{")) {
        try {
          const parsed = JSON.parse(p.role) as { answers?: Record<string, string> };
          pEmail = parsed.answers?.scout_email || parsed.answers?.parents_email || pEmail;
        } catch {
          // ignore
        }
      }
      if (p.participant_name && pEmail && !emailMap[p.participant_name.trim().toLowerCase()]) {
        emailMap[p.participant_name.trim().toLowerCase()] = pEmail.trim();
      }
    }
    setLeaderEmailByName(emailMap);

    const formatLeaderOption = (name: string) => {
      const em = emailMap[name.trim().toLowerCase()];
      return em ? `${name} (${em})` : name;
    };

    const scoutSet = new Set<string>();
    for (const r of respRows) {
      if (r.rsvp_status === "confirmed" && r.participant_type === "scout") {
        scoutSet.add(formatLeaderOption(r.participant_name));
      }
    }
    for (const c of candRows) {
      if (c.isRegisteredScout) scoutSet.add(formatLeaderOption(c.full_name));
    }

    const adultSet = new Set<string>();
    for (const r of respRows) {
      if (r.rsvp_status === "confirmed" && r.participant_type === "adult") {
        adultSet.add(formatLeaderOption(r.participant_name));
      }
    }
    for (const c of candRows) {
      if (!c.isRegisteredScout) adultSet.add(formatLeaderOption(c.full_name));
    }

    setScoutLeaderOptions(Array.from(scoutSet));
    setAdultLeaderOptions(Array.from(adultSet));
    const userRoles: RoleName[] = meRes.user?.roles ?? [];
    const canEditEquip = hasAnyRole(userRoles, LEADERSHIP_ROLES);
    setCanManageEquipment(canEditEquip);

    const meEmail = String(meRes.user?.email ?? "").trim().toLowerCase();
    const meName = String(meRes.user?.full_name ?? "").trim().toLowerCase();
    const loadedOuting = oRes.outing as OutingDetail | undefined;
    const plIds = new Set(
      (loadedOuting?.patrols ?? [])
        .map((p) => p.patrolLeaderId)
        .filter((pid): pid is string => Boolean(pid))
    );
    const isOutingPl = (loadedOuting?.participants ?? []).some((p) => {
      if (!plIds.has(p.id)) return false;
      let scoutEmail = "";
      if (p.role && p.role.startsWith("{")) {
        try {
          const parsed = JSON.parse(p.role) as { answers?: Record<string, string> };
          scoutEmail = (parsed.answers?.scout_email ?? "").trim().toLowerCase();
        } catch {
          // ignore
        }
      }
      const pEmail = (scoutEmail || p.user?.email || "").trim().toLowerCase();
      return (
        (Boolean(pEmail) && pEmail === meEmail) ||
        p.participant_name.trim().toLowerCase() === meName
      );
    });

    const allowRequest =
      canEditEquip || Boolean(rsvpRes.canManageRsvp) || isOutingPl;
    setCanRequestEquipment(allowRequest);

    if (allowRequest) {
      const invRes = await fetch("/api/inventory").then((r) => r.json());
      setInventory(invRes.items ?? []);
    }
    setLoading(false);
  }, [outingId]);

  useEffect(() => {
    load();
  }, [load]);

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
        patrol_name: assignForm.patrol_name || "Troop",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to assign equipment");
      return;
    }
    setAssignForm({ item_id: "", quantity: 1, patrol_name: "Troop" });
    load();
  }

  function openCheckoutModal(
    outingInventoryId: string,
    itemId: string,
    itemName: string,
    patrolName: string
  ) {
    setCheckoutTarget({
      id: outingInventoryId,
      itemId,
      name: itemName,
      patrolName: patrolName || "Troop",
    });
    setCheckoutForm({
      unit_id: "",
      unit_label: "",
      condition: "good",
    });
  }

  async function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutTarget) return;
    setError(null);
    setCheckingOut(true);
    const res = await fetch(`/api/outings/${outingId}/equipment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "checkout",
        outing_inventory_id: checkoutTarget.id,
        unit_id: checkoutForm.unit_id || null,
        unit_label: checkoutForm.unit_label.trim() || null,
        condition: checkoutForm.condition,
      }),
    });
    setCheckingOut(false);
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Checkout failed");
      return;
    }
    setCheckoutTarget(null);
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
      const optimizedPhoto = await compressImageForUpload(returnPhoto);
      const fd = new FormData();
      fd.append("file", optimizedPhoto);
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
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-900">{outing.name}</h2>
            <Badge variant="blue">{outing.outing_type}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {outing.start_date} to {outing.end_date} • {outing.location || "Location TBD"}
          </p>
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
          {canManageRsvp && (
            <button
              type="button"
              onClick={openEditDetails}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-4 w-4" />
              Edit Details
            </button>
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
        <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <span className="block text-[11px] font-semibold uppercase text-slate-400">
              SPL
            </span>
            <div className="font-medium text-slate-900 space-y-0.5">
              {(() => {
                const raw = outing.details?.scoutLeader || "TBD";
                if (raw.trim().toLowerCase() === "tbd") return "TBD";
                return raw.split(",").map((entry, idx) => {
                  const trimmed = entry.trim();
                  const match = trimmed.match(/^(.*?)\s*\(([^)@\s]+@[^)\s]+)\)\s*$/);
                  const name = match ? match[1].trim() : trimmed;
                  const email =
                    match?.[2]?.trim() ||
                    leaderEmailByName[name.toLowerCase()] ||
                    "";
                  return (
                    <div key={`${name}-${idx}`}>
                      <span>{name}</span>
                      {email && (
                        <span className="block text-xs font-normal text-slate-500">
                          {email}
                        </span>
                      )}
                    </div>
                  );
                });
              })()}
            </div>
          </div>
          <div>
            <span className="block text-[11px] font-semibold uppercase text-slate-400">
              Adult Leader
            </span>
            <div className="font-medium text-slate-900 space-y-0.5">
              {(() => {
                const raw = outing.details?.adultLeader || "TBD";
                if (raw.trim().toLowerCase() === "tbd") return "TBD";
                return raw.split(",").map((entry, idx) => {
                  const trimmed = entry.trim();
                  const match = trimmed.match(/^(.*?)\s*\(([^)@\s]+@[^)\s]+)\)\s*$/);
                  const name = match ? match[1].trim() : trimmed;
                  const email =
                    match?.[2]?.trim() ||
                    leaderEmailByName[name.toLowerCase()] ||
                    "";
                  return (
                    <div key={`${name}-${idx}`}>
                      <span>{name}</span>
                      {email && (
                        <span className="block text-xs font-normal text-slate-500">
                          {email}
                        </span>
                      )}
                    </div>
                  );
                });
              })()}
            </div>
          </div>
          <div>
            <span className="block text-[11px] font-semibold uppercase text-slate-400">
              Event
            </span>
            <span className="font-medium text-slate-900">
              {outing.details?.eventLabel || outing.name}
            </span>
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
          const parseParticipantAnswers = (roleField: string | null) => {
            if (!roleField || !roleField.startsWith("{")) return {} as Record<string, string>;
            try {
              const parsed = JSON.parse(roleField) as { answers?: Record<string, string> };
              return parsed.answers ?? {};
            } catch {
              return {} as Record<string, string>;
            }
          };

          const confirmed = (outing.participants ?? []).filter(
            (p) => p.rsvp_status === "confirmed"
          );
          const scoutRows = confirmed.filter((p) => p.participant_type === "scout");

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
              forScout: "Self (Adult RSVP)",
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
                    Participating Scouts ({scoutRows.length})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Scout Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Patrol</th>
                        <th className="px-4 py-3">Leadership Role</th>
                        <th className="px-4 py-3">Dietary Restrictions</th>
                        <th className="px-4 py-3">Emergency Contact</th>
                        <th className="px-4 py-3">Registered By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {scoutRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                            No confirmed Scouts yet.
                          </td>
                        </tr>
                      ) : (
                        scoutRows.map((s) => {
                          const ans = parseParticipantAnswers(s.role);
                          const splNames = new Set(
                            (outing.details?.scoutLeader ?? "")
                              .split(",")
                              .map((x) => x.trim().toLowerCase())
                              .filter((x) => x && x !== "tbd")
                          );
                          const splEmails = new Set(
                            (outing.spl_emails ?? [])
                              .map((x) => x.trim().toLowerCase())
                              .filter(Boolean)
                          );
                          const scoutEmail = (
                            ans.scout_email ||
                            s.user?.email ||
                            ""
                          )
                            .trim()
                            .toLowerCase();
                          const isScoutSpl =
                            splNames.has(s.participant_name.trim().toLowerCase()) ||
                            (Boolean(scoutEmail) && splEmails.has(scoutEmail));

                          const assignedPatrol = (outing.patrols ?? []).find((p) =>
                            p.memberIds.includes(s.id)
                          );
                          const patrolLabel = isScoutSpl
                            ? "SPL"
                            : assignedPatrol?.name || "Unassigned";

                          let leadershipLabel = "—";
                          if (isScoutSpl) {
                            leadershipLabel = "SPL";
                          } else if (assignedPatrol?.patrolLeaderId === s.id) {
                            leadershipLabel = "Patrol Leader (PL)";
                          } else if (
                            assignedPatrol?.assistantPatrolLeaderId === s.id
                          ) {
                            leadershipLabel = "Asst. Patrol Leader (APL)";
                          }

                          return (
                            <tr key={s.id} className="hover:bg-slate-50/60">
                              <td className="px-4 py-3 font-medium text-slate-900">
                                {s.participant_name}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-600">
                                {ans.scout_email || s.user?.email || "—"}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-600">
                                {isScoutSpl ? (
                                  <Badge variant="green">SPL</Badge>
                                ) : (
                                  patrolLabel
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-600">
                                {isScoutSpl ? (
                                  <Badge variant="green">SPL</Badge>
                                ) : (
                                  leadershipLabel
                                )}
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
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Attendance / Driving</th>
                        <th className="px-4 py-3">Seat Belts (excl. driver)</th>
                        <th className="px-4 py-3">Vehicle</th>
                        <th className="px-4 py-3">Linked Scout</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {attendingParentRows.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                            No confirmed Adults yet.
                          </td>
                        </tr>
                      ) : (
                        attendingParentRows.map((a) => (
                          <tr key={a.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3 font-medium text-slate-900">{a.name}</td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              {a.email || "—"}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700">
                              {a.drivingChoice}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">{a.seatBelts}</td>
                            <td className="px-4 py-3 text-xs text-slate-600">{a.vehicle}</td>
                            <td className="px-4 py-3 text-xs text-slate-500">{a.forScout}</td>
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
      {/* Camping Packing Checklist */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-900">
              Camping Packing Checklist ({selectedChecklist.length} selected)
            </h3>
            <p className="text-xs text-slate-500">
              {canManageRsvp || canManageEquipment
                ? "Leaders and the assigned SPL can pick what Scouts should bring for this event. Selected items are shown read-only to all Scouts."
                : "Read-only packing checklist selected by your Troop Leaders / SPL for this event."}
            </p>
          </div>
          {(canManageRsvp || canManageEquipment) && (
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

        {canManageRsvp || canManageEquipment ? (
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
        )}
      </section>

      {/* Request / Assign Equipment Form */}
      {canRequestEquipment && (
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
            {inventory.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name} (Available: {it.available_quantity} / {it.quantity_owned})
              </option>
            ))}
          </select>
        </div>
        <div className="w-44">
          <label className="block text-xs font-medium text-slate-700">Patrol / Use</label>
          <select
            value={assignForm.patrol_name}
            onChange={(e) => setAssignForm({ ...assignForm, patrol_name: e.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="Troop">Troop (Common Use)</option>
            {(outing.patrols ?? []).map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="w-24">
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
          Request
        </button>
        </form>
      )}

      {/* Equipment Checklist Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Equipment</th>
              <th className="px-4 py-3">Patrol</th>
              <th className="px-4 py-3">Requested By</th>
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
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  No equipment assigned to this outing yet.
                </td>
              </tr>
            ) : (
              outing.equipment.map((eq) => {
                const reqUser = eq.requester ?? eq.responsible_user;
                return (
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
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {eq.notes || "Troop"}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {reqUser ? (
                      <div>
                        <div className="font-medium text-slate-900">{reqUser.full_name}</div>
                        <div className="text-[11px] text-slate-500">{reqUser.email}</div>
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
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
                    {canManageEquipment && eq.status === "assigned" && (
                      <button
                        type="button"
                        onClick={() =>
                          openCheckoutModal(
                            eq.id,
                            eq.item.id,
                            eq.item.name,
                            eq.notes || "Troop"
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Check Out
                      </button>
                    )}
                    {canManageEquipment && eq.status === "checked_out" && (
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
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {checkoutTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCheckoutSubmit}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Check Out: {checkoutTarget.name}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Assigning to: <strong className="text-slate-700">{checkoutTarget.patrolName}</strong>
              </p>
            </div>
            {(() => {
              const invItem = inventory.find((i) => i.id === checkoutTarget.itemId) as
                | (InventoryItem & { units?: Array<{ id: string; unit_label: string; status: string }> })
                | undefined;
              const availUnits = (invItem?.units ?? []).filter((u) => u.status === "available");
              if (availUnits.length === 0) return null;
              return (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Pick Existing Unit Label (optional)
                  </label>
                  <select
                    value={checkoutForm.unit_id}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const picked = availUnits.find((u) => u.id === uid);
                      setCheckoutForm({
                        ...checkoutForm,
                        unit_id: uid,
                        unit_label: picked ? picked.unit_label : checkoutForm.unit_label,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">-- Or type a custom label below --</option>
                    {availUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.unit_label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })()}
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Item Label Given to Patrol
              </label>
              <input
                type="text"
                placeholder="e.g., Tent #3 or Green Stove B"
                value={checkoutForm.unit_label}
                onChange={(e) =>
                  setCheckoutForm({
                    ...checkoutForm,
                    unit_id: "",
                    unit_label: e.target.value,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Checkout Condition
              </label>
              <select
                value={checkoutForm.condition}
                onChange={(e) =>
                  setCheckoutForm({ ...checkoutForm, condition: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="new">New</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCheckoutTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={checkingOut}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {checkingOut ? "Checking Out..." : "Confirm Check Out"}
              </button>
            </div>
          </form>
        </div>
      )}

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
                <label className="block text-xs font-medium text-slate-700">SPL(s)</label>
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
    </div>
  );
}
