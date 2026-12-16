import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/rbac";
import { listDriveItems } from "@/lib/google-drive";

export async function GET(request: Request) {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const connectionId = searchParams.get("connectionId");
  const folderId = searchParams.get("folderId") || "root";

  if (!connectionId) {
    return NextResponse.json(
      { error: "connectionId is required" },
      { status: 400 }
    );
  }

  try {
    const files = await listDriveItems(connectionId, folderId);
    return NextResponse.json({ files });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list Drive files" },
      { status: 500 }
    );
  }
}
