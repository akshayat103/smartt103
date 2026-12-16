import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/rbac";
import { syncDriveConnection } from "@/lib/google-drive";

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const connectionId = String(body.connectionId ?? "");
  if (!connectionId) {
    return NextResponse.json(
      { error: "connectionId is required" },
      { status: 400 }
    );
  }

  try {
    const result = await syncDriveConnection(connectionId, "manual");
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}
