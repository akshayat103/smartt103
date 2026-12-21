import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { syncStructuredTroopKnowledge } from "@/lib/rag";

export const maxDuration = 60;

export async function POST() {
  const auth = await requireApiAuth({ permission: "assistant.chat" });
  if (auth.error) return auth.error;

  try {
    const result = await syncStructuredTroopKnowledge();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Knowledge sync failed" },
      { status: 500 }
    );
  }
}
