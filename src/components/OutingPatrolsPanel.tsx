"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Users,
  GripVertical,
  Shield,
  Save,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  UtensilsCrossed,
  Tent,
  Plus,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui";
import {
  PATROL_MENU_OPTIONS,
  type ActionAudit,
  type PatrolGearAssignment,
  type PatrolGearItem,
  type PatrolGroup,
  type PatrolIngredientAssignment,
  type PatrolMenuItem,
  type PatrolPaymentSettlement,
  type PatrolScoutPurchaseInfo,
} from "@/lib/outing-rsvp";

interface ScoutOption {
  id: string;
  name: string;
  email: string;
  patrol_name: string | null;
  leadership_interest: string;
  scout_rank?: string;
  dietary_restrictions?: string;
}

export function OutingPatrolsPanel({ outingId }: { outingId: string }) {
  const [loading, setLoading] = useState(true);
  const [scouts, setScouts] = useState<ScoutOption[]>([]);
  const [adults, setAdults] = useState<ScoutOption[]>([]);
  const [patrols, setPatrols] = useState<PatrolGroup[]>([]);
  const [patrolsPublished, setPatrolsPublished] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [currentUserEmail, setCurrentUserEmail] = useState("");
  const [currentUserName, setCurrentUserName] = useState("");
  const [outingEndDate, setOutingEndDate] = useState("");
  const [menuExpandedByPatrol, setMenuExpandedByPatrol] = useState<Record<string, boolean>>({});
  const [menuDraftByPatrol, setMenuDraftByPatrol] = useState<
    Record<string, { category: "Dinner" | "Breakfast"; itemName: string }>
  >({});
  const [savingMenuPatrolId, setSavingMenuPatrolId] = useState<string | null>(null);
  const [inventoryItems, setInventoryItems] = useState<
    Array<{ id: string; name: string; available_quantity: number; quantity_owned: number }>
  >([]);
  const [gearExpandedByPatrol, setGearExpandedByPatrol] = useState<Record<string, boolean>>({});
  const [gearDraftByPatrol, setGearDraftByPatrol] = useState<
    Record<string, { itemId: string; quantity: string }>
  >({});
  const [savingGearPatrolId, setSavingGearPatrolId] = useState<string | null>(null);
  const [assignmentsExpandedByPatrol, setAssignmentsExpandedByPatrol] = useState<
    Record<string, boolean>
  >({});
  const [dragIngredient, setDragIngredient] = useState<{
    patrolId: string;
    ingredient: string;
  } | null>(null);
  const [dragGear, setDragGear] = useState<{
    patrolId: string;
    gear: PatrolGearItem;
  } | null>(null);
  const [priceDrafts, setPriceDrafts] = useState<
    Record<string, { amount: string; paymentDetails: string }>
  >({});
  const [savingAssignmentsPatrolId, setSavingAssignmentsPatrolId] = useState<string | null>(null);
  const [rsvpEnabled, setRsvpEnabled] = useState(false);
  const [patrolCountInput, setPatrolCountInput] = useState(2);
  const [dragScoutId, setDragScoutId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/outings/${outingId}/patrols`, {
      cache: "no-store",
    });
    const data = await res.json();
    if (res.ok) {
      setScouts(data.scouts ?? []);
      setAdults(data.adults ?? []);
      const loadedPatrols: PatrolGroup[] = data.patrols ?? [];
      setPatrols(loadedPatrols);
      setPatrolsPublished(Boolean(data.patrolsPublished));
      const scoutPatrolCount = loadedPatrols.filter(
        (p) => p.id !== "patrol-adults" && p.name.trim().toLowerCase() !== "adults"
      ).length;
      if (scoutPatrolCount > 0) {
        setPatrolCountInput(scoutPatrolCount);
      }
      setCanEdit(Boolean(data.canEditPatrols));
      setCurrentUserEmail(String(data.currentUserEmail ?? "").trim().toLowerCase());
      setCurrentUserName(String(data.currentUserName ?? "").trim());
      setOutingEndDate(String(data.endDate ?? ""));
      setInventoryItems(data.inventoryItems ?? []);
      setRsvpEnabled(Boolean(data.rsvpEnabled));
    }
    setLoading(false);
  }, [outingId]);

  useEffect(() => {
    load();
  }, [load]);

  function handleApplyPatrolCount() {
    const target = Math.max(1, Math.min(10, Number(patrolCountInput) || 1));
    setPatrols((prev) => {
      const adultsPatrols = prev.filter(
        (p) => p.id === "patrol-adults" || p.name.trim().toLowerCase() === "adults"
      );
      const scoutPatrols = prev.filter(
        (p) => p.id !== "patrol-adults" && p.name.trim().toLowerCase() !== "adults"
      );
      if (target === scoutPatrols.length) return prev;
      if (target > scoutPatrols.length) {
        const added: PatrolGroup[] = [];
        for (let i = scoutPatrols.length; i < target; i++) {
          added.push({
            id: `patrol_${Date.now()}_${i}`,
            name: `Patrol ${i + 1}`,
            patrolLeaderId: null,
            assistantPatrolLeaderId: null,
            memberIds: [],
          });
        }
        return [...scoutPatrols, ...added, ...adultsPatrols];
      }
      return [...scoutPatrols.slice(0, target), ...adultsPatrols];
    });
  }

  function assignScoutToPatrol(scoutId: string, targetPatrolId: string | null) {
    if (adults.some((a) => a.id === scoutId)) return;
    if (targetPatrolId) {
      const target = patrols.find((p) => p.id === targetPatrolId);
      if (
        target &&
        (target.id === "patrol-adults" || target.name.trim().toLowerCase() === "adults")
      ) {
        return;
      }
    }
    const scout = scouts.find((s) => s.id === scoutId);
    const wantsPl = scout?.leadership_interest.trim().toLowerCase() === "patrol leader";
    setPatrols((prev) =>
      prev.map((p) => {
        if (p.id === "patrol-adults" || p.name.trim().toLowerCase() === "adults") {
          return p;
        }
        const withoutScout = p.memberIds.filter((id) => id !== scoutId);
        const isTarget = p.id === targetPatrolId;
        const nextMembers = isTarget ? [...withoutScout, scoutId] : withoutScout;
        let nextPl =
          p.patrolLeaderId && nextMembers.includes(p.patrolLeaderId)
            ? p.patrolLeaderId
            : null;
        if (isTarget && !nextPl && wantsPl) {
          nextPl = scoutId;
        }
        return {
          ...p,
          memberIds: nextMembers,
          patrolLeaderId: nextPl,
          assistantPatrolLeaderId: null,
        };
      })
    );
  }

  function createPatrolWithScout(scoutId: string) {
    const scout = scouts.find((s) => s.id === scoutId);
    const wantsPl = scout?.leadership_interest.trim().toLowerCase() === "patrol leader";
    const newPatrolId = `patrol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setPatrols((prev) => {
      const cleaned = prev.map((p) => {
        const nextMembers = p.memberIds.filter((id) => id !== scoutId);
        return {
          ...p,
          memberIds: nextMembers,
          patrolLeaderId:
            p.patrolLeaderId && nextMembers.includes(p.patrolLeaderId)
              ? p.patrolLeaderId
              : null,
          assistantPatrolLeaderId: null,
        };
      });
      const nextNum = cleaned.length + 1;
      setPatrolCountInput(nextNum);
      return [
        ...cleaned,
        {
          id: newPatrolId,
          name: `Patrol ${nextNum}`,
          memberIds: [scoutId],
          patrolLeaderId: wantsPl ? scoutId : null,
          assistantPatrolLeaderId: null,
        },
      ];
    });
    setNotice(
      `Created new patrol with ${scout?.name ?? "scout"}.`
    );
  }

  function updatePatrol(patrolId: string, patch: Partial<PatrolGroup>) {
    setPatrols((prev) =>
      prev.map((p) => (p.id === patrolId ? { ...p, ...patch } : p))
    );
  }

  async function savePatrolMenu(patrolId: string, nextMenuItems: PatrolMenuItem[]) {
    setSavingMenuPatrolId(patrolId);
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/patrols`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_menu",
        patrolId,
        menuItems: nextMenuItems,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSavingMenuPatrolId(null);
    if (!res.ok) {
      setError(data.error || "Failed to save patrol menu");
      return;
    }
    updatePatrol(patrolId, { menuItems: nextMenuItems });
    setNotice("Patrol menu saved!");
  }

  async function savePatrolGear(patrolId: string, nextGearItems: PatrolGearItem[]) {
    setSavingGearPatrolId(patrolId);
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/patrols`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_gear",
        patrolId,
        gearItems: nextGearItems,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSavingGearPatrolId(null);
    if (!res.ok) {
      setError(data.error || "Failed to save patrol gear");
      return;
    }
    updatePatrol(patrolId, { gearItems: nextGearItems });
    if (Array.isArray(data.inventoryItems)) {
      setInventoryItems(data.inventoryItems);
    }
    setNotice("Patrol gear saved!");
  }

  function makeAudit(): ActionAudit {
    return {
      name: currentUserName || currentUserEmail || "Member",
      email: currentUserEmail,
      at: new Date().toISOString(),
    };
  }

  function formatAuditTooltip(audit?: ActionAudit | null): string | undefined {
    if (!audit) return undefined;
    const when = audit.at ? new Date(audit.at).toLocaleString() : "";
    return `${audit.name}${audit.email ? ` (${audit.email})` : ""}${when ? ` • ${when}` : ""}`;
  }

  async function savePatrolAssignments(
    patrolId: string,
    patch: {
      ingredientAssignments?: PatrolIngredientAssignment[];
      gearAssignments?: PatrolGearAssignment[];
      scoutPurchases?: Record<string, PatrolScoutPurchaseInfo>;
      paymentSettlements?: PatrolPaymentSettlement[];
    }
  ) {
    setSavingAssignmentsPatrolId(patrolId);
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/patrols`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_assignments",
        patrolId,
        ...patch,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSavingAssignmentsPatrolId(null);
    if (!res.ok) {
      setError(data.error || "Failed to save patrol assignments");
      return;
    }
    updatePatrol(patrolId, patch);
    setNotice("Patrol assignments updated!");
  }

  function handleRandomizePatrols() {
    if (scouts.length === 0) return;

    const adultsPatrols = patrols.filter(
      (p) => p.id === "patrol-adults" || p.name.trim().toLowerCase() === "adults"
    );
    const existingScoutPatrols = patrols.filter(
      (p) => p.id !== "patrol-adults" && p.name.trim().toLowerCase() !== "adults"
    );

    const minPatrolsForMax8 = Math.max(1, Math.ceil(scouts.length / 8));
    const maxPatrolsForMin5 = Math.max(1, Math.floor(scouts.length / 5));

    let targetCount =
      existingScoutPatrols.length > 0
        ? existingScoutPatrols.length
        : Math.max(1, Math.min(10, patrolCountInput || 2));
    if (scouts.length >= 5) {
      if (targetCount < minPatrolsForMax8) targetCount = minPatrolsForMax8;
      if (targetCount > maxPatrolsForMin5) targetCount = maxPatrolsForMin5;
    } else {
      targetCount = 1;
    }
    targetCount = Math.max(1, Math.min(10, targetCount));
    setPatrolCountInput(targetCount);

    const existingNames = existingScoutPatrols.map((p) => p.name);
    const basePatrols: PatrolGroup[] = Array.from({ length: targetCount }, (_, idx) => ({
      id: existingScoutPatrols[idx]?.id ?? `patrol-${Date.now()}-${idx + 1}`,
      name: existingNames[idx] ?? `Patrol ${idx + 1}`,
      memberIds: [],
      patrolLeaderId: null,
      assistantPatrolLeaderId: null,
    }));

    const RANK_ORDER: Record<string, number> = {
      "no rank": 0,
      scout: 1,
      tenderfoot: 2,
      "second class": 3,
      "first class": 4,
      star: 5,
      life: 6,
      eagle: 7,
    };
    const getRankScore = (rank?: string) =>
      RANK_ORDER[(rank ?? "").trim().toLowerCase()] ?? 0;
    const compareLeadershipPriority = (a: ScoutOption, b: ScoutOption) => {
      const rankDiff = getRankScore(b.scout_rank) - getRankScore(a.scout_rank);
      if (rankDiff !== 0) return rankDiff;
      return a.name.localeCompare(b.name);
    };

    const shuffleList = <T,>(arr: T[]) => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    const plCandidates = shuffleList(
      scouts.filter((s) => s.leadership_interest.trim().toLowerCase() === "patrol leader")
    );
    const otherLeaders = shuffleList(
      scouts.filter((s) => {
        const li = s.leadership_interest.trim().toLowerCase();
        return Boolean(li) && li !== "patrol leader" && li !== "no" && li !== "none at all";
      })
    );
    const nonLeaders = shuffleList(
      scouts.filter((s) => {
        const li = s.leadership_interest.trim().toLowerCase();
        return !li || li === "no" || li === "none at all";
      })
    );

    const pickSmallestPatrol = (pool: PatrolGroup[]) => {
      const under8 = pool.filter((p) => p.memberIds.length < 8);
      const candidates = under8.length > 0 ? under8 : pool;
      let smallest = candidates[0];
      for (const p of candidates) {
        if (p.memberIds.length < smallest.memberIds.length) {
          smallest = p;
        }
      }
      return smallest;
    };

    // 1. Place Patrol Leader candidates in separate patrols first
    plCandidates.forEach((s, idx) => {
      const target = basePatrols[idx % basePatrols.length];
      target.memberIds.push(s.id);
    });

    // Assign PL for each patrol: highest rank wins, alphabetical tiebreaker
    for (const p of basePatrols) {
      const patrolPlCandidates = plCandidates
        .filter((s) => p.memberIds.includes(s.id))
        .sort(compareLeadershipPriority);
      if (patrolPlCandidates.length > 0) {
        p.patrolLeaderId = patrolPlCandidates[0].id;
      }
    }

    // 2. Distribute other leadership-interested scouts, keeping same-position requests apart when possible
    const byPosition = new Map<string, ScoutOption[]>();
    for (const s of otherLeaders) {
      const key = s.leadership_interest.trim().toLowerCase();
      if (!byPosition.has(key)) byPosition.set(key, []);
      byPosition.get(key)!.push(s);
    }
    for (const [, group] of byPosition.entries()) {
      group.forEach((s, idx) => {
        const startIdx = idx % basePatrols.length;
        const rotated = [
          ...basePatrols.slice(startIdx),
          ...basePatrols.slice(0, startIdx),
        ];
        const under8 = rotated.find((p) => p.memberIds.length < 8);
        const target = under8 ?? pickSmallestPatrol(basePatrols);
        target.memberIds.push(s.id);
      });
    }

    // 3. Place scouts who did NOT request a leadership position into patrols that already have a PL
    const patrolsWithPl = basePatrols.filter((p) => Boolean(p.patrolLeaderId));
    nonLeaders.forEach((s) => {
      const withPlUnder8 = patrolsWithPl.filter((p) => p.memberIds.length < 8);
      const pool =
        withPlUnder8.length > 0
          ? withPlUnder8
          : patrolsWithPl.length > 0 && basePatrols.every((p) => p.memberIds.length >= 8)
            ? patrolsWithPl
            : basePatrols;
      const target = pickSmallestPatrol(pool);
      target.memberIds.push(s.id);
    });

    setPatrols([...basePatrols, ...adultsPatrols]);
    setNotice(
      scouts.length < 5
        ? `Scouts distributed (${scouts.length} confirmed — fewer than 5 scouts, so the 5–8 range cannot be met yet).`
        : "Scouts randomly distributed into patrols of 5–8 with Patrol Leaders assigned by rank/alphabetical order. Click Save for draft or Publish to release to scouts."
    );
  }

  async function handleSave(publish: boolean) {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/patrols`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patrols, publish }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Failed to save patrol assignments");
      return;
    }
    if (Array.isArray(data.patrols)) {
      setPatrols(data.patrols);
    }
    setPatrolsPublished(Boolean(data.patrolsPublished));
    setNotice(
      publish
        ? "Patrol assignments published to all scouts!"
        : "Patrol assignments saved as draft (not published to scouts yet)."
    );
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Loading patrol assignments...</div>;
  }

  const assignedIds = new Set(patrols.flatMap((p) => p.memberIds));
  const unassignedScouts = scouts.filter((s) => !assignedIds.has(s.id));
  const scoutMap = new Map([...scouts, ...adults].map((s) => [s.id, s]));

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => {
        if (canEdit && dragScoutId) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (canEdit && dragScoutId) {
          createPatrolWithScout(dragScoutId);
          setDragScoutId(null);
        }
      }}
    >
      {canEdit && rsvpEnabled && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
          <div>
            <strong>RSVP Form is still open:</strong> Members can still submit or change
            their RSVP responses. Once registration closes, turn off{" "}
            <em>RSVP Form Open to Members</em> under{" "}
            <strong>Manage RSVP &amp; Responses</strong> so late signups don&apos;t miss
            patrol assignment.
          </div>
        </div>
      )}
      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>
      )}

      {/* SPL / Leader Controls */}
      {canEdit && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Number of Patrols
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={patrolCountInput}
                  onChange={(e) => setPatrolCountInput(Number(e.target.value))}
                  className="mt-1 w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyPatrolCount}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Create / Update Patrols
              </button>
              <button
                type="button"
                onClick={handleRandomizePatrols}
                disabled={scouts.length === 0}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                Randomize Patrols
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={patrolsPublished ? "green" : "amber"}>
                {patrolsPublished ? "Published" : "Not Published"}
              </Badge>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(patrolsPublished)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(!patrolsPublished)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${
                  patrolsPublished
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                <Save className="h-4 w-4" />
                {saving
                  ? patrolsPublished
                    ? "Un-publishing..."
                    : "Publishing..."
                  : patrolsPublished
                    ? "Un-publish"
                    : "Publish"}
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-500 border-t border-slate-100 pt-2.5">
            If you just want to save the current patrol assignment without publishing it, click{" "}
            <strong>Save</strong>. If you want to release it to the scouts attending the event,
            click <strong>Publish</strong>.
          </p>
          {patrols.length > 0 && (
            <div className="border-t border-slate-100 pt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">Patrol Sizes:</span>
                {patrols.map((p) => {
                  const count = p.memberIds.length;
                  const isAdults =
                    p.id === "patrol-adults" || p.name.trim().toLowerCase() === "adults";
                  const outOfRange = !isAdults && (count < 5 || count > 8);
                  return (
                    <Badge key={p.id} variant={isAdults ? "slate" : outOfRange ? "amber" : "green"}>
                      {p.name}: {count} {isAdults ? (count === 1 ? "adult" : "adults") : count === 1 ? "scout" : "scouts"}
                    </Badge>
                  );
                })}
              </div>
              {patrols.some(
                (p) =>
                  p.id !== "patrol-adults" &&
                  p.name.trim().toLowerCase() !== "adults" &&
                  (p.memberIds.length < 5 || p.memberIds.length > 8)
              ) && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                  <span>
                    Recommended patrol size is <strong>5–8 scouts</strong>. Patrols outside this
                    range:{" "}
                    {patrols
                      .filter(
                        (p) =>
                          p.id !== "patrol-adults" &&
                          p.name.trim().toLowerCase() !== "adults" &&
                          (p.memberIds.length < 5 || p.memberIds.length > 8)
                      )
                      .map((p) => `${p.name} (${p.memberIds.length})`)
                      .join(", ")}
                    .
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {!canEdit && !patrolsPublished && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Patrol assignments have not been published yet. Please check back later.
        </div>
      )}

      {/* Unassigned Scouts Pool */}
      <section
        onDragOver={(e) => canEdit && e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (canEdit && dragScoutId) {
            assignScoutToPatrol(dragScoutId, null);
            setDragScoutId(null);
          }
        }}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-700" />
            {canEdit
              ? `Unassigned Scouts (${unassignedScouts.length} of ${scouts.length} confirmed)`
              : `Confirmed Scouts (${scouts.length})`}
          </h3>
          {canEdit && (
            <span className="text-xs text-slate-500">
              Drag &amp; drop Scouts into Patrol blocks below, or drop outside any patrol box to create a new patrol
            </span>
          )}
        </div>

        {scouts.length === 0 ? (
          <p className="text-xs text-slate-500">
            No confirmed Scout RSVPs yet. Scouts will appear here once they submit the RSVP form.
          </p>
        ) : unassignedScouts.length === 0 ? (
          <p className="text-xs text-emerald-700 font-medium">
            All confirmed Scouts are assigned to patrols!
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {unassignedScouts.map((s) => (
              <div
                key={s.id}
                draggable={canEdit}
                onDragStart={() => setDragScoutId(s.id)}
                onDragEnd={() => setDragScoutId(null)}
                className={`inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs ${
                  canEdit ? "cursor-grab active:cursor-grabbing hover:border-emerald-400" : ""
                }`}
              >
                {canEdit && <GripVertical className="h-3.5 w-3.5 text-slate-400" />}
                <div>
                  <span className="font-medium text-slate-900">{s.name}</span>
                  {s.scout_rank && (
                    <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      {s.scout_rank}
                    </span>
                  )}
                  {s.email && (
                    <span className="ml-1.5 text-[11px] text-slate-500">({s.email})</span>
                  )}
                </div>
                {s.leadership_interest &&
                  s.leadership_interest !== "No" &&
                  s.leadership_interest !== "None at all" && (
                    <Badge variant="purple">{s.leadership_interest}</Badge>
                  )}
                {canEdit && patrols.length > 0 && (
                  <select
                    aria-label={`Assign ${s.name} to patrol`}
                    value=""
                    onChange={(e) => {
                      if (e.target.value) assignScoutToPatrol(s.id, e.target.value);
                    }}
                    className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px]"
                  >
                    <option value="">Move to...</option>
                    {patrols
                      .filter(
                        (p) => p.id !== "patrol-adults" && p.name.trim().toLowerCase() !== "adults"
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Patrol Blocks */}
      {patrols.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {canEdit
            ? 'Choose the number of patrols above and click "Create / Update Patrols" to start assigning Scouts.'
            : "Patrol assignments have not been published yet."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {patrols.map((p) => {
            const members = p.memberIds
              .map((id) => scoutMap.get(id))
              .filter((s): s is ScoutOption => Boolean(s));
            const plName = p.patrolLeaderId ? scoutMap.get(p.patrolLeaderId)?.name : null;

            const isAdultsPatrol =
              p.id === "patrol-adults" || p.name.trim().toLowerCase() === "adults";

            // Compute patrol warnings for header (skip for Adults patrol)
            const todayStr = new Date().toISOString().slice(0, 10);
            const isAfterOuting = Boolean(outingEndDate && todayStr > outingEndDate);
            const pMenuItems = p.menuItems ?? [];
            const pIngAssignments = p.ingredientAssignments ?? [];
            const pScoutPurchases = p.scoutPurchases ?? {};
            const pSettlements = p.paymentSettlements ?? [];

            const distinctIngKeys = new Set<string>();
            for (const mi of pMenuItems) {
              for (const ing of mi.ingredients ?? []) {
                const clean = ing.trim().toLowerCase();
                if (clean) distinctIngKeys.add(clean);
              }
            }
            const assignedIngKeys = new Set(
              pIngAssignments.map((ia) => ia.ingredient.trim().toLowerCase())
            );
            const unassignedIngCount = Array.from(distinctIngKeys).filter(
              (k) => !assignedIngKeys.has(k)
            ).length;
            const unpurchasedCount = pIngAssignments.filter((ia) => !ia.purchased).length;

            const pTotalSpent = members.reduce((sum, m) => {
              const sp = pScoutPurchases[m.id];
              const amt = sp?.hasPriceEntered && sp.amountSpent ? Number(sp.amountSpent) : 0;
              return sum + (Number.isFinite(amt) ? amt : 0);
            }, 0);
            const pPayees = members.filter((m) => {
              const sp = pScoutPurchases[m.id];
              return Boolean(sp?.hasPriceEntered && Number(sp.amountSpent ?? 0) > 0);
            });
            let pTotalPairs = 0;
            let pCompletedPairs = 0;
            if (pPayees.length > 0 && members.length > 1) {
              for (const payee of pPayees) {
                for (const payer of members) {
                  if (payer.id === payee.id) continue;
                  pTotalPairs += 1;
                  const match = pSettlements.find(
                    (ps) => ps.payerScoutId === payer.id && ps.payeeScoutId === payee.id
                  );
                  if (match?.paid && match?.confirmed) pCompletedPairs += 1;
                }
              }
            }

            const patrolWarnings: Array<{ label: string; variant: "red" | "amber" }> = [];
            if (!isAdultsPatrol) {
              if (!isAfterOuting) {
              if (pMenuItems.length === 0) {
                patrolWarnings.push({ label: "Menu not selected", variant: "amber" });
              }
              if (distinctIngKeys.size > 0 && unassignedIngCount > 0) {
                patrolWarnings.push({
                  label: `Ingredients not assigned (${unassignedIngCount})`,
                  variant: "amber",
                });
              }
              if (pIngAssignments.length > 0 && unpurchasedCount > 0) {
                patrolWarnings.push({
                  label: `Items not purchased (${unpurchasedCount})`,
                  variant: "amber",
                });
              }
            } else {
              const hasFood = pMenuItems.length > 0 || pIngAssignments.length > 0;
              if (hasFood && members.length > 0 && pTotalSpent <= 0) {
                patrolWarnings.push({ label: "Expenses not added", variant: "red" });
              }
              if (pTotalPairs > 0 && pCompletedPairs < pTotalPairs) {
                patrolWarnings.push({
                  label: `Expenses not settled (${pTotalPairs - pCompletedPairs} of ${pTotalPairs} pending)`,
                  variant: "red",
                });
              }
            }
            }

            return (
              <div
                key={p.id}
                onDragOver={(e) => {
                  if (canEdit && !isAdultsPatrol) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (canEdit && !isAdultsPatrol && dragScoutId) {
                    assignScoutToPatrol(dragScoutId, p.id);
                    setDragScoutId(null);
                  }
                }}
                className="rounded-xl border-2 border-slate-200 bg-white p-5 shadow-xs space-y-4 transition hover:border-emerald-300"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit ? (
                      <input
                        type="text"
                        value={p.name}
                        onChange={(e) => updatePatrol(p.id, { name: e.target.value })}
                        className="font-bold text-slate-900 rounded border border-transparent px-1.5 py-0.5 hover:border-slate-300 focus:border-emerald-600 focus:outline-none"
                      />
                    ) : (
                      <h4 className="font-bold text-slate-900">{p.name}</h4>
                    )}
                    {patrolWarnings.map((w) => (
                      <Badge key={w.label} variant={w.variant}>
                        {w.label}
                      </Badge>
                    ))}
                  </div>
                  <Badge variant="slate">
                    {members.length} {isAdultsPatrol ? "Adults" : "Scouts"}
                  </Badge>
                </div>

                {/* PL Selection / Display (not shown for Adults patrol) */}
                {!isAdultsPatrol && (
                  <div className="rounded-lg bg-slate-50 p-3 text-xs">
                    <div>
                      <span className="flex items-center gap-1 font-semibold text-slate-600">
                        <Shield className="h-3 w-3 text-emerald-700" /> Patrol Leader (PL)
                      </span>
                      {canEdit ? (
                        <select
                          value={p.patrolLeaderId ?? ""}
                          onChange={(e) =>
                            updatePatrol(p.id, {
                              patrolLeaderId: e.target.value || null,
                            })
                          }
                          className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="">Select PL...</option>
                          {members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                              {m.scout_rank ? ` (${m.scout_rank})` : ""}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="mt-0.5 font-medium text-slate-900">
                          {plName || "TBD"}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Assigned Members */}
                <div className="min-h-[60px] space-y-1.5">
                  {members.length === 0 ? (
                    <p className="text-xs italic text-slate-400">
                      {canEdit ? "Drop Scouts here..." : "No Scouts assigned yet."}
                    </p>
                  ) : (
                    members.map((m) => (
                      <div
                        key={m.id}
                        draggable={canEdit && !isAdultsPatrol}
                        onDragStart={() => {
                          if (!isAdultsPatrol) setDragScoutId(m.id);
                        }}
                        onDragEnd={() => setDragScoutId(null)}
                        className={`flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-1.5 text-xs ${
                          canEdit && !isAdultsPatrol ? "cursor-grab active:cursor-grabbing" : ""
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {canEdit && !isAdultsPatrol && (
                            <GripVertical className="h-3.5 w-3.5 text-slate-400" />
                          )}
                          <div>
                            <span className="font-medium text-slate-900">{m.name}</span>
                            {m.scout_rank && (
                              <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                {m.scout_rank}
                              </span>
                            )}
                            {m.email && (
                              <span className="ml-1.5 text-[11px] text-slate-500">
                                ({m.email})
                              </span>
                            )}
                          </div>
                          {p.patrolLeaderId === m.id && (
                            <Badge variant="green">PL</Badge>
                          )}
                          {p.assistantPatrolLeaderId === m.id && (
                            <Badge variant="blue">APL</Badge>
                          )}
                        </div>
                        {canEdit && !isAdultsPatrol && (
                          <button
                            type="button"
                            onClick={() => assignScoutToPatrol(m.id, null)}
                            className="text-[11px] text-slate-400 hover:text-rose-600"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Collapsible Patrol Menu Section */}
                {(() => {
                  const plScout = p.patrolLeaderId ? scoutMap.get(p.patrolLeaderId) : null;
                  const isThisPatrolLeader = Boolean(
                    currentUserEmail &&
                      plScout?.email &&
                      plScout.email.trim().toLowerCase() === currentUserEmail
                  );
                  const canEditMenu = canEdit || isThisPatrolLeader;
                  const menuExpanded = Boolean(menuExpandedByPatrol[p.id]);
                  const menuItems = p.menuItems ?? [];
                  const draft = menuDraftByPatrol[p.id] ?? {
                    category: "Dinner" as const,
                    itemName: "",
                  };
                  const categoryOptions = PATROL_MENU_OPTIONS[draft.category] ?? [];
                  const selectedOption = categoryOptions.find(
                    (opt) => opt.name === draft.itemName
                  );

                  return (
                    <div className="border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          setMenuExpandedByPatrol((prev) => ({
                            ...prev,
                            [p.id]: !prev[p.id],
                          }))
                        }
                        className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-800 hover:text-emerald-800"
                      >
                        <span className="flex items-center gap-2">
                          {menuExpanded ? (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          )}
                          <UtensilsCrossed className="h-3.5 w-3.5 text-emerald-700" />
                          <span>Menu ({menuItems.length})</span>
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          {menuExpanded ? "Hide" : "Show"}
                        </span>
                      </button>

                      {menuExpanded && (() => {
                        const membersWithDietary = members.filter((m) => {
                          const d = (m.dietary_restrictions ?? "").trim().toLowerCase();
                          return Boolean(d) && d !== "no" && d !== "none" && d !== "n/a";
                        });
                        return (
                        <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
                          {membersWithDietary.length > 0 && (
                            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                              <div>
                                <strong>Dietary Restriction Alert:</strong>{" "}
                                {membersWithDietary
                                  .map((m) => `${m.name} (${m.dietary_restrictions})`)
                                  .join(", ")}
                                . Please choose menu items that accommodate these restrictions.
                              </div>
                            </div>
                          )}
                          {canEditMenu && (
                            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-600">
                                    Category
                                  </label>
                                  <select
                                    value={draft.category}
                                    onChange={(e) =>
                                      setMenuDraftByPatrol((prev) => ({
                                        ...prev,
                                        [p.id]: {
                                          category: e.target.value as "Dinner" | "Breakfast",
                                          itemName: "",
                                        },
                                      }))
                                    }
                                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <option value="Dinner">Dinner</option>
                                    <option value="Breakfast">Breakfast</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-600">
                                    Food Menu
                                  </label>
                                  <select
                                    value={draft.itemName}
                                    onChange={(e) =>
                                      setMenuDraftByPatrol((prev) => ({
                                        ...prev,
                                        [p.id]: {
                                          ...draft,
                                          itemName: e.target.value,
                                        },
                                      }))
                                    }
                                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <option value="">Select menu item...</option>
                                    {categoryOptions.map((opt) => (
                                      <option key={opt.name} value={opt.name}>
                                        {opt.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              {selectedOption && (
                                <div className="rounded-md bg-emerald-50/70 p-2.5 text-[11px] text-slate-700">
                                  <span className="font-semibold text-emerald-900">
                                    Ingredients:{" "}
                                  </span>
                                  {selectedOption.ingredients.join(", ")}
                                </div>
                              )}

                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  disabled={!selectedOption || savingMenuPatrolId === p.id}
                                  onClick={() => {
                                    if (!selectedOption) return;
                                    const nextItem: PatrolMenuItem = {
                                      id: `menu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                      category: draft.category,
                                      name: selectedOption.name,
                                      ingredients: selectedOption.ingredients,
                                    };
                                    savePatrolMenu(p.id, [...menuItems, nextItem]);
                                    setMenuDraftByPatrol((prev) => ({
                                      ...prev,
                                      [p.id]: { ...draft, itemName: "" },
                                    }));
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  {savingMenuPatrolId === p.id ? "Saving..." : "Add & Save Menu Item"}
                                </button>
                              </div>
                            </div>
                          )}

                          {menuItems.length === 0 ? (
                            <p className="text-xs italic text-slate-500">
                              No menu items added for this patrol yet.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {menuItems.map((mi) => (
                                <div
                                  key={mi.id}
                                  className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-2.5"
                                >
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <Badge variant={mi.category === "Dinner" ? "blue" : "amber"}>
                                        {mi.category}
                                      </Badge>
                                      <span className="font-semibold text-slate-900">{mi.name}</span>
                                    </div>
                                    {mi.ingredients?.length > 0 && (
                                      <p className="mt-1 text-[11px] text-slate-600">
                                        <span className="font-medium text-slate-700">
                                          Ingredients:
                                        </span>{" "}
                                        {mi.ingredients.join(", ")}
                                      </p>
                                    )}
                                  </div>
                                  {canEditMenu && (
                                    <button
                                      type="button"
                                      disabled={savingMenuPatrolId === p.id}
                                      onClick={() =>
                                        savePatrolMenu(
                                          p.id,
                                          menuItems.filter((x) => x.id !== mi.id)
                                        )
                                      }
                                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                      title="Remove menu item"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        );
                      })()}
                    </div>
                  );
                })()}

                {/* Collapsible Patrol Gear Section */}
                {(() => {
                  const plScout = p.patrolLeaderId ? scoutMap.get(p.patrolLeaderId) : null;
                  const isThisPatrolLeader = Boolean(
                    currentUserEmail &&
                      plScout?.email &&
                      plScout.email.trim().toLowerCase() === currentUserEmail
                  );
                  const canEditGear = canEdit || isThisPatrolLeader;
                  const gearExpanded = Boolean(gearExpandedByPatrol[p.id]);
                  const gearItems = p.gearItems ?? [];
                  const gDraft = gearDraftByPatrol[p.id] ?? { itemId: "", quantity: "1" };
                  const selectedInvItem = inventoryItems.find((it) => it.id === gDraft.itemId);

                  return (
                    <div className="border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          setGearExpandedByPatrol((prev) => ({
                            ...prev,
                            [p.id]: !prev[p.id],
                          }))
                        }
                        className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-800 hover:text-emerald-800"
                      >
                        <span className="flex items-center gap-2">
                          {gearExpanded ? (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          )}
                          <Tent className="h-3.5 w-3.5 text-emerald-700" />
                          <span>Gear ({gearItems.length})</span>
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          {gearExpanded ? "Hide" : "Show"}
                        </span>
                      </button>

                      {gearExpanded && (
                        <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
                          {canEditGear && (
                            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-3">
                              <div className="flex-1 min-w-[200px]">
                                <label className="block text-[11px] font-medium text-slate-600">
                                  Equipment (Inventory)
                                </label>
                                <select
                                  value={gDraft.itemId}
                                  onChange={(e) => {
                                    const nextId = e.target.value;
                                    const nextInv = inventoryItems.find((it) => it.id === nextId);
                                    const curNum = Number(gDraft.quantity) || 1;
                                    const nextQty = nextInv
                                      ? String(Math.min(Math.max(1, curNum), nextInv.available_quantity))
                                      : "1";
                                    setGearDraftByPatrol((prev) => ({
                                      ...prev,
                                      [p.id]: {
                                        itemId: nextId,
                                        quantity: nextQty,
                                      },
                                    }));
                                  }}
                                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                >
                                  <option value="">Select equipment...</option>
                                  {inventoryItems.map((it) => (
                                    <option key={it.id} value={it.id}>
                                      {it.name} (Available: {it.available_quantity} / {it.quantity_owned})
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="w-24">
                                <label className="block text-[11px] font-medium text-slate-600">
                                  Quantity
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={selectedInvItem ? selectedInvItem.available_quantity : undefined}
                                  value={gDraft.quantity}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    if (raw === "") {
                                      setGearDraftByPatrol((prev) => ({
                                        ...prev,
                                        [p.id]: { ...gDraft, quantity: "" },
                                      }));
                                      return;
                                    }
                                    const parsed = parseInt(raw, 10);
                                    if (Number.isNaN(parsed)) return;
                                    const maxAvail = selectedInvItem?.available_quantity;
                                    const nextVal =
                                      maxAvail && parsed > maxAvail ? maxAvail : Math.max(1, parsed);
                                    setGearDraftByPatrol((prev) => ({
                                      ...prev,
                                      [p.id]: { ...gDraft, quantity: String(nextVal) },
                                    }));
                                  }}
                                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={!selectedInvItem || savingGearPatrolId === p.id}
                                onClick={() => {
                                  if (!selectedInvItem) return;
                                  const qty = Math.min(
                                    Math.max(1, parseInt(gDraft.quantity, 10) || 1),
                                    selectedInvItem.available_quantity
                                  );
                                  const nextItem: PatrolGearItem = {
                                    id: `gear-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                    itemId: selectedInvItem.id,
                                    itemName: selectedInvItem.name,
                                    quantity: qty,
                                  };
                                  savePatrolGear(p.id, [...gearItems, nextItem]);
                                  setGearDraftByPatrol((prev) => ({
                                    ...prev,
                                    [p.id]: { itemId: "", quantity: "1" },
                                  }));
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {savingGearPatrolId === p.id ? "Saving..." : "Add & Save Gear"}
                              </button>
                            </div>
                          )}

                          {gearItems.length === 0 ? (
                            <p className="text-xs italic text-slate-500">
                              No gear selected for this patrol yet.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {gearItems.map((gi) => (
                                <div
                                  key={gi.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-slate-900">
                                      {gi.itemName}
                                    </span>
                                    <Badge variant="slate">Qty: {gi.quantity}</Badge>
                                  </div>
                                  {canEditGear && (
                                    <button
                                      type="button"
                                      disabled={savingGearPatrolId === p.id}
                                      onClick={() =>
                                        savePatrolGear(
                                          p.id,
                                          gearItems.filter((x) => x.id !== gi.id)
                                        )
                                      }
                                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                      title="Remove gear item"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Collapsible Assignments Section (Distinct Ingredients + Drag/Drop to Scouts + Cost Split & Settlements) */}
                {(() => {
                  const plScout = p.patrolLeaderId ? scoutMap.get(p.patrolLeaderId) : null;
                  const isThisPatrolLeader = Boolean(
                    currentUserEmail &&
                      plScout?.email &&
                      plScout.email.trim().toLowerCase() === currentUserEmail
                  );
                  const canAssignIngredients = canEdit || isThisPatrolLeader;
                  const assignmentsExpanded = Boolean(assignmentsExpandedByPatrol[p.id]);
                  const ingredientAssignments = p.ingredientAssignments ?? [];
                  const gearAssignments = p.gearAssignments ?? [];
                  const patrolGearList = p.gearItems ?? [];
                  const assignedGearIds = new Set(gearAssignments.map((ga) => ga.gearItemId));
                  const unassignedGear = patrolGearList.filter((gi) => !assignedGearIds.has(gi.id));
                  const scoutPurchases = p.scoutPurchases ?? {};
                  const paymentSettlements = p.paymentSettlements ?? [];

                  // Distinct ingredients from the patrol menu
                  const distinctIngredientsMap = new Map<string, string>();
                  for (const mi of p.menuItems ?? []) {
                    for (const ing of mi.ingredients ?? []) {
                      const clean = ing.trim();
                      if (!clean) continue;
                      const key = clean.toLowerCase();
                      if (!distinctIngredientsMap.has(key)) {
                        distinctIngredientsMap.set(key, clean);
                      }
                    }
                  }
                  const allDistinctIngredients = Array.from(distinctIngredientsMap.values());
                  const assignedIngredientKeys = new Set(
                    ingredientAssignments.map((ia) => ia.ingredient.trim().toLowerCase())
                  );
                  const unassignedIngredients = allDistinctIngredients.filter(
                    (ing) => !assignedIngredientKeys.has(ing.toLowerCase())
                  );

                  // Cost split calculation across all members in this patrol
                  const totalSpent = members.reduce((sum, m) => {
                    const sp = scoutPurchases[m.id];
                    const amt = sp?.hasPriceEntered && sp.amountSpent ? Number(sp.amountSpent) : 0;
                    return sum + (Number.isFinite(amt) ? amt : 0);
                  }, 0);
                  const perScoutShare = members.length > 0 ? totalSpent / members.length : 0;

                  const assignIngredientToScout = (ingredient: string, scoutId: string) => {
                    const nextRow: PatrolIngredientAssignment = {
                      id: `ing-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      ingredient,
                      scoutId,
                      purchased: false,
                      purchasedBy: null,
                    };
                    const filtered = ingredientAssignments.filter(
                      (ia) => ia.ingredient.trim().toLowerCase() !== ingredient.trim().toLowerCase()
                    );
                    savePatrolAssignments(p.id, {
                      ingredientAssignments: [...filtered, nextRow],
                    });
                  };

                  const assignGearToScout = (gear: PatrolGearItem, scoutId: string) => {
                    const nextRow: PatrolGearAssignment = {
                      id: `ga-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      gearItemId: gear.id,
                      gearName: gear.itemName,
                      quantity: gear.quantity,
                      scoutId,
                      packed: false,
                      packedBy: null,
                    };
                    const filtered = gearAssignments.filter((ga) => ga.gearItemId !== gear.id);
                    savePatrolAssignments(p.id, {
                      gearAssignments: [...filtered, nextRow],
                    });
                  };

                  return (
                    <div className="border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          setAssignmentsExpandedByPatrol((prev) => ({
                            ...prev,
                            [p.id]: !prev[p.id],
                          }))
                        }
                        className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-800 hover:text-emerald-800"
                      >
                        <span className="flex items-center gap-2">
                          {assignmentsExpanded ? (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          )}
                          <span>Assignments ({ingredientAssignments.length + gearAssignments.length})</span>
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          {assignmentsExpanded ? "Hide" : "Show"}
                        </span>
                      </button>

                      {assignmentsExpanded && (
                        <div className="mt-3 space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                          {/* Distinct Ingredients Pool */}
                          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">
                                Distinct Ingredients ({unassignedIngredients.length} unassigned of {allDistinctIngredients.length})
                              </span>
                              {canAssignIngredients && unassignedIngredients.length > 0 && (
                                <span className="text-[11px] text-slate-500">
                                  Drag &amp; drop an ingredient onto a Scout below
                                </span>
                              )}
                            </div>
                            {allDistinctIngredients.length === 0 ? (
                              <p className="text-[11px] italic text-slate-500">
                                Add menu items above to populate distinct ingredients.
                              </p>
                            ) : unassignedIngredients.length === 0 ? (
                              <p className="text-[11px] text-emerald-700 font-medium">
                                All ingredients have been assigned!
                              </p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {unassignedIngredients.map((ing) => (
                                  <span
                                    key={ing}
                                    draggable={canAssignIngredients}
                                    onDragStart={() => {
                                      setDragIngredient({ patrolId: p.id, ingredient: ing });
                                    }}
                                    onDragEnd={() => setDragIngredient(null)}
                                    className={`inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 ${
                                      canAssignIngredients
                                        ? "cursor-grab active:cursor-grabbing hover:border-emerald-500"
                                        : ""
                                    }`}
                                  >
                                    {canAssignIngredients && (
                                      <GripVertical className="h-3 w-3 text-amber-600" />
                                    )}
                                    {ing}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Patrol Gear Pool */}
                          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">
                                Patrol Gear ({unassignedGear.length} unassigned of {patrolGearList.length})
                              </span>
                              {canAssignIngredients && unassignedGear.length > 0 && (
                                <span className="text-[11px] text-slate-500">
                                  Drag &amp; drop gear onto a Scout below
                                </span>
                              )}
                            </div>
                            {patrolGearList.length === 0 ? (
                              <p className="text-[11px] italic text-slate-500">
                                Add gear items in the Gear section above to assign them to Scouts.
                              </p>
                            ) : unassignedGear.length === 0 ? (
                              <p className="text-[11px] text-emerald-700 font-medium">
                                All patrol gear has been assigned!
                              </p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {unassignedGear.map((gi) => (
                                  <span
                                    key={gi.id}
                                    draggable={canAssignIngredients}
                                    onDragStart={() => {
                                      setDragGear({ patrolId: p.id, gear: gi });
                                    }}
                                    onDragEnd={() => setDragGear(null)}
                                    className={`inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-900 ${
                                      canAssignIngredients
                                        ? "cursor-grab active:cursor-grabbing hover:border-emerald-500"
                                        : ""
                                    }`}
                                  >
                                    {canAssignIngredients && (
                                      <GripVertical className="h-3 w-3 text-sky-600" />
                                    )}
                                    {gi.itemName} (Qty: {gi.quantity})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Equal Cost Split Banner */}
                          {members.length > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-800">
                              <div className="flex flex-wrap items-center gap-4">
                                <span>
                                  <strong>Total Food Cost:</strong> ${totalSpent.toFixed(2)}
                                </span>
                                <span>
                                  <strong>Equal Share ({members.length} scouts):</strong> ${perScoutShare.toFixed(2)} / scout
                                </span>
                              </div>
                            </div>
                          )}

                          {/* Scout Cards (Drop Targets + Purchased Checkboxes + Price/Payment Details) */}
                          {members.length === 0 ? (
                            <p className="text-xs italic text-slate-500">
                              Assign scouts to this patrol to distribute ingredients.
                            </p>
                          ) : (
                            <div className="space-y-3">
                              {members.map((m) => {
                                const myItems = ingredientAssignments.filter(
                                  (ia) => ia.scoutId === m.id
                                );
                                const myGear = gearAssignments.filter(
                                  (ga) => ga.scoutId === m.id
                                );
                                const isMe = Boolean(
                                  currentUserEmail &&
                                    m.email &&
                                    m.email.trim().toLowerCase() === currentUserEmail
                                );
                                const canActForScout = canAssignIngredients || isMe;
                                const sp = scoutPurchases[m.id] ?? {};
                                const draftKey = `${p.id}:${m.id}`;
                                const pDraft = priceDrafts[draftKey] ?? {
                                  amount:
                                    sp.amountSpent !== null && sp.amountSpent !== undefined
                                      ? String(sp.amountSpent)
                                      : "",
                                  paymentDetails: sp.paymentDetails ?? "",
                                };

                                return (
                                  <div
                                    key={m.id}
                                    onDragOver={(e) => {
                                      if (
                                        canAssignIngredients &&
                                        (dragIngredient?.patrolId === p.id ||
                                          dragGear?.patrolId === p.id)
                                      ) {
                                        e.preventDefault();
                                      }
                                    }}
                                    onDrop={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      if (
                                        canAssignIngredients &&
                                        dragIngredient?.patrolId === p.id
                                      ) {
                                        assignIngredientToScout(dragIngredient.ingredient, m.id);
                                        setDragIngredient(null);
                                      } else if (
                                        canAssignIngredients &&
                                        dragGear?.patrolId === p.id
                                      ) {
                                        assignGearToScout(dragGear.gear, m.id);
                                        setDragGear(null);
                                      }
                                    }}
                                    className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="font-semibold text-slate-900">
                                        {m.name}
                                        {m.email && (
                                          <span className="ml-1.5 font-normal text-[11px] text-slate-500">
                                            ({m.email})
                                          </span>
                                        )}
                                      </div>
                                      {canAssignIngredients && (unassignedIngredients.length > 0 || unassignedGear.length > 0) && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {unassignedIngredients.length > 0 && (
                                            <select
                                              value=""
                                              onChange={(e) => {
                                                if (e.target.value) {
                                                  assignIngredientToScout(e.target.value, m.id);
                                                }
                                              }}
                                              className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px]"
                                            >
                                              <option value="">+ Assign ingredient...</option>
                                              {unassignedIngredients.map((ing) => (
                                                <option key={ing} value={ing}>
                                                  {ing}
                                                </option>
                                              ))}
                                            </select>
                                          )}
                                          {unassignedGear.length > 0 && (
                                            <select
                                              value=""
                                              onChange={(e) => {
                                                const picked = unassignedGear.find(
                                                  (gi) => gi.id === e.target.value
                                                );
                                                if (picked) {
                                                  assignGearToScout(picked, m.id);
                                                }
                                              }}
                                              className="rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] text-sky-900"
                                            >
                                              <option value="">+ Assign gear...</option>
                                              {unassignedGear.map((gi) => (
                                                <option key={gi.id} value={gi.id}>
                                                  {gi.itemName} (Qty: {gi.quantity})
                                                </option>
                                              ))}
                                            </select>
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {/* Assigned Ingredients with Purchased Checkbox */}
                                    {myItems.length === 0 ? (
                                      <p className="text-[11px] italic text-slate-400">
                                        {canAssignIngredients
                                          ? "Drop ingredients here..."
                                          : "No ingredients assigned."}
                                      </p>
                                    ) : (
                                      <div className="flex flex-wrap gap-2">
                                        {myItems.map((ia) => (
                                          <div
                                            key={ia.id}
                                            title={formatAuditTooltip(ia.purchasedBy)}
                                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                                              ia.purchased
                                                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                                : "border-slate-200 bg-slate-50 text-slate-800"
                                            }`}
                                          >
                                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                              <input
                                                type="checkbox"
                                                checked={Boolean(ia.purchased)}
                                                disabled={!canActForScout || savingAssignmentsPatrolId === p.id}
                                                onChange={(e) => {
                                                  const checked = e.target.checked;
                                                  const next = ingredientAssignments.map((row) =>
                                                    row.id === ia.id
                                                      ? {
                                                          ...row,
                                                          purchased: checked,
                                                          purchasedBy: checked ? makeAudit() : null,
                                                        }
                                                      : row
                                                  );
                                                  savePatrolAssignments(p.id, {
                                                    ingredientAssignments: next,
                                                  });
                                                }}
                                              />
                                              <span className={ia.purchased ? "line-through" : ""}>
                                                {ia.ingredient}
                                              </span>
                                            </label>
                                            {canAssignIngredients && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  savePatrolAssignments(p.id, {
                                                    ingredientAssignments: ingredientAssignments.filter(
                                                      (row) => row.id !== ia.id
                                                    ),
                                                  })
                                                }
                                                className="ml-1 text-slate-400 hover:text-rose-600"
                                                title="Unassign ingredient"
                                              >
                                                ×
                                              </button>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Assigned Patrol Gear with Packed Checkbox */}
                                    {myGear.length > 0 && (
                                      <div className="flex flex-wrap gap-2">
                                        {myGear.map((ga) => (
                                          <div
                                            key={ga.id}
                                            title={formatAuditTooltip(ga.packedBy)}
                                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                                              ga.packed
                                                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                                : "border-sky-200 bg-sky-50 text-sky-900"
                                            }`}
                                          >
                                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                              <input
                                                type="checkbox"
                                                checked={Boolean(ga.packed)}
                                                disabled={!canActForScout || savingAssignmentsPatrolId === p.id}
                                                onChange={(e) => {
                                                  const checked = e.target.checked;
                                                  const next = gearAssignments.map((row) =>
                                                    row.id === ga.id
                                                      ? {
                                                          ...row,
                                                          packed: checked,
                                                          packedBy: checked ? makeAudit() : null,
                                                        }
                                                      : row
                                                  );
                                                  savePatrolAssignments(p.id, {
                                                    gearAssignments: next,
                                                  });
                                                }}
                                              />
                                              <span className={ga.packed ? "line-through" : ""}>
                                                {ga.gearName} (Qty: {ga.quantity})
                                              </span>
                                            </label>
                                            {canAssignIngredients && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  savePatrolAssignments(p.id, {
                                                    gearAssignments: gearAssignments.filter(
                                                      (row) => row.id !== ga.id
                                                    ),
                                                  })
                                                }
                                                className="ml-1 text-slate-400 hover:text-rose-600"
                                                title="Unassign gear"
                                              >
                                                ×
                                              </button>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Enter Price & Payment Transfer Details */}
                                    <div className="border-t border-slate-100 pt-2 space-y-2">
                                      <label
                                        title={formatAuditTooltip(sp.updatedBy)}
                                        className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={Boolean(sp.hasPriceEntered)}
                                          disabled={!canActForScout || savingAssignmentsPatrolId === p.id}
                                          onChange={(e) => {
                                            const checked = e.target.checked;
                                            const nextPurchases: Record<string, PatrolScoutPurchaseInfo> = {
                                              ...scoutPurchases,
                                              [m.id]: {
                                                ...sp,
                                                hasPriceEntered: checked,
                                                amountSpent: checked ? (sp.amountSpent ?? 0) : null,
                                                updatedBy: makeAudit(),
                                              },
                                            };
                                            savePatrolAssignments(p.id, {
                                              scoutPurchases: nextPurchases,
                                            });
                                          }}
                                        />
                                        <span>Enter price for items purchased</span>
                                      </label>

                                      {sp.hasPriceEntered && (
                                        <div
                                          title={formatAuditTooltip(sp.updatedBy)}
                                          className="flex flex-wrap items-end gap-2"
                                        >
                                          <div className="w-28">
                                            <label className="block text-[10px] font-medium text-slate-500">
                                              Amount ($)
                                            </label>
                                            <input
                                              type="number"
                                              min={0}
                                              step="0.01"
                                              disabled={!canActForScout}
                                              value={pDraft.amount}
                                              onChange={(e) =>
                                                setPriceDrafts((prev) => ({
                                                  ...prev,
                                                  [draftKey]: {
                                                    ...pDraft,
                                                    amount: e.target.value,
                                                  },
                                                }))
                                              }
                                              className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                            />
                                          </div>
                                          <div className="flex-1 min-w-[180px]">
                                            <label className="block text-[10px] font-medium text-slate-500">
                                              Payment Transfer Details (Zelle / Venmo / etc.)
                                            </label>
                                            <input
                                              type="text"
                                              disabled={!canActForScout}
                                              placeholder="e.g. Zelle: 555-123-4567 or Venmo: @handle"
                                              value={pDraft.paymentDetails}
                                              onChange={(e) =>
                                                setPriceDrafts((prev) => ({
                                                  ...prev,
                                                  [draftKey]: {
                                                    ...pDraft,
                                                    paymentDetails: e.target.value,
                                                  },
                                                }))
                                              }
                                              className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                            />
                                          </div>
                                          {canActForScout && (
                                            <button
                                              type="button"
                                              disabled={savingAssignmentsPatrolId === p.id}
                                              onClick={() => {
                                                const amtNum = Number(pDraft.amount || 0);
                                                const nextPurchases: Record<string, PatrolScoutPurchaseInfo> = {
                                                  ...scoutPurchases,
                                                  [m.id]: {
                                                    hasPriceEntered: true,
                                                    amountSpent: Number.isFinite(amtNum) ? amtNum : 0,
                                                    paymentDetails: pDraft.paymentDetails.trim(),
                                                    updatedBy: makeAudit(),
                                                  },
                                                };
                                                const resetSettlements = paymentSettlements.filter(
                                                  (ps) => ps.payeeScoutId !== m.id
                                                );
                                                savePatrolAssignments(p.id, {
                                                  scoutPurchases: nextPurchases,
                                                  paymentSettlements: resetSettlements,
                                                });
                                              }}
                                              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                                            >
                                              Save Price
                                            </button>
                                          )}
                                        </div>
                                      )}

                                      {sp.hasPriceEntered && Number(sp.amountSpent ?? 0) > 0 && members.length > 1 && (
                                        <div className="mt-2 space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-2.5">
                                          <div className="text-[11px] font-semibold text-slate-700">
                                            Owed to {m.name} (${(Number(sp.amountSpent ?? 0) / members.length).toFixed(2)} each)
                                            {sp.paymentDetails ? ` • ${sp.paymentDetails}` : ""}
                                          </div>
                                          {members
                                            .filter((payer) => payer.id !== m.id)
                                            .map((payer) => {
                                              const share = Number(sp.amountSpent ?? 0) / members.length;
                                              const existing = paymentSettlements.find(
                                                (ps) =>
                                                  ps.payerScoutId === payer.id &&
                                                  ps.payeeScoutId === m.id
                                              );
                                              const isPayerMe = Boolean(
                                                currentUserEmail &&
                                                  payer.email &&
                                                  payer.email.trim().toLowerCase() === currentUserEmail
                                              );
                                              const canMarkPaid = canAssignIngredients || isPayerMe;
                                              const canConfirmReceived = canAssignIngredients || isMe;

                                              const upsertSettlement = (
                                                patch: Partial<PatrolPaymentSettlement>
                                              ) => {
                                                const others = paymentSettlements.filter(
                                                  (ps) =>
                                                    !(
                                                      ps.payerScoutId === payer.id &&
                                                      ps.payeeScoutId === m.id
                                                    )
                                                );
                                                const nextRow: PatrolPaymentSettlement = {
                                                  payerScoutId: payer.id,
                                                  payeeScoutId: m.id,
                                                  paid: existing?.paid ?? false,
                                                  paidBy: existing?.paidBy ?? null,
                                                  confirmed: existing?.confirmed ?? false,
                                                  confirmedBy: existing?.confirmedBy ?? null,
                                                  ...patch,
                                                };
                                                savePatrolAssignments(p.id, {
                                                  paymentSettlements: [...others, nextRow],
                                                });
                                              };

                                              return (
                                                <div
                                                  key={`${payer.id}->${m.id}`}
                                                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                                                >
                                                  <div>
                                                    <span className="font-semibold text-slate-900">
                                                      {payer.name}
                                                    </span>{" "}
                                                    owes{" "}
                                                    <span className="font-semibold text-emerald-800">
                                                      ${share.toFixed(2)}
                                                    </span>
                                                  </div>
                                                  <div className="flex flex-wrap items-center gap-3">
                                                    <label
                                                      title={formatAuditTooltip(existing?.paidBy)}
                                                      className="inline-flex items-center gap-1.5 cursor-pointer"
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        checked={Boolean(existing?.paid)}
                                                        disabled={
                                                          !canMarkPaid ||
                                                          savingAssignmentsPatrolId === p.id
                                                        }
                                                        onChange={(e) =>
                                                          upsertSettlement({
                                                            paid: e.target.checked,
                                                            paidBy: e.target.checked
                                                              ? makeAudit()
                                                              : null,
                                                          })
                                                        }
                                                      />
                                                      <span>Payment Done</span>
                                                    </label>
                                                    <label
                                                      title={formatAuditTooltip(existing?.confirmedBy)}
                                                      className="inline-flex items-center gap-1.5 cursor-pointer"
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        checked={Boolean(existing?.confirmed)}
                                                        disabled={
                                                          !canConfirmReceived ||
                                                          savingAssignmentsPatrolId === p.id
                                                        }
                                                        onChange={(e) =>
                                                          upsertSettlement({
                                                            confirmed: e.target.checked,
                                                            confirmedBy: e.target.checked
                                                              ? makeAudit()
                                                              : null,
                                                          })
                                                        }
                                                      />
                                                      <span>Payment Received</span>
                                                    </label>
                                                  </div>
                                                </div>
                                              );
                                            })}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
