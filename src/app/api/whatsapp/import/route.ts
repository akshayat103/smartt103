import { NextResponse } from "next/server";
import OpenAI from "openai";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES } from "@/lib/rbac";
import { indexKnowledgeDocument } from "@/lib/rag";
import { extractZipTextFiles } from "@/lib/zip";
import { recordAuditLog } from "@/lib/audit";

export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const chatNameInput = String(formData.get("chatName") ?? "").trim();

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const lowerName = file.name.toLowerCase();
    const buf = Buffer.from(await file.arrayBuffer());
    let chatText = "";
    let extractedFileName = file.name;

    if (lowerName.endsWith(".zip")) {
      const txtFiles = extractZipTextFiles(buf);
      if (txtFiles.length === 0) {
        return NextResponse.json(
          { error: "No .txt chat file found inside the ZIP archive" },
          { status: 400 }
        );
      }
      // Prefer _chat.txt, otherwise pick the largest .txt file
      const preferred =
        txtFiles.find((f) => f.name.endsWith("_chat.txt")) ??
        txtFiles.sort((a, b) => b.content.length - a.content.length)[0];
      chatText = preferred.content.toString("utf8");
      extractedFileName = preferred.name;
    } else if (lowerName.endsWith(".txt")) {
      chatText = buf.toString("utf8");
    } else {
      return NextResponse.json(
        { error: "Please upload a WhatsApp .zip export or .txt file" },
        { status: 400 }
      );
    }

    chatText = chatText.trim();
    if (!chatText) {
      return NextResponse.json({ error: "The chat file is empty" }, { status: 400 });
    }

    const chatTitle =
      chatNameInput ||
      file.name
        .replace(/\.(zip|txt)$/i, "")
        .replace(/^WhatsApp Chat - /i, "")
        .trim() ||
      "WhatsApp Group Export";

    const lines = chatText.split(/\r?\n/).filter((l) => l.trim().length > 0);

    // 1. Index into knowledge base for AI Assistant (if OpenAI key is configured)
    let chunkCount = 0;
    if (process.env.OPENAI_API_KEY) {
      const indexRes = await indexKnowledgeDocument({
        sourceType: "manual",
        externalId: `whatsapp-export:${chatTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        title: `WhatsApp Chat: ${chatTitle}`,
        url: "/whatsapp",
        content: chatText,
      });
      chunkCount = indexRes.chunkCount;
    }

    // 2. Generate summary of the most recent messages
    let summaryText = `Imported ${lines.length} lines from "${chatTitle}".`;
    if (process.env.OPENAI_API_KEY) {
      const recentTail = lines.slice(-200).join("\n").slice(0, 12000);
      const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      const completion = await openai.chat.completions.create({
        model: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "Summarize this Scouts troop WhatsApp group export into: 1) Key Decisions & Announcements, 2) Action Items / Who Is Bringing What, 3) Equipment or Outing Updates, 4) Open Questions.",
          },
          { role: "user", content: recentTail },
        ],
      });
      summaryText = completion.choices[0]?.message?.content || summaryText;
    }

    const admin = createAdminClient();
    const { data: summaryRow } = await admin
      .from("whatsapp_summaries")
      .insert({
        summary_type: `import:${chatTitle}`,
        trigger_type: "manual",
        message_count: lines.length,
        summary_text: summaryText,
        delivery_status: "delivered",
      })
      .select("*")
      .single();

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "whatsapp.export.import",
      entityType: "whatsapp_summary",
      entityId: summaryRow?.id ?? null,
      newValues: { chatTitle, extractedFileName, lines: lines.length, chunkCount },
    });

    return NextResponse.json(
      {
        chatTitle,
        lineCount: lines.length,
        chunkCount,
        summary: summaryRow,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to import WhatsApp export";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
