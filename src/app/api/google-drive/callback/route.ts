import { NextResponse } from "next/server";
import { google } from "googleapis";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createGoogleOAuthClient,
  encryptRefreshToken,
} from "@/lib/google-drive";
import { sha256Hash } from "@/lib/crypto";
import { recordAuditLog } from "@/lib/audit";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const stateParam = searchParams.get("state");

  if (!code || !stateParam) {
    return NextResponse.redirect(`${origin}/google-drive?error=missing_code`);
  }

  try {
    const parsedState = JSON.parse(
      Buffer.from(stateParam, "base64url").toString("utf8")
    ) as { userId: string; sig: string };

    const expectedSig = sha256Hash(
      `${parsedState.userId}:${process.env.ENCRYPTION_KEY ?? "dev"}`
    ).slice(0, 16);

    if (parsedState.sig !== expectedSig) {
      return NextResponse.redirect(`${origin}/google-drive?error=invalid_state`);
    }

    const oauth2Client = createGoogleOAuthClient();
    const { tokens } = await oauth2Client.getToken(code);

    if (!tokens.refresh_token) {
      return NextResponse.redirect(
        `${origin}/google-drive?error=missing_refresh_token`
      );
    }

    oauth2Client.setCredentials(tokens);
    const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();
    const googleEmail = userInfo.data.email || "unknown@google.com";

    const admin = createAdminClient();
    const { data: conn, error } = await admin
      .from("google_drive_connections")
      .upsert(
        {
          user_id: parsedState.userId,
          google_email: googleEmail,
          encrypted_refresh_token: encryptRefreshToken(tokens.refresh_token),
          scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
          status: "connected",
          last_error: null,
        },
        { onConflict: "user_id,google_email" }
      )
      .select("id")
      .single();

    if (error || !conn) {
      throw new Error(error?.message ?? "DB error");
    }

    await recordAuditLog({
      actorId: parsedState.userId,
      action: "google_drive.connect",
      entityType: "google_drive_connection",
      entityId: conn.id,
      newValues: { google_email: googleEmail },
    });

    return NextResponse.redirect(`${origin}/google-drive?connected=1`);
  } catch (err) {
    console.error("Google Drive callback error:", err instanceof Error ? err.message : "unknown");
    return NextResponse.redirect(`${origin}/google-drive?error=oauth_failed`);
  }
}
