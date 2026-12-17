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

    // Parse recent WhatsApp messages so they appear in Recent Ingested Messages
    const parsedMsgs: Array<{
      wa_message_id: string;
      direction: "inbound";
      sender_phone: string;
      sender_name: string;
      message_type: string;
      body: string;
      message_timestamp: string;
      delivery_status: "delivered";
    }> = [];

    const recentLines = lines.slice(-100);
    const slug = chatTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32);
    for (let i = 0; i < recentLines.length; i++) {
      const line = recentLines[i];
      // Matches "[12/15/26, 9:41:00 AM] Sender: body" or "12/15/26, 9:41 AM - Sender: body"
      const m =
        line.match(/^\[?(\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?)\]?(?:\s+-\s+|\s+)([^:]{1,80}):\s+(.+)$/i);
      if (m) {
        const [, rawDate, sender, msgBody] = m;
        const parsedDate = new Date(rawDate.replace(",", ""));
        const ts = Number.isNaN(parsedDate.getTime())
          ? new Date().toISOString()
          : parsedDate.toISOString();
        parsedMsgs.push({
          wa_message_id: `import:${slug}:${lines.length - recentLines.length + i}`,
          direction: "inbound",
          sender_phone: chatTitle.slice(0, 40),
          sender_name: sender.trim(),
          message_type: "text",
          body: msgBody.trim().slice(0, 4000),
          message_timestamp: ts,
          delivery_status: "delivered",
        });
      }
    }

    if (parsedMsgs.length > 0) {
      await admin
        .from("whatsapp_messages")
        .upsert(parsedMsgs, { onConflict: "wa_message_id" });
    }

    const nowIso = new Date().toISOString();
    const { data: summaryRow, error: sumErr } = await admin
      .from("whatsapp_summaries")
      .insert({
        summary_type: "daily",
        trigger_type: "on_demand",
        period_start: parsedMsgs[0]?.message_timestamp ?? nowIso,
        period_end: parsedMsgs[parsedMsgs.length - 1]?.message_timestamp ?? nowIso,
        message_count: lines.length,
        summary_text: `[${chatTitle}]\n\n${summaryText}`,
        delivery_status: "generated",
        created_by: auth.ctx.user.id,
      })
      .select("*")
      .single();

    if (sumErr) {
      throw new Error(`Failed to save summary: ${sumErr.message}`);
    }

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
