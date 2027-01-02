"use client";

import React, { useEffect, useState } from "react";
import { UserPlus, Shield, Bot, ScrollText } from "lucide-react";
import { Badge, UserTag, type UserSummary } from "@/components/ui";
import { ADMIN_ROLES, ALL_ROLES, hasAnyRole } from "@/lib/rbac";
import type { RoleName } from "@/lib/types";
import GoogleDrivePage from "../google-drive/page";
import WhatsAppPage from "../whatsapp/page";
import SettingsPage from "../settings/page";
import NewHirePage from "../new-hire/page";

interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  status: "pending" | "active" | "suspended";
  admin_label?: string;
  user_roles?: Array<{ role?: { name: string; display_name: string } | null }>;
}

interface AuditLog {
  id: string;
  action: string;
  entity_type: string;
  created_at: string;
  actor?: UserSummary | null;
}

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<
    "users" | "new-hire" | "google-drive" | "whatsapp" | "settings"
  >("users");
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [isScoutmaster, setIsScoutmaster] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("parent");
  const [chatbotCfg, setChatbotCfg] = useState({
    assistant_name: "TroopHub Assistant",
    system_instructions: "",
    answer_style: "concise",
  });
  const [message, setMessage] = useState<string | null>(null);

  async function loadAdminData() {
    const [uRes, cRes, lRes] = await Promise.all([
      fetch("/api/admin/users").then((r) => r.json()),
      fetch("/api/admin/chatbot").then((r) => r.json()),
      fetch("/api/admin/audit-logs").then((r) => r.json()),
    ]);
    const loadedUsers: AdminUser[] = uRes.users ?? [];
    setUsers(loadedUsers);
    const labelMap: Record<string, string> = {};
    for (const u of loadedUsers) {
      labelMap[u.id] = u.admin_label ?? "";
    }
    setLabels(labelMap);
    setLogs(lRes.logs ?? []);
    if (cRes.config) {
      setChatbotCfg({
        assistant_name: cRes.config.assistant_name ?? "TroopHub Assistant",
        system_instructions: cRes.config.system_instructions ?? "",
        answer_style: cRes.config.answer_style ?? "concise",
      });
    }
  }

  async function load() {
    const meRes = await fetch("/api/settings").then((r) => r.json());
    const roles: RoleName[] = meRes.user?.roles ?? [];
    const adminAccess = hasAnyRole(roles, ADMIN_ROLES);
    const scoutmasterAccess = roles.includes("scoutmaster");
    setIsAdmin(adminAccess);
    setIsScoutmaster(scoutmasterAccess);
    if (adminAccess) {
      await loadAdminData();
    } else if (scoutmasterAccess) {
      setActiveTab("new-hire");
    } else {
      setActiveTab("settings");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail, role_name: inviteRole }),
    });
    if (res.ok) {
      setInviteEmail("");
      setMessage("Invitation created. User will be auto-activated on Google Sign-In.");
      load();
    }
  }

  async function updateUser(userId: string, payload: Record<string, unknown>) {
    await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, ...payload }),
    });
    load();
  }

  async function saveLabel(userId: string) {
    const nextValue = (labels[userId] ?? "").trim();
    const existingValue = (users.find((u) => u.id === userId)?.admin_label ?? "").trim();
    if (nextValue === existingValue) {
      return;
    }
    await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, admin_label: nextValue }),
    });
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, admin_label: nextValue } : u))
    );
    setLabels((prev) => ({ ...prev, [userId]: nextValue }));
    setMessage("Label saved.");
  }

  async function declineUser(userId: string, email: string) {
    if (!confirm(`Decline and remove ${email}?`)) return;
    await fetch(`/api/admin/users?user_id=${encodeURIComponent(userId)}`, {
      method: "DELETE",
    });
    setMessage(`Declined and removed ${email}.`);
    load();
  }

  async function saveChatbot(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/admin/chatbot", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(chatbotCfg),
    });
    setMessage("Chatbot settings updated.");
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setActiveTab("users")}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeTab === "users"
                  ? "bg-white text-emerald-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Users &amp; Assistant
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("new-hire")}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeTab === "new-hire"
                  ? "bg-white text-emerald-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              New Hire
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("google-drive")}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeTab === "google-drive"
                  ? "bg-white text-emerald-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Google Drive
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("whatsapp")}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeTab === "whatsapp"
                  ? "bg-white text-emerald-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              WhatsApp
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeTab === "settings"
                  ? "bg-white text-emerald-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Settings
            </button>
          </>
        )}
        {!isAdmin && isScoutmaster && (
          <button
            type="button"
            onClick={() => setActiveTab("new-hire")}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
              activeTab === "new-hire"
                ? "bg-white text-emerald-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            New Hire
          </button>
        )}
      </div>

      {isAdmin === null ? (
        <div className="text-sm text-slate-500">Loading...</div>
      ) : !isAdmin && !isScoutmaster ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-rose-600">
          Access denied. Administration is restricted to Super Admins and Troop Admins.
        </div>
      ) : activeTab === "new-hire" ? (
        <NewHirePage />
      ) : activeTab === "google-drive" ? (
        <GoogleDrivePage />
      ) : activeTab === "whatsapp" ? (
        <WhatsAppPage />
      ) : activeTab === "settings" ? (
        <SettingsPage />
      ) : (
        <>
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Administration</h2>
        <p className="text-sm text-slate-500">
          Manage troop users, roles, approvals, AI Assistant settings, and audit logs.
        </p>
      </div>

      {message && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>
      )}

      {/* Invite User */}
      <form
        onSubmit={handleInvite}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-medium text-slate-700">
            Invite Member by Google Email
          </label>
          <input
            type="email"
            required
            placeholder="parent@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700">Initial Role</label>
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value)}
            className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {ALL_ROLES.map((r) => (
              <option key={r.name} value={r.name}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
        >
          <UserPlus className="h-4 w-4" /> Send Invite
        </button>
      </form>

      {/* Users Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
          <Shield className="h-4 w-4 text-emerald-700" />
          Troop Users & Roles
        </h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Email</th>
                <th className="px-3 py-2">Label / Note</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const currentRole = u.user_roles?.[0]?.role?.name ?? "parent";
                return (
                  <tr key={u.id}>
                    <td className="px-3 py-2.5 font-medium">{u.full_name}</td>
                    <td className="px-3 py-2.5 text-slate-600">{u.email}</td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        placeholder="e.g. Parent of Alex"
                        value={labels[u.id] ?? ""}
                        onChange={(e) =>
                          setLabels((prev) => ({ ...prev, [u.id]: e.target.value }))
                        }
                        onBlur={() => saveLabel(u.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        className="w-44 rounded border border-slate-300 px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          u.status === "active"
                            ? "green"
                            : u.status === "pending"
                            ? "amber"
                            : "red"
                        }
                      >
                        {u.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={currentRole}
                        onChange={(e) => updateUser(u.id, { roles: [e.target.value] })}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r.name} value={r.name}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5 flex gap-3">
                      {u.status === "pending" && (
                        <>
                          <button
                            type="button"
                            onClick={() => updateUser(u.id, { status: "active" })}
                            className="text-xs font-medium text-emerald-700 hover:underline"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => declineUser(u.id, u.email)}
                            className="text-xs font-medium text-rose-600 hover:underline"
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {u.status === "suspended" && (
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { status: "active" })}
                          className="text-xs font-medium text-emerald-700 hover:underline"
                        >
                          Reactivate
                        </button>
                      )}
                      {u.status === "active" && (
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { status: "suspended" })}
                          className="text-xs font-medium text-rose-600 hover:underline"
                        >
                          Suspend
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Chatbot Config & Audit Logs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={saveChatbot}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
        >
          <h3 className="font-semibold text-slate-900 flex items-center gap-2">
            <Bot className="h-4 w-4 text-emerald-700" />
            TroopHub Assistant Configuration
          </h3>
          <div>
            <label className="block text-xs font-medium text-slate-700">Assistant Name</label>
            <input
              value={chatbotCfg.assistant_name}
              onChange={(e) => setChatbotCfg({ ...chatbotCfg, assistant_name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Answer Style</label>
            <select
              value={chatbotCfg.answer_style}
              onChange={(e) => setChatbotCfg({ ...chatbotCfg, answer_style: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="concise">Concise</option>
              <option value="detailed">Detailed</option>
              <option value="friendly">Friendly</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">System Instructions</label>
            <textarea
              rows={4}
              value={chatbotCfg.system_instructions}
              onChange={(e) =>
                setChatbotCfg({ ...chatbotCfg, system_instructions: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
          >
            Save Assistant Settings
          </button>
        </form>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-emerald-700" />
            Audit Logs
          </h3>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 text-xs">
            {logs.map((l) => (
              <div key={l.id} className="py-2 flex justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">{l.action}</span>
                  <span className="text-slate-500">
                    {" "}
                    by <UserTag user={l.actor} fallback="System" /> ({l.entity_type})
                  </span>
                </div>
                <span className="text-slate-400 shrink-0">
                  {new Date(l.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
        </>
      )}
    </div>
  );
}
