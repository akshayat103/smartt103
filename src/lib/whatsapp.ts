import OpenAI from "openai";
import { createAdminClient } from "./supabase/admin";

export async function sendWhatsAppMessage(params: {
  toPhone: string;
  body: string;
  phoneNumberId?: string;
}): Promise<{ messageId: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = params.phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;
  const version = process.env.WHATSAPP_API_VERSION || "v21.0";

  if (!token || !phoneId) {
    throw new Error("WhatsApp Business Cloud API credentials are not configured");
  }

  const res = await fetch(
    `https://graph.facebook.com/${version}/${phoneId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: params.toPhone.replace(/[^0-9]/g, ""),
        type: "text",
        text: { preview_url: false, body: params.body.slice(0, 4096) },
      }),
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      `WhatsApp API error (${res.status}): ${data?.error?.message ?? "Unknown error"}`
    );
  }

  const messageId = data?.messages?.[0]?.id ?? `wa_${Date.now()}`;
  return { messageId };
}

export async function ingestWhatsAppWebhookPayload(payload: {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<{
          id: string;
          from: string;
          timestamp: string;
          type: string;
          text?: { body?: string };
        }>;
        statuses?: Array<{
          id: string;
          status: "sent" | "delivered" | "read" | "failed";
        }>;
      };
    }>;
  }>;
}): Promise<{ ingested: number; statusUpdates: number }> {
  const admin = createAdminClient();
  let ingested = 0;
  let statusUpdates = 0;

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      const phoneNumberId = value.metadata?.phone_number_id;
      let connectionId: string | null = null;
      if (phoneNumberId) {
        const { data: conn } = await admin
          .from("whatsapp_connections")
          .select("id")
          .eq("phone_number_id", phoneNumberId)
          .maybeSingle();
        connectionId = conn?.id ?? null;
      }

      const contactMap = new Map<string, string>();
      for (const c of value.contacts ?? []) {
        if (c.wa_id && c.profile?.name) {
          contactMap.set(c.wa_id, c.profile.name);
        }
      }

      for (const msg of value.messages ?? []) {
        const ts = msg.timestamp
          ? new Date(Number(msg.timestamp) * 1000).toISOString()
          : new Date().toISOString();

        const { error } = await admin.from("whatsapp_messages").upsert(
          {
            connection_id: connectionId,
            wa_message_id: msg.id,
            direction: "inbound",
            sender_phone: msg.from,
            sender_name: contactMap.get(msg.from) ?? msg.from,
            recipient_phone: value.metadata?.display_phone_number ?? null,
            message_type: msg.type,
            body: msg.text?.body ?? `[${msg.type} message]`,
            delivery_status: "received",
            raw_payload: msg as unknown as Record<string, unknown>,
            message_timestamp: ts,
          },
          { onConflict: "wa_message_id", ignoreDuplicates: true }
        );

        if (!error) ingested++;
      }

      for (const st of value.statuses ?? []) {
        const { error } = await admin
          .from("whatsapp_messages")
          .update({ delivery_status: st.status })
          .eq("wa_message_id", st.id);
        if (!error) statusUpdates++;
      }
    }
  }

  return { ingested, statusUpdates };
}

export async function generateWhatsAppSummary(params: {
  summaryType: "daily" | "weekly";
  triggerType: "on_demand" | "scheduled";
  format?: "concise" | "structured" | "detailed";
  recipientPhone?: string | null;
  createdBy?: string | null;
  connectionId?: string | null;
}): Promise<{
  id: string;
  summaryText: string;
  messageCount: number;
  deliveryStatus: string;
}> {
  const admin = createAdminClient();
  const now = new Date();
  const hoursBack = params.summaryType === "daily" ? 24 : 24 * 7;
  const periodStart = new Date(now.getTime() - hoursBack * 3600 * 1000);

  const { data: messages } = await admin
    .from("whatsapp_messages")
    .select("sender_name, sender_phone, body, message_timestamp, direction")
    .gte("message_timestamp", periodStart.toISOString())
    .order("message_timestamp", { ascending: true })
    .limit(250);

  const msgList = messages ?? [];
  let summaryText = "";
  let highlights: Record<string, unknown> = {};

  if (msgList.length === 0) {
    summaryText = `No WhatsApp messages were received in the last ${params.summaryType === "daily" ? "24 hours" : "7 days"}.`;
  } else {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required to generate AI summaries");
    }
    const openai = new OpenAI({ apiKey });
    const transcript = msgList
      .map(
        (m) =>
          `[${new Date(m.message_timestamp).toLocaleString()}] ${m.sender_name || m.sender_phone}: ${m.body}`
      )
      .join("\n");

    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `Summarize these Scouting troop WhatsApp messages (${params.summaryType}, format: ${params.format ?? "structured"}). Return JSON with keys: "summary_text" (clean markdown), "announcements" (array), "upcoming_activities" (array), "action_items" (array), "volunteer_requests" (array), "equipment_requirements" (array), "decisions" (array), "deadlines" (array). Only include facts present in the messages.`,
        },
        { role: "user", content: transcript },
      ],
    });

    const parsed = JSON.parse(completion.choices[0]?.message?.content ?? "{}");
    summaryText = parsed.summary_text || "Summary generated.";
    highlights = parsed;
  }

  let deliveryStatus: "generated" | "sent" | "failed" = "generated";
  let deliveryError: string | null = null;

  if (params.recipientPhone) {
    try {
      await sendWhatsAppMessage({
        toPhone: params.recipientPhone,
        body: `*TroopHub ${params.summaryType.toUpperCase()} Summary*\n\n${summaryText}`,
      });
      deliveryStatus = "sent";
    } catch (err) {
      deliveryStatus = "failed";
      deliveryError = err instanceof Error ? err.message : "Delivery failed";
    }
  }

  const { data: saved, error } = await admin
    .from("whatsapp_summaries")
    .insert({
      connection_id: params.connectionId ?? null,
      summary_type: params.summaryType,
      trigger_type: params.triggerType,
      period_start: periodStart.toISOString(),
      period_end: now.toISOString(),
      message_count: msgList.length,
      summary_text: summaryText,
      highlights,
      delivery_status: deliveryStatus,
      recipient_phone: params.recipientPhone ?? null,
      delivery_error: deliveryError,
      created_by: params.createdBy ?? null,
    })
    .select("id")
    .single();

  if (error || !saved) {
    throw new Error(`Failed to save WhatsApp summary: ${error?.message}`);
  }

  return {
    id: saved.id,
    summaryText,
    messageCount: msgList.length,
    deliveryStatus,
  };
}
