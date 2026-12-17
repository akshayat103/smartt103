import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES } from "@/lib/rbac";
import { indexKnowledgeDocument } from "@/lib/rag";
import { extractDocxText } from "@/lib/zip";
import { recordAuditLog } from "@/lib/audit";

export const maxDuration = 60;

export async function GET() {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const { data } = await admin
    .from("knowledge_documents")
    .select("id, title, source_type, mime_type, last_indexed_at")
    .eq("source_type", "manual")
    .like("external_id", "doc:%")
    .order("last_indexed_at", { ascending: false });

  return NextResponse.json({ documents: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const titleInput = String(formData.get("title") ?? "").trim();

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const lower = file.name.toLowerCase();
    const buf = Buffer.from(await file.arrayBuffer());
    let text = "";

    if (lower.endsWith(".docx")) {
      text = extractDocxText(buf);
    } else if (
      lower.endsWith(".txt") ||
      lower.endsWith(".md") ||
      lower.endsWith(".csv")
    ) {
      text = buf.toString("utf8").trim();
    } else {
      return NextResponse.json(
        { error: "Supported formats: .docx, .txt, .md, .csv" },
        { status: 400 }
      );
    }

    if (!text) {
      return NextResponse.json({ error: "Document has no readable text" }, { status: 400 });
    }

    const title = titleInput || file.name.replace(/\.(docx|txt|md|csv)$/i, "").trim();
    const externalId = `doc:${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

    const res = await indexKnowledgeDocument({
      sourceType: "manual",
      externalId,
      title,
      url: "/google-drive",
      mimeType: lower.endsWith(".docx")
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "text/plain",
      content: text,
    });

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "knowledge.document.upload",
      entityType: "knowledge_document",
      newValues: { title, fileName: file.name, chunkCount: res.chunkCount },
    });

    return NextResponse.json(
      {
        title,
        chunkCount: res.chunkCount,
        skipped: res.skipped,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }

  const admin = createAdminClient();
  await admin.from("knowledge_documents").delete().eq("id", id);
  return NextResponse.json({ success: true });
}
