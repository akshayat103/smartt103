"use client";

import React, { useEffect, useState } from "react";
import { Save } from "lucide-react";

export default function SettingsPage() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [prefs, setPrefs] = useState({ in_app: true, email: true, whatsapp: false });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setFullName(d.user.full_name ?? "");
          setPhone(d.user.phone ?? "");
          if (d.user.notification_preferences) {
            setPrefs(d.user.notification_preferences);
          }
        }
      });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: fullName,
        phone,
        notification_preferences: prefs,
      }),
    });
    if (res.ok) setSaved(true);
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Settings</h2>
        <p className="text-sm text-slate-500">
          Update your profile and notification preferences.
        </p>
      </div>

      {saved && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          Settings saved successfully.
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700">Full Name</label>
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700">
            Phone Number (for WhatsApp notifications)
          </label>
          <input
            placeholder="+14085551234"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="space-y-2 pt-2">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Notification Channels
          </p>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={prefs.in_app}
              onChange={(e) => setPrefs({ ...prefs, in_app: e.target.checked })}
            />
            In-app notifications
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={prefs.email}
              onChange={(e) => setPrefs({ ...prefs, email: e.target.checked })}
            />
            Email reminders
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={prefs.whatsapp}
              onChange={(e) => setPrefs({ ...prefs, whatsapp: e.target.checked })}
            />
            WhatsApp reminders
          </label>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
        >
          <Save className="h-4 w-4" /> Save Settings
        </button>
      </form>
    </div>
  );
}
