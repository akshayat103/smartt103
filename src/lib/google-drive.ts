import { google, type drive_v3 } from "googleapis";
import { createAdminClient } from "./supabase/admin";
import { decryptSecret, encryptSecret } from "./crypto";
import { indexKnowledgeDocument } from "./rag";
import type { RoleName } from "./types";

const DRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
];

export function createGoogleOAuthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_DRIVE_REDIRECT_URI ||
    `${process.env.NEXT_PUBLIC_APP_URL}/api/google-drive/callback`;

  if (!clientId || !clientSecret) {
    throw new Error("Google Drive OAuth credentials are not configured");
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function getGoogleDriveAuthUrl(state: string): string {
  const oauth2Client = createGoogleOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: DRIVE_SCOPES,
    state,
  });
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

export async function getDriveClientForConnection(connectionId: string): Promise<{
  drive: drive_v3.Drive;
  connection: { id: string; google_email: string; user_id: string };
}> {
  const admin = createAdminClient();
  const { data: conn, error } = await admin
    .from("google_drive_connections")
    .select("*")
    .eq("id", connectionId)
    .single();

  if (error || !conn) {
    throw new Error("Google Drive connection not found");
  }

  const refreshToken = decryptSecret(conn.encrypted_refresh_token);
  const oauth2Client = createGoogleOAuthClient();
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const drive = google.drive({ version: "v3", auth: oauth2Client });
  return {
    drive,
    connection: {
      id: conn.id,
      google_email: conn.google_email,
      user_id: conn.user_id,
    },
  };
}

export async function listDriveItems(
  connectionId: string,
  parentFolderId = "root"
): Promise<
  Array<{
    id: string;
    name: string;
    mimeType: string;
    webViewLink: string | null;
    modifiedTime: string | null;
    sourceType: "folder" | "document" | "spreadsheet" | "file";
  }>
> {
  const { drive } = await getDriveClientForConnection(connectionId);
  const query =
    parentFolderId === "shared"
      ? "sharedWithMe = true and trashed = false"
      : `'${parentFolderId.replace(/'/g, "\\'")}' in parents and trashed = false`;

  const res = await withRetry(() =>
    drive.files.list({
      q: query,
      pageSize: 100,
      fields: "files(id, name, mimeType, webViewLink, modifiedTime)",
      orderBy: "folder,name",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    })
  );

  return (res.data.files ?? []).map((f) => {
    const mime = f.mimeType ?? "application/octet-stream";
    let sourceType: "folder" | "document" | "spreadsheet" | "file" = "file";
    if (mime === "application/vnd.google-apps.folder") sourceType = "folder";
    else if (mime === "application/vnd.google-apps.document") sourceType = "document";
    else if (mime === "application/vnd.google-apps.spreadsheet") sourceType = "spreadsheet";

    return {
      id: f.id!,
      name: f.name ?? "Untitled",
      mimeType: mime,
      webViewLink: f.webViewLink ?? null,
      modifiedTime: f.modifiedTime ?? null,
      sourceType,
    };
  });
}

async function fetchPublicGoogleExport(
  fileId: string,
  mimeType: string
): Promise<string | null> {
  let exportUrl: string | null = null;
  if (mimeType === "application/vnd.google-apps.document") {
    exportUrl = `https://docs.google.com/document/d/${encodeURIComponent(fileId)}/export?format=txt`;
  } else if (mimeType === "application/vnd.google-apps.spreadsheet") {
    exportUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fileId)}/export?format=csv`;
  }
  if (!exportUrl) return null;

  const res = await fetch(exportUrl, { redirect: "follow" });
  if (!res.ok) return null;
  const text = await res.text();
  if (text.trim().startsWith("<!DOCTYPE html") || text.trim().startsWith("<html")) {
    return null;
  }
  return text;
}

async function extractDriveFileText(
  drive: drive_v3.Drive,
  fileId: string,
  mimeType: string
): Promise<string> {
  if (mimeType === "application/vnd.google-apps.document") {
    try {
      const res = await withRetry(() =>
        drive.files.export({ fileId, mimeType: "text/plain" }, { responseType: "text" })
      );
      return String(res.data ?? "");
    } catch (err) {
      const fallback = await fetchPublicGoogleExport(fileId, mimeType);
      if (fallback !== null) return fallback;
      throw err;
    }
  }

  if (mimeType === "application/vnd.google-apps.spreadsheet") {
    try {
      const res = await withRetry(() =>
        drive.files.export({ fileId, mimeType: "text/csv" }, { responseType: "text" })
      );
      return String(res.data ?? "");
    } catch (err) {
      const fallback = await fetchPublicGoogleExport(fileId, mimeType);
      if (fallback !== null) return fallback;
      throw err;
    }
  }

  if (
    mimeType.startsWith("text/") ||
    mimeType === "application/json" ||
    mimeType === "application/csv"
  ) {
    const res = await withRetry(() =>
      drive.files.get({ fileId, alt: "media" }, { responseType: "text" })
    );
    return String(res.data ?? "");
  }

  return "";
}

export async function syncDriveConnection(
  connectionId: string,
  triggerType: "manual" | "scheduled" = "manual"
): Promise<{
  jobId: string;
  scanned: number;
  updated: number;
  deleted: number;
  status: "completed" | "partial" | "failed";
}> {
  const admin = createAdminClient();

  const { data: job, error: jobErr } = await admin
    .from("google_drive_sync_jobs")
    .insert({
      connection_id: connectionId,
      trigger_type: triggerType,
      status: "running",
    })
    .select("id")
    .single();

  if (jobErr || !job) {
    throw new Error("Failed to create sync job");
  }

  let scanned = 0;
  let updated = 0;
  let deleted = 0;
  const errors: string[] = [];

  try {
    const { drive } = await getDriveClientForConnection(connectionId);
    const { data: sources } = await admin
      .from("google_drive_sources")
      .select("*")
      .eq("connection_id", connectionId)
      .eq("is_enabled", true);

    const filesToSync: Array<{
      sourceId: string;
      fileId: string;
      name: string;
      mimeType: string;
      webViewLink: string | null;
      allowedRoles: RoleName[];
    }> = [];

    for (const src of sources ?? []) {
      if (src.source_type === "folder") {
        try {
          const children = await listDriveItems(connectionId, src.drive_file_id);
          for (const child of children) {
            if (child.sourceType !== "folder") {
              filesToSync.push({
                sourceId: src.id,
                fileId: child.id,
                name: child.name,
                mimeType: child.mimeType,
                webViewLink: child.webViewLink,
                allowedRoles: (src.allowed_roles ?? []) as RoleName[],
              });
            }
          }
        } catch (err) {
          errors.push(`Folder ${src.name}: ${err instanceof Error ? err.message : "error"}`);
        }
      } else {
        filesToSync.push({
          sourceId: src.id,
          fileId: src.drive_file_id,
          name: src.name,
          mimeType: src.mime_type,
          webViewLink: src.web_view_link,
          allowedRoles: (src.allowed_roles ?? []) as RoleName[],
        });
      }
    }

    const activeFileIds = new Set<string>();

    for (const file of filesToSync) {
      scanned++;
      activeFileIds.add(file.fileId);

      try {
        let metaData: {
          name?: string | null;
          trashed?: boolean | null;
          modifiedTime?: string | null;
          webViewLink?: string | null;
        } = {};
        try {
          const meta = await withRetry(() =>
            drive.files.get({
              fileId: file.fileId,
              fields: "id, name, trashed, modifiedTime, webViewLink",
              supportsAllDrives: true,
            })
          );
          metaData = meta.data;
        } catch {
          // Public URLs may not be accessible via Drive metadata API; continue to public export fallback
        }

        if (metaData.trashed) {
          await admin
            .from("knowledge_documents")
            .delete()
            .eq("source_type", "google_drive")
            .eq("external_id", file.fileId);
          deleted++;
          continue;
        }

        const text = await extractDriveFileText(drive, file.fileId, file.mimeType);
        if (text) {
          const res = await indexKnowledgeDocument({
            sourceType: "google_drive",
            externalId: file.fileId,
            driveSourceId: file.sourceId,
            title: metaData.name || file.name,
            url: metaData.webViewLink || file.webViewLink || undefined,
            mimeType: file.mimeType,
            content: text,
            allowedRoles: file.allowedRoles,
            metadata: {
              drive_file_id: file.fileId,
              modified_time: metaData.modifiedTime ?? null,
            },
          });
          if (!res.skipped) updated++;
        }

        await admin
          .from("google_drive_sources")
          .update({
            last_synced_at: new Date().toISOString(),
            sync_status: "synced",
            last_error: null,
          })
          .eq("id", file.sourceId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Sync failed";
        errors.push(`${file.name}: ${msg}`);
        await admin
          .from("google_drive_sources")
          .update({ sync_status: "error", last_error: msg })
          .eq("id", file.sourceId);
      }
    }

    // Detect removed/disabled Drive docs
    const { data: existingDocs } = await admin
      .from("knowledge_documents")
      .select("id, external_id")
      .eq("source_type", "google_drive");

    for (const doc of existingDocs ?? []) {
      if (!activeFileIds.has(doc.external_id)) {
        await admin.from("knowledge_documents").delete().eq("id", doc.id);
        deleted++;
      }
    }

    const finalStatus =
      errors.length === 0 ? "completed" : updated > 0 ? "partial" : "failed";

    await admin
      .from("google_drive_sync_jobs")
      .update({
        status: finalStatus,
        files_scanned: scanned,
        files_updated: updated,
        files_deleted: deleted,
        error_message: errors.length > 0 ? errors.join(" | ") : null,
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    await admin
      .from("google_drive_connections")
      .update({
        last_sync_at: new Date().toISOString(),
        last_error: errors.length > 0 ? errors[0] : null,
        status: finalStatus === "failed" ? "error" : "connected",
      })
      .eq("id", connectionId);

    return { jobId: job.id, scanned, updated, deleted, status: finalStatus };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Sync failed";
    await admin
      .from("google_drive_sync_jobs")
      .update({
        status: "failed",
        error_message: msg,
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);
    throw err;
  }
}

export function encryptRefreshToken(token: string): string {
  return encryptSecret(token);
}
