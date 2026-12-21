"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Users, GripVertical, Shield, Save, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui";
import type { PatrolGroup } from "@/lib/outing-rsvp";

interface ScoutOption {
  id: string;
  name: string;
  email: string;
  patrol_name: string | null;
  leadership_interest: string;
  scout_rank?: string;
}

export function OutingPatrolsPanel({ outingId }: { outingId: string }) {
  const [loading, setLoading] = useState(true);
  const [scouts, setScouts] = useState<ScoutOption[]>([]);
  const [patrols, setPatrols] = useState<PatrolGroup[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [rsvpEnabled, setRsvpEnabled] = useState(false);
  const [patrolCountInput, setPatrolCountInput] = useState(2);
  const [dragScoutId, setDragScoutId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/outings/${outingId}/patrols`);
    const data = await res.json();
    if (res.ok) {
      setScouts(data.scouts ?? []);
      const loadedPatrols: PatrolGroup[] = data.patrols ?? [];
      setPatrols(loadedPatrols);
      if (loadedPatrols.length > 0) {
        setPatrolCountInput(loadedPatrols.length);
      }
      setCanEdit(Boolean(data.canEditPatrols));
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
      if (target === prev.length) return prev;
      if (target > prev.length) {
        const added: PatrolGroup[] = [];
        for (let i = prev.length; i < target; i++) {
          added.push({
            id: `patrol_${Date.now()}_${i}`,
            name: `Patrol ${i + 1}`,
            patrolLeaderId: null,
            assistantPatrolLeaderId: null,
            memberIds: [],
          });
        }
        return [...prev, ...added];
      }
      return prev.slice(0, target);
    });
  }

  function assignScoutToPatrol(scoutId: string, targetPatrolId: string | null) {
    setPatrols((prev) =>
      prev.map((p) => {
        const withoutScout = p.memberIds.filter((id) => id !== scoutId);
        const isTarget = p.id === targetPatrolId;
        const nextMembers = isTarget ? [...withoutScout, scoutId] : withoutScout;
        return {
          ...p,
          memberIds: nextMembers,
          patrolLeaderId:
            p.patrolLeaderId && nextMembers.includes(p.patrolLeaderId)
              ? p.patrolLeaderId
              : null,
          assistantPatrolLeaderId:
            p.assistantPatrolLeaderId && nextMembers.includes(p.assistantPatrolLeaderId)
              ? p.assistantPatrolLeaderId
              : null,
        };
      })
    );
  }

  function updatePatrol(patrolId: string, patch: Partial<PatrolGroup>) {
    setPatrols((prev) =>
      prev.map((p) => (p.id === patrolId ? { ...p, ...patch } : p))
    );
  }

  function handleRandomizePatrols() {
    if (scouts.length === 0) return;
    let basePatrols = patrols;
    if (basePatrols.length === 0) {
      const count = Math.max(1, Math.min(10, patrolCountInput || 2));
      basePatrols = Array.from({ length: count }, (_, idx) => ({
        id: `patrol-${Date.now()}-${idx + 1}`,
        name: `Patrol ${idx + 1}`,
        memberIds: [],
        patrolLeaderId: null,
        assistantPatrolLeaderId: null,
      }));
    } else {
      basePatrols = basePatrols.map((p) => ({
        ...p,
        memberIds: [],
        patrolLeaderId: null,
        assistantPatrolLeaderId: null,
      }));
    }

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
    const others = shuffleList(
      scouts.filter((s) => s.leadership_interest.trim().toLowerCase() !== "patrol leader")
    );

    // Place Patrol Leader candidates in separate patrols first
    plCandidates.forEach((s, idx) => {
      const target = basePatrols[idx % basePatrols.length];
      target.memberIds.push(s.id);
    });

    // Distribute remaining scouts to the patrol with fewest members
    others.forEach((s) => {
      let smallest = basePatrols[0];
      for (const p of basePatrols) {
        if (p.memberIds.length < smallest.memberIds.length) {
          smallest = p;
        }
      }
      smallest.memberIds.push(s.id);
    });

    setPatrols(basePatrols);
    setNotice("Scouts randomly distributed into patrols. Click Save Patrol Assignments to publish.");
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/patrols`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patrols }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Failed to save patrol assignments");
      return;
    }
    setNotice("Patrol assignments saved!");
    load();
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Loading patrol assignments...</div>;
  }

  const assignedIds = new Set(patrols.flatMap((p) => p.memberIds));
  const unassignedScouts = scouts.filter((s) => !assignedIds.has(s.id));
  const scoutMap = new Map(scouts.map((s) => [s.id, s]));

  return (
    <div className="space-y-6">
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
        <section className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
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
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Patrol Assignments"}
          </button>
        </section>
      )}

      {/* Unassigned Scouts Pool */}
      <section
        onDragOver={(e) => canEdit && e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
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
              Drag &amp; drop Scouts into Patrol blocks below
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
                  {s.email && (
                    <span className="ml-1.5 text-[11px] text-slate-500">({s.email})</span>
                  )}
                </div>
                {s.leadership_interest &&
                  s.leadership_interest !== "No" &&
                  s.leadership_interest !== "None at all" && (
                    <Badge variant="purple">
                      {s.leadership_interest}
                      {s.scout_rank ? ` (${s.scout_rank})` : ""}
                    </Badge>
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
                    {patrols.map((p) => (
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
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {patrols.map((p) => {
            const members = p.memberIds
              .map((id) => scoutMap.get(id))
              .filter((s): s is ScoutOption => Boolean(s));
            const plName = p.patrolLeaderId ? scoutMap.get(p.patrolLeaderId)?.name : null;
            const aplName = p.assistantPatrolLeaderId
              ? scoutMap.get(p.assistantPatrolLeaderId)?.name
              : null;

            return (
              <div
                key={p.id}
                onDragOver={(e) => canEdit && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (canEdit && dragScoutId) {
                    assignScoutToPatrol(dragScoutId, p.id);
                    setDragScoutId(null);
                  }
                }}
                className="rounded-xl border-2 border-slate-200 bg-white p-5 shadow-xs space-y-4 transition hover:border-emerald-300"
              >
                <div className="flex items-center justify-between gap-2">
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
                  <Badge variant="slate">{members.length} Scouts</Badge>
                </div>

                {/* PL & APL Selection / Display */}
                <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2">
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
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="mt-0.5 font-medium text-slate-900">
                        {plName || "TBD"}
                      </p>
                    )}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600">
                      Asst. Patrol Leader (APL)
                    </span>
                    {canEdit ? (
                      <select
                        value={p.assistantPatrolLeaderId ?? ""}
                        onChange={(e) =>
                          updatePatrol(p.id, {
                            assistantPatrolLeaderId: e.target.value || null,
                          })
                        }
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="">Optional APL...</option>
                        {members
                          .filter((m) => m.id !== p.patrolLeaderId)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <p className="mt-0.5 font-medium text-slate-900">
                        {aplName || "None"}
                      </p>
                    )}
                  </div>
                </div>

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
                        draggable={canEdit}
                        onDragStart={() => setDragScoutId(m.id)}
                        onDragEnd={() => setDragScoutId(null)}
                        className={`flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-1.5 text-xs ${
                          canEdit ? "cursor-grab active:cursor-grabbing" : ""
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {canEdit && <GripVertical className="h-3.5 w-3.5 text-slate-400" />}
                          <div>
                            <span className="font-medium text-slate-900">{m.name}</span>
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
                        {canEdit && (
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
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
