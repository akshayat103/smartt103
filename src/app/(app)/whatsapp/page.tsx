"use client";

import React, { useEffect, useState } from "react";
import { MessageCircle, Sparkles, Info, Save, Upload, Download } from "lucide-react";
import { Badge } from "@/components/ui";

interface SummaryRow {
  id: string;
  summary_type: string;
  trigger_type: string;
  message_count: number;
  summary_text: string;
  delivery_status: string;
  created_at: string;
}

interface WaMessage {
  id: string;
  direction: string;
  sender_name: string | null;
  sender_phone: string;
  body: string | null;
  delivery_status: string;
  message_timestamp: string;
}

export default function WhatsAppPage() {
  const [summaries, setSummaries] = useState<SummaryRow[]>([]);
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [generating, setGenerating] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [exportFile, setExportFile] = useState<File | null>(null);
  const [selectedGroup, setSelectedGroup] = useState("Troop 103 - All Parents");
  const [newGroupName, setNewGroupName] = useState("");
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState({
    display_phone_number: "",
    summary_enabled: true,
    summary_frequency: "daily",
    summary_time: "19:00",
    summary_timezone: "America/Los_Angeles",
    summary_recipient: "",
    summary_format: "structured",
  });

  async function load() {
    const [sumRes, cfgRes] = await Promise.all([
      fetch("/api/whatsapp/summary").then((r) => r.json()),
      fetch("/api/whatsapp/config").then((r) => r.json()),
    ]);
    setSummaries(sumRes.summaries ?? []);
    setMessages(sumRes.messages ?? []);
    if (cfgRes.connection) {
      setConfig({
        display_phone_number: cfgRes.connection.display_phone_number ?? "",
        summary_enabled: cfgRes.connection.summary_enabled ?? true,
        summary_frequency: cfgRes.connection.summary_frequency ?? "daily",
        summary_time: cfgRes.connection.summary_time ?? "19:00",
        summary_timezone: cfgRes.connection.summary_timezone ?? "America/Los_Angeles",
        summary_recipient: cfgRes.connection.summary_recipient ?? "",
        summary_format: cfgRes.connection.summary_format ?? "structured",
      });
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function generateSummary(summaryType: "daily" | "weekly") {
    setGenerating(true);
    setError(null);
    const res = await fetch("/api/whatsapp/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        summaryType,
        format: config.summary_format,
        recipientPhone: config.summary_recipient || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Summary generation failed");
    setGenerating(false);
    load();
  }

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    await fetch("/api/whatsapp/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    setSavingConfig(false);
    load();
  }

  // Build unique group list starting with default "Troop 103 - All Parents"
  const groupOptions = Array.from(
    new Set([
      "Troop 103 - All Parents",
      ...summaries
        .map((s) => {
          const m = s.summary_text.match(/^\[([^\]]+)\]/);
          return m ? m[1].trim() : null;
        })
        .filter((x): x is string => Boolean(x)),
    ])
  );

  async function handleImportExport(e: React.FormEvent) {
    e.preventDefault();
    if (!exportFile) return;
    const chatName =
      selectedGroup === "__new__"
        ? newGroupName.trim()
        : selectedGroup.trim();
    if (!chatName) {
      setError("Please enter a new group name.");
      return;
    }

    setImporting(true);
    setError(null);
    setNotice(null);

    const fd = new FormData();
    fd.append("file", exportFile);
    fd.append("chatName", chatName);

    try {
      const res = await fetch("/api/whatsapp/import", { method: "POST", body: fd });
      const textBody = await res.text();
      let data: {
        error?: string;
        chatTitle?: string;
        lineCount?: number;
        chunkCount?: number;
      } = {};
      try {
        data = textBody ? JSON.parse(textBody) : {};
      } catch {
        data = { error: textBody || `Import failed (${res.status})` };
      }

      if (!res.ok) {
        setError(data.error || `Import failed (${res.status})`);
        return;
      }

      setExportFile(null);
      if (selectedGroup === "__new__") {
        setSelectedGroup(chatName);
        setNewGroupName("");
      }
      setNotice(
        `Imported "${data.chatTitle}" (${data.lineCount} lines, ${data.chunkCount} AI chunks indexed).`
      );
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setImporting(false);
    }
  }

  function downloadSummary(s: SummaryRow) {
    const blob = new Blob([s.summary_text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${s.summary_type.replace(/[^a-z0-9_-]+/gi, "-")}-${s.created_at.slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">WhatsApp Business & AI Summaries</h2>
          <p className="text-sm text-slate-500">
            Official Meta WhatsApp Business Cloud API webhook ingestion and AI summaries.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={generating}
            onClick={() => generateSummary("daily")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            Daily Summary
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => generateSummary("weekly")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Weekly Summary
          </button>
        </div>
      </div>

      {/* Official API Limitation Disclosure */}
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-900 flex gap-3">
        <Info className="h-5 w-5 shrink-0 text-sky-700" />
        <div>
          <strong>WhatsApp Business Cloud API Scope & Limitations:</strong> Per Meta&apos;s official
          Cloud API, TroopHub can only ingest messages sent directly to your registered WhatsApp
          Business phone number (or officially supported WABA channels). Meta does not allow
          reading arbitrary personal WhatsApp groups. Webhook endpoint:{" "}
          <code>/api/whatsapp/webhook</code>.
        </div>
      </div>

      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {/* One-Click WhatsApp Export (.zip / .txt) Upload */}
      <form
        onSubmit={handleImportExport}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
      >
        <h3 className="font-semibold text-slate-900 flex items-center gap-2">
          <Upload className="h-4 w-4 text-emerald-700" />
          One-Click Upload WhatsApp Group Export (.zip or .txt)
        </h3>
        <p className="text-xs text-slate-500">
          In WhatsApp: open your group &rarr; <strong>Group Info &rarr; Export Chat &rarr; Without Media</strong>, then upload the <code>.zip</code> or <code>_chat.txt</code> file here to summarize and index it for TroopHub Assistant.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".zip,.txt,application/zip,text/plain"
            required
            onChange={(e) => setExportFile(e.target.files?.[0] ?? null)}
            className="text-xs text-slate-700"
          />
          <select
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="min-w-[210px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {groupOptions.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
            <option value="__new__">+ Create New Group...</option>
          </select>
          {selectedGroup === "__new__" && (
            <input
              type="text"
              required
              placeholder="Enter new group name"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          )}
          <button
            type="submit"
            disabled={importing || !exportFile}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            {importing ? "Importing & Indexing..." : "Upload & Summarize"}
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Schedule Config */}
        <form
          onSubmit={saveConfig}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
        >
          <h3 className="font-semibold text-slate-900">Scheduled Summary Settings</h3>
          <div>
            <label className="block text-xs font-medium text-slate-700">Frequency</label>
            <select
              value={config.summary_frequency}
              onChange={(e) => setConfig({ ...config, summary_frequency: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Delivery Time</label>
              <input
                type="time"
                value={config.summary_time}
                onChange={(e) => setConfig({ ...config, summary_time: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Format</label>
              <select
                value={config.summary_format}
                onChange={(e) => setConfig({ ...config, summary_format: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="concise">Concise</option>
                <option value="structured">Structured</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Time Zone</label>
            <input
              value={config.summary_timezone}
              onChange={(e) => setConfig({ ...config, summary_timezone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Recipient WhatsApp Phone (E.164, optional)
            </label>
            <input
              placeholder="+14085551234"
              value={config.summary_recipient}
              onChange={(e) => setConfig({ ...config, summary_recipient: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={savingConfig}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            <Save className="h-4 w-4" />
            {savingConfig ? "Saving..." : "Save Configuration"}
          </button>
        </form>

        {/* AI Summaries */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="font-semibold text-slate-900">Generated AI Summaries</h3>
          {summaries.length === 0 ? (
            <p className="text-sm text-slate-500">No summaries generated yet.</p>
          ) : (
            summaries.map((s) => (
              <div key={s.id} className="rounded-lg border border-slate-100 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge variant="blue">{s.summary_type}</Badge>
                    <Badge variant="slate">{s.trigger_type}</Badge>
                    <span className="text-xs text-slate-500">
                      {s.message_count} messages • {new Date(s.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadSummary(s)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      title="Download summary"
                    >
                      <Download className="h-3 w-3" /> Download
                    </button>
                    <Badge variant={s.delivery_status === "failed" ? "red" : "green"}>
                      {s.delivery_status}
                    </Badge>
                  </div>
                </div>
                <p className="text-sm text-slate-800 whitespace-pre-wrap">{s.summary_text}</p>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Recent Messages */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-emerald-700" />
          Recent Ingested Messages
        </h3>
        {messages.length === 0 ? (
          <p className="text-sm text-slate-500">No WhatsApp messages ingested yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-sm">
            {messages.map((m) => (
              <div key={m.id} className="py-2.5 flex items-start justify-between gap-4">
                <div>
                  <span className="font-medium text-slate-900">
                    {m.sender_name || m.sender_phone}
                  </span>
                  <p className="text-slate-600">{m.body}</p>
                </div>
                <span className="text-xs text-slate-400 shrink-0">
                  {new Date(m.message_timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
