import { NextResponse } from "next/server";
import { verifyWhatsAppSignature } from "@/lib/crypto";
import { ingestWhatsAppWebhookPayload } from "@/lib/whatsapp";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (mode === "subscribe" && token && expectedToken && token === expectedToken) {
    return new NextResponse(challenge ?? "", { status: 200 });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  const sigHeader = request.headers.get("x-hub-signature-256");

  if (appSecret) {
    const valid = verifyWhatsAppSignature(rawBody, sigHeader, appSecret);
    if (!valid) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  }

  try {
    const payload = JSON.parse(rawBody);
    const result = await ingestWhatsAppWebhookPayload(payload);
    return NextResponse.json({ status: "ok", ...result });
  } catch (err) {
    console.error("WhatsApp webhook error:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "Webhook processing error" }, { status: 500 });
  }
}
