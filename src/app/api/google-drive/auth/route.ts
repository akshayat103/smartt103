import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/rbac";
import { getGoogleDriveAuthUrl } from "@/lib/google-drive";
import { sha256Hash } from "@/lib/crypto";

export async function GET() {
  const auth = await requireApiAuth({ roles: ADMIN_ROLES });
  if (auth.error) return auth.error;

  const statePayload = Buffer.from(
    JSON.stringify({
      userId: auth.ctx.user.id,
      sig: sha256Hash(`${auth.ctx.user.id}:${process.env.ENCRYPTION_KEY ?? "dev"}`).slice(0, 16),
    })
  ).toString("base64url");

  const url = getGoogleDriveAuthUrl(statePayload);
  return NextResponse.json({ url });
}
