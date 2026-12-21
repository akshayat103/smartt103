"use client";

import React, { useEffect, useRef, useState } from "react";
import { Send, Bot, RefreshCw, ExternalLink, Plus, Trash2 } from "lucide-react";
import { ConfirmModal } from "@/components/ui";
import type { Citation } from "@/lib/types";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
}

interface ChatSession {
  id: string;
  title: string;
  updated_at: string;
}

const EXAMPLE_PROMPTS = [
  "How many tents does the troop own?",
  "Which items are overdue?",
  "What equipment do we need to purchase?",
  "What are the requirements for the next outing?",
];

export default function AssistantPage() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ChatSession | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  async function loadSession(sessionId?: string) {
    const url = sessionId
      ? `/api/assistant/chat?sessionId=${sessionId}`
      : "/api/assistant/chat";
    const res = await fetch(url);
    const data = await res.json();
    setSessions(data.sessions ?? []);
    setActiveSessionId(data.activeSessionId ?? null);
    setMessages(data.messages ?? []);
  }

  useEffect(() => {
    loadSession();
  }, []);

  async function handleSend(text?: string) {
    const msg = (text ?? input).trim();
    if (!msg || sending) return;
    setError(null);
    setSending(true);
    if (!text) setInput("");

    setMessages((prev) => [
      ...prev,
      { id: `temp-${Date.now()}`, role: "user", content: msg },
    ]);

    try {
      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: activeSessionId,
          message: msg,
        }),
      });
      const textBody = await res.text();
      let data: { error?: string; sessionId?: string } = {};
      try {
        data = textBody ? JSON.parse(textBody) : {};
      } catch {
        data = { error: textBody || `Server error (${res.status})` };
      }
      if (!res.ok) {
        setError(data.error || `Failed to get response (${res.status})`);
      } else {
        setActiveSessionId(data.sessionId ?? null);
        await loadSession(data.sessionId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setSending(false);
    }
  }

  async function handleSyncKnowledge() {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/assistant/sync", { method: "POST" });
      const textBody = await res.text();
      let data: { error?: string; indexedDocs?: number } = {};
      try {
        data = textBody ? JSON.parse(textBody) : {};
      } catch {
        data = { error: textBody || `Sync failed (${res.status})` };
      }
      if (!res.ok) {
        setError(data.error || `Knowledge sync failed (${res.status})`);
      } else {
        setNotice(
          `Troop knowledge synced (${data.indexedDocs ?? 0} document(s) updated).`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Knowledge sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function handleDeleteSession(sessionId: string) {
    const res = await fetch(`/api/assistant/chat?sessionId=${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("Failed to delete chat");
      return;
    }
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    if (activeSessionId === sessionId) {
      if (remaining[0]) {
        await loadSession(remaining[0].id);
      } else {
        setActiveSessionId(null);
        setMessages([]);
      }
    }
  }

  return (
    <div className="grid h-[calc(100vh-8rem)] grid-cols-1 gap-4 lg:grid-cols-4">
      {/* Sidebar History */}
      <aside className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900">Chat History</h3>
          <button
            type="button"
            onClick={() => {
              setActiveSessionId(null);
              setMessages([]);
            }}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs ${
                s.id === activeSessionId
                  ? "bg-emerald-50 font-semibold text-emerald-800"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <button
                type="button"
                onClick={() => loadSession(s.id)}
                className="flex-1 truncate text-left px-1 py-0.5"
              >
                {s.title}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(s)}
                className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-rose-600 transition-opacity"
                title="Delete chat"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={handleSyncKnowledge}
          disabled={syncing}
          className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Indexing..." : "Sync Troop Knowledge"}
        </button>
      </aside>

      {/* Main Chat Window */}
      <div className="lg:col-span-3 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3 flex items-center gap-2">
          <Bot className="h-5 w-5 text-emerald-700" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">TroopHub Assistant</h2>
            <p className="text-xs text-slate-500">
              Permission-aware RAG over Google Drive docs, inventory, outings & wishlist.
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="py-10 text-center space-y-4">
              <p className="text-sm text-slate-600">
                Ask a question about troop gear, campouts, handbooks, or wishlists.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {EXAMPLE_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleSend(p)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:bg-emerald-50 hover:border-emerald-300"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
                    m.role === "user"
                      ? "bg-emerald-700 text-white"
                      : "bg-slate-100 text-slate-900"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.content}</div>
                  {m.citations && m.citations.length > 0 && (
                    <div className="mt-3 border-t border-slate-200 pt-2 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-500">Sources:</p>
                      {m.citations.map((c, idx) => (
                        <div key={c.document_id} className="text-[11px] text-slate-600 flex items-center gap-1">
                          <span>[{idx + 1}] {c.title}</span>
                          {c.url && (
                            <a
                              href={c.url}
                              target={c.url.startsWith("http") ? "_blank" : undefined}
                              rel="noreferrer"
                              className="text-emerald-700 hover:underline inline-flex items-center"
                            >
                              <ExternalLink className="h-3 w-3 ml-0.5" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="text-xs text-slate-500">TroopHub Assistant is thinking...</div>
          )}
          {error && (
            <div className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{error}</div>
          )}
          {notice && (
            <div className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="border-t border-slate-200 p-3 flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask TroopHub Assistant..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Send
          </button>
        </form>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        danger
        title="Delete Chat?"
        message={`Are you sure you want to permanently delete "${deleteTarget?.title ?? "this chat"}"? All messages in this conversation will be lost and cannot be recovered.`}
        confirmLabel="Delete Chat"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            handleDeleteSession(id);
          }
        }}
      />
    </div>
  );
}
