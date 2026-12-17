"use client";

import React, { useEffect, useState } from "react";
import { HardDrive, RefreshCw, Folder, FileText, Trash2, Plus, Upload } from "lucide-react";
import { Badge } from "@/components/ui";

interface DriveConnection {
  id: string;
  google_email: string;
  status: string;
  last_sync_at: string | null;
  last_error: string | null;
}

interface DriveSource {
  id: string;
  connection_id: string;
  drive_file_id: string;
  name: string;
  source_type: string;
  sync_status: string;
  last_synced_at: string | null;
  last_error: string | null;
}

interface DriveJob {
  id: string;
  trigger_type: string;
  status: string;
  files_scanned: number;
  files_updated: number;
  files_deleted: number;
  error_message: string | null;
  started_at: string;
}

interface DriveBrowserItem {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string | null;
  sourceType: "folder" | "document" | "spreadsheet" | "file";
}

export default function GoogleDrivePage() {
  const [connections, setConnections] = useState<DriveConnection[]>([]);
  const [sources, setSources] = useState<DriveSource[]>([]);
  const [jobs, setJobs] = useState<DriveJob[]>([]);
  const [browserFiles, setBrowserFiles] = useState<DriveBrowserItem[]>([]);
  const [activeConnId, setActiveConnId] = useState<string>("");
  const [syncing, setSyncing] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docTitle, setDocTitle] = useState("");
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [manualDocs, setManualDocs] = useState<
    Array<{ id: string; title: string; last_indexed_at: string }>
  >([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [res, docsRes] = await Promise.all([
      fetch("/api/google-drive/sources"),
      fetch("/api/assistant/upload"),
    ]);
    const data = await res.json();
    const docsData = await docsRes.json();
    setConnections(data.connections ?? []);
    setSources(data.sources ?? []);
    setJobs(data.jobs ?? []);
    setManualDocs(docsData.documents ?? []);
    if (data.connections?.[0]?.id && !activeConnId) {
      setActiveConnId(data.connections[0].id);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConnect() {
    const res = await fetch("/api/google-drive/auth");
    const data = await res.json();
    if (data.url) {
      window.location.href = data.url;
    } else {
      setError(data.error || "Failed to initiate Google Drive OAuth");
    }
  }

  async function browseFolder(folderId = "root") {
    if (!activeConnId) return;
    setError(null);
    const res = await fetch(
      `/api/google-drive/files?connectionId=${activeConnId}&folderId=${folderId}`
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to list Drive files");
      return;
    }
    setBrowserFiles(data.files ?? []);
  }

  async function addSource(file: DriveBrowserItem) {
    const connId = activeConnId || connections[0]?.id;
    if (!connId) {
      setError("No connected Google Drive account selected.");
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch("/api/google-drive/sources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        connection_id: connId,
        drive_file_id: file.id,
        name: file.name,
        mime_type: file.mimeType,
        source_type: file.sourceType,
        web_view_link: file.webViewLink,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to authorize source");
      return;
    }
    setNotice(`Authorized "${file.name}" for sync. Scroll to Authorized Sync Sources or click Sync Now.`);
    load();
  }

  function parseGoogleUrl(rawUrl: string): {
    fileId: string;
    sourceType: "folder" | "document" | "spreadsheet" | "file";
    mimeType: string;
  } | null {
    const trimmed = rawUrl.trim();
    const docMatch = trimmed.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
    if (docMatch) {
      return {
        fileId: docMatch[1],
        sourceType: "document",
        mimeType: "application/vnd.google-apps.document",
      };
    }
    const sheetMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetMatch) {
      return {
        fileId: sheetMatch[1],
        sourceType: "spreadsheet",
        mimeType: "application/vnd.google-apps.spreadsheet",
      };
    }
    const folderMatch = trimmed.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/);
    if (folderMatch) {
      return {
        fileId: folderMatch[1],
        sourceType: "folder",
        mimeType: "application/vnd.google-apps.folder",
      };
    }
    const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch) {
      return {
        fileId: fileMatch[1],
        sourceType: "file",
        mimeType: "text/plain",
      };
    }
    return null;
  }

  async function handleAddByUrl(e: React.FormEvent) {
    e.preventDefault();
    const connId = activeConnId || connections[0]?.id;
    if (!connId) {
      setError("Connect a Google account first so TroopHub can sync sources.");
      return;
    }
    const parsed = parseGoogleUrl(urlInput);
    if (!parsed) {
      setError(
        "Please paste a valid Google Docs, Google Sheets, or Google Drive folder URL."
      );
      return;
    }
    setError(null);
    setNotice(null);
    const name =
      urlTitle.trim() ||
      `Google ${parsed.sourceType.charAt(0).toUpperCase() + parsed.sourceType.slice(1)} (${parsed.fileId.slice(0, 8)})`;

    const res = await fetch("/api/google-drive/sources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        connection_id: connId,
        drive_file_id: parsed.fileId,
        name,
        mime_type: parsed.mimeType,
        source_type: parsed.sourceType,
        web_view_link: urlInput.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add URL source");
      return;
    }
    setUrlInput("");
    setUrlTitle("");
    setNotice(`Added "${name}". Click Sync Now to index it.`);
    load();
  }

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docFile) return;
    setUploadingDoc(true);
    setError(null);
    setNotice(null);

    const fd = new FormData();
    fd.append("file", docFile);
    if (docTitle.trim()) fd.append("title", docTitle.trim());

    try {
      const res = await fetch("/api/assistant/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Document upload failed");
        return;
      }
      setDocFile(null);
      setDocTitle("");
      setNotice(`Uploaded & indexed "${data.title}" (${data.chunkCount} AI chunks).`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingDoc(false);
    }
  }

  async function removeManualDoc(id: string) {
    await fetch(`/api/assistant/upload?id=${id}`, { method: "DELETE" });
    load();
  }

  async function removeSource(id: string) {
    await fetch(`/api/google-drive/sources?id=${id}`, { method: "DELETE" });
    load();
  }

  async function handleSync() {
    if (!activeConnId) return;
    setSyncing(true);
    setError(null);
    const res = await fetch("/api/google-drive/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connectionId: activeConnId }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Sync failed");
    setSyncing(false);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Google Drive Integration</h2>
          <p className="text-sm text-slate-500">
            Selectively authorize folders, Google Docs, and Google Sheets using read-only OAuth 2.0 scope.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleConnect}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <HardDrive className="h-4 w-4" />
            Connect Google Drive
          </button>
          {activeConnId && (
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync Now"}
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {/* Connected Accounts */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-semibold text-slate-900 mb-3">Connected Accounts</h3>
        {connections.length === 0 ? (
          <p className="text-sm text-slate-500">No Google Drive account connected yet.</p>
        ) : (
          <div className="space-y-2">
            {connections.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{c.google_email}</p>
                  <p className="text-xs text-slate-500">
                    Last sync: {c.last_sync_at ? new Date(c.last_sync_at).toLocaleString() : "Never"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={c.status === "connected" ? "green" : "red"}>{c.status}</Badge>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConnId(c.id);
                      browseFolder("root");
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                  >
                    Browse My Drive
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConnId(c.id);
                      browseFolder("shared");
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                  >
                    Shared with Me
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Drive Browser */}
      {browserFiles.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-semibold text-slate-900 mb-3">Browse & Select Files / Folders</h3>
          <div className="divide-y divide-slate-100">
            {browserFiles.map((f) => (
              <div key={f.id} className="flex items-center justify-between py-2 text-sm">
                <div className="flex items-center gap-2">
                  {f.sourceType === "folder" ? (
                    <Folder className="h-4 w-4 text-amber-500" />
                  ) : (
                    <FileText className="h-4 w-4 text-sky-600" />
                  )}
                  <button
                    type="button"
                    onClick={() => f.sourceType === "folder" && browseFolder(f.id)}
                    className={f.sourceType === "folder" ? "font-medium hover:underline" : ""}
                  >
                    {f.name}
                  </button>
                  <Badge variant="slate">{f.sourceType}</Badge>
                </div>
                {sources.some((s) => s.drive_file_id === f.id) ? (
                  <Badge variant="green">Authorized</Badge>
                ) : (
                  <button
                    type="button"
                    onClick={() => addSource(f)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" /> Authorize for Sync
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add by Public Google Docs / Sheets / Folder URL */}
      {connections.length > 0 && (
        <form
          onSubmit={handleAddByUrl}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
        >
          <h3 className="font-semibold text-slate-900">
            Add by Google Docs / Sheets / Folder URL
          </h3>
          <p className="text-xs text-slate-500">
            Paste any public (&ldquo;Anyone with the link&rdquo;) or shared Google Doc, Google Sheet, or Drive Folder link.
          </p>
          <div className="flex flex-wrap gap-3">
            <input
              type="url"
              required
              placeholder="https://docs.google.com/document/d/... or /spreadsheets/d/..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="flex-1 min-w-[260px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Title (optional, e.g. Packing List)"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              className="w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" /> Add URL
            </button>
          </div>
        </form>
      )}

      {/* Upload Word / Text Document (.docx, .txt, .md, .csv) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <form onSubmit={handleUploadDoc} className="space-y-3">
          <h3 className="font-semibold text-slate-900 flex items-center gap-2">
            <Upload className="h-4 w-4 text-emerald-700" />
            Upload Word / Text Document (.docx, .txt, .md, .csv)
          </h3>
          <p className="text-xs text-slate-500">
            Upload troop handbooks, packing lists, or campout guides directly so TroopHub Assistant can answer questions from them.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept=".docx,.txt,.md,.csv"
              required
              onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              className="text-xs text-slate-700"
            />
            <input
              type="text"
              placeholder="Document Title (optional)"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={uploadingDoc || !docFile}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              {uploadingDoc ? "Uploading & Indexing..." : "Upload & Index"}
            </button>
          </div>
        </form>

        {manualDocs.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">
              Uploaded Documents ({manualDocs.length})
            </h4>
            <div className="divide-y divide-slate-100 text-sm">
              {manualDocs.map((d) => (
                <div key={d.id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="font-medium text-slate-900">{d.title}</p>
                    <p className="text-xs text-slate-500">
                      Indexed {new Date(d.last_indexed_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeManualDoc(d.id)}
                    className="text-slate-400 hover:text-rose-600"
                    title="Delete document"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Configured Sources & Sync History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-semibold text-slate-900 mb-3">Authorized Sync Sources</h3>
          <div className="divide-y divide-slate-100 text-sm">
            {sources.length === 0 ? (
              <p className="text-slate-500">No folders or files selected yet.</p>
            ) : (
              sources.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium text-slate-900">{s.name}</p>
                    <p className="text-xs text-slate-500">
                      {s.source_type} • {s.sync_status}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSource(s.id)}
                    className="text-rose-600 hover:text-rose-700"
                    title="Remove source"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-semibold text-slate-900 mb-3">Synchronization History</h3>
          <div className="divide-y divide-slate-100 text-xs">
            {jobs.length === 0 ? (
              <p className="text-sm text-slate-500">No sync jobs run yet.</p>
            ) : (
              jobs.map((j) => (
                <div key={j.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-slate-900">
                      {j.trigger_type} sync • {new Date(j.started_at).toLocaleString()}
                    </p>
                    <p className="text-slate-500">
                      Scanned {j.files_scanned}, Updated {j.files_updated}, Deleted {j.files_deleted}
                    </p>
                    {j.error_message && (
                      <p className="text-rose-600 mt-0.5">{j.error_message}</p>
                    )}
                  </div>
                  <Badge
                    variant={
                      j.status === "completed"
                        ? "green"
                        : j.status === "failed"
                        ? "red"
                        : "amber"
                    }
                  >
                    {j.status}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
