import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/rbac";
import { syncStructuredTroopKnowledge } from "@/lib/rag";

export async function POST() {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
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
