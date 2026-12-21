import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { answerTroopQuestion } from "@/lib/rag";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const auth = await requireApiAuth({ permission: "assistant.chat" });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("sessionId");
  const admin = createAdminClient();

  const { data: sessions } = await admin
    .from("chat_sessions")
    .select("*")
    .eq("user_id", auth.ctx.user.id)
    .order("updated_at", { ascending: false })
    .limit(20);

  const ownedIds = new Set((sessions ?? []).map((s) => s.id));
  const activeSessionId =
    sessionId && ownedIds.has(sessionId)
      ? sessionId
      : sessions?.[0]?.id ?? null;

  let messages: unknown[] = [];
  if (activeSessionId) {
    const { data: msgs } = await admin
      .from("chat_messages")
      .select("*")
      .eq("session_id", activeSessionId)
      .order("created_at", { ascending: true });
    messages = msgs ?? [];
  }

  return NextResponse.json(
    {
      sessions: sessions ?? [],
      activeSessionId,
      messages,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ permission: "assistant.chat" });
  if (auth.error) return auth.error;

  const rl = checkRateLimit(`chat:${auth.ctx.user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many assistant requests. Please wait a moment." },
      { status: 429 }
    );
  }

  const body = await request.json();
  const question = String(body.message ?? "").trim();
  if (!question) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }

  const admin = createAdminClient();
  let sessionId = body.sessionId as string | undefined;

  if (sessionId) {
    const { data: ownedSession } = await admin
      .from("chat_sessions")
      .select("id")
      .eq("id", sessionId)
      .eq("user_id", auth.ctx.user.id)
      .maybeSingle();
    if (!ownedSession) {
      sessionId = undefined;
    }
  }

  if (!sessionId) {
    const { data: session, error: sessErr } = await admin
      .from("chat_sessions")
      .insert({
        user_id: auth.ctx.user.id,
        title: question.slice(0, 60),
      })
      .select("id")
      .single();

    if (sessErr || !session) {
      return NextResponse.json({ error: "Failed to create session" }, { status: 500 });
    }
    sessionId = session.id;
  }

  const { data: prevMsgs } = await admin
    .from("chat_messages")
    .select("role, content")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true })
    .limit(10);

  await admin.from("chat_messages").insert({
    session_id: sessionId,
    role: "user",
    content: question,
  });

  try {
    const { answer, citations } = await answerTroopQuestion({
      question,
      userRoles: auth.ctx.roles,
      history: (prevMsgs ?? [])
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
    });

    const { data: assistantMsg } = await admin
      .from("chat_messages")
      .insert({
        session_id: sessionId,
        role: "assistant",
        content: answer,
        citations,
      })
      .select("*")
      .single();

    await admin
      .from("chat_sessions")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", sessionId);

    return NextResponse.json({
      sessionId,
      message: assistantMsg,
      citations,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Assistant request failed";
    console.error("[/api/assistant/chat POST] error:", err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth({ permission: "assistant.chat" });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("sessionId");
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("chat_sessions")
    .delete()
    .eq("id", sessionId)
    .eq("user_id", auth.ctx.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
