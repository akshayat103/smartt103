"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  KeyRound,
  UserPlus,
  Eye,
  RefreshCw,
  Trash2,
  LogIn,
  LogOut,
  HandHelping,
  CheckCircle2,
} from "lucide-react";
import { Badge } from "@/components/ui";
import type { InventoryItem } from "@/lib/types";

interface EventLeaderRow {
  id: string;
  name: string;
  roleLabel: string;
  createdAt: string;
}

export function OutingEventLeadersPanel({
  outingId,
  outingName,
  canRequestDirectly,
}: {
  outingId: string;
  outingName: string;
  canRequestDirectly: boolean;
}) {
  const [loading, setLoading] = useState(true);
  const [leaders, setLeaders] = useState<EventLeaderRow[]>([]);
  const [canManageLeaders, setCanManageLeaders] = useState(false);
  const [hasVaultPassword, setHasVaultPassword] = useState(false);
  const [activeLeaderSession, setActiveLeaderSession] = useState<{
    leaderId: string;
    leaderName: string;
  } | null>(null);

  // Quartermaster add leader
  const [newName, setNewName] = useState("");
  const [newRoleLabel, setNewRoleLabel] = useState("Senior Patrol Leader");
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [qmPassword, setQmPassword] = useState("");

  // Scout event leader login
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Gear request once logged in (or for allowed roles)
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [reqForm, setReqForm] = useState({
    item_id: "",
    quantity: 1,
    checkout_date: new Date().toISOString().slice(0, 10),
    expected_return_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    purpose: `Outing: ${outingName}`,
  });

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [res, invRes] = await Promise.all([
      fetch(`/api/outings/${outingId}/leaders`).then((r) => r.json()),
      fetch("/api/inventory").then((r) => r.json()),
    ]);
    setLeaders(res.leaders ?? []);
    setCanManageLeaders(Boolean(res.canManageLeaders));
    setHasVaultPassword(Boolean(res.hasVaultPassword));
    setActiveLeaderSession(res.activeLeaderSession ?? null);
    setInventory((invRes.items ?? []).filter((i: InventoryItem) => i.available_quantity > 0));
    setLoading(false);
  }, [outingId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAddLeader(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/leaders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add",
        name: newName,
        roleLabel: newRoleLabel,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add event leader");
      return;
    }
    setNewName("");
    if (data.leader && data.generatedPassword) {
      setRevealedPasswords((prev) => ({
        ...prev,
        [data.leader.id]: data.generatedPassword,
      }));
      setNotice(
        `Added ${data.leader.name} with auto-generated password: ${data.generatedPassword}`
      );
    }
    load();
  }

  async function handleRevealPasswords(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/leaders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reveal", qmPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not verify password");
      return;
    }
    setRevealedPasswords(data.passwords ?? {});
    setQmPassword("");
    setNotice("Leader passwords unlocked.");
  }

  async function handleRegenerate(leaderId: string, name: string) {
    setError(null);
    const res = await fetch(`/api/outings/${outingId}/leaders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "regenerate", leaderId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to regenerate password");
      return;
    }
    setRevealedPasswords((prev) => ({
      ...prev,
      [leaderId]: data.generatedPassword,
    }));
    setNotice(`New password for ${name}: ${data.generatedPassword}`);
  }

  async function handleRemove(leaderId: string) {
    setError(null);
    await fetch(`/api/outings/${outingId}/leaders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove", leaderId }),
    });
    load();
  }

  async function handleLeaderLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/outings/${outingId}/leaders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "login",
        leaderName: loginName,
        password: loginPassword,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Invalid event leader credentials");
      return;
    }
    setLoginPassword("");
    setNotice(`Logged in as Event Leader: ${data.leaderName}. You can now request gear.`);
    load();
  }

  async function handleLeaderLogout() {
    await fetch(`/api/outings/${outingId}/leaders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setActiveLeaderSession(null);
    setNotice("Logged out of Event Leader session.");
  }

  async function handleRequestGear(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/borrowing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...reqForm,
        quantity: Number(reqForm.quantity),
        direction: "troop_to_user",
        purpose: activeLeaderSession
          ? `[${activeLeaderSession.leaderName}] ${reqForm.purpose}`
          : reqForm.purpose,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Gear request failed");
      return;
    }
    setReqForm((prev) => ({ ...prev, item_id: "", quantity: 1 }));
    setNotice("Gear request submitted to the Quartermaster!");
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Loading event leader access...</div>;
  }

  const canSubmitGearRequest = canRequestDirectly || Boolean(activeLeaderSession);

  return (
    <div className="space-y-6">
      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Quartermaster / Leadership Section */}
      {canManageLeaders && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
          <div>
            <h3 className="font-semibold text-slate-900 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-emerald-700" />
              Quartermaster: Event Leaders &amp; Auto-Generated Passwords
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Add leaders chosen for this camping event. The system auto-generates a 6–10 character password ending with 2 digits.
            </p>
          </div>

          <form onSubmit={handleAddLeader} className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-slate-700">Leader Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Alex Smith"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Role</label>
              <select
                value={newRoleLabel}
                onChange={(e) => setNewRoleLabel(e.target.value)}
                className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="Senior Patrol Leader">Senior Patrol Leader</option>
                <option value="Assistant SPL">Assistant SPL</option>
                <option value="Patrol Leader">Patrol Leader</option>
                <option value="Event Leader">Event Leader</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              <UserPlus className="h-4 w-4" /> Add to Event
            </button>
          </form>

          {/* Quartermaster Password Unlock */}
          {leaders.length > 0 && (
            <form
              onSubmit={handleRevealPasswords}
              className="flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3"
            >
              <div className="flex-1 min-w-[220px]">
                <label className="block text-xs font-medium text-slate-700">
                  {hasVaultPassword
                    ? "Enter your Quartermaster password to view event leader passwords"
                    : "Create your Quartermaster password to lock/view event leader passwords"}
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  placeholder="Enter your password..."
                  value={qmPassword}
                  onChange={(e) => setQmPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Eye className="h-3.5 w-3.5" /> View Passwords
              </button>
            </form>
          )}

          {/* Leaders List */}
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
            {leaders.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">No event leaders added yet.</p>
            ) : (
              leaders.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{l.name}</span>
                    <span className="ml-2">
                      <Badge variant="blue">{l.roleLabel}</Badge>
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {revealedPasswords[l.id] ? (
                      <code className="rounded bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
                        {revealedPasswords[l.id]}
                      </code>
                    ) : (
                      <span className="text-xs text-slate-400">••••••••</span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRegenerate(l.id, l.name)}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-emerald-700"
                      title="Regenerate password"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(l.id)}
                      className="text-slate-400 hover:text-rose-600"
                      title="Remove leader"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Scout Event Leader Login (required for Scouts to request gear) */}
      {!canRequestDirectly && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          {activeLeaderSession ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">
                  Logged in as Event Leader: {activeLeaderSession.leaderName}
                </h3>
                <p className="text-xs text-slate-500">
                  You are authorized to submit gear requests for {outingName}.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLeaderLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" /> Log Out of Leader Account
              </button>
            </div>
          ) : (
            <form onSubmit={handleLeaderLogin} className="space-y-3">
              <div>
                <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                  <LogIn className="h-4 w-4 text-emerald-700" />
                  Event Leader Login to Request Gear
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Scouts must log into an Event Leader account created by the Quartermaster before requesting gear for this event.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  placeholder="Leader Name"
                  value={loginName}
                  onChange={(e) => setLoginName(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  placeholder="Event Password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
                >
                  <LogIn className="h-4 w-4" /> Log In to Request Gear
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Gear Request Form (available once logged in or for non-Scout roles) */}
      {canSubmitGearRequest && !canManageLeaders && (
        <form
          onSubmit={handleRequestGear}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
        >
          <h3 className="font-semibold text-slate-900 flex items-center gap-2">
            <HandHelping className="h-4 w-4 text-emerald-700" />
            Request Gear for {outingName}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Equipment *</label>
              <select
                required
                value={reqForm.item_id}
                onChange={(e) => setReqForm({ ...reqForm, item_id: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select available item...</option>
                {inventory.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} ({it.available_quantity} available)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Quantity</label>
              <input
                type="number"
                min={1}
                required
                value={reqForm.quantity}
                onChange={(e) => setReqForm({ ...reqForm, quantity: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Purpose / Notes</label>
              <input
                type="text"
                value={reqForm.purpose}
                onChange={(e) => setReqForm({ ...reqForm, purpose: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Checkout Date</label>
              <input
                type="date"
                required
                value={reqForm.checkout_date}
                onChange={(e) => setReqForm({ ...reqForm, checkout_date: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Expected Return</label>
              <input
                type="date"
                required
                value={reqForm.expected_return_date}
                onChange={(e) =>
                  setReqForm({ ...reqForm, expected_return_date: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            Submit Gear Request
          </button>
        </form>
      )}
    </div>
  );
}
