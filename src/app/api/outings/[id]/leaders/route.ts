import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES, hasAnyRole } from "@/lib/rbac";
import { decryptSecret, encryptSecret, sha256Hash } from "@/lib/crypto";
import {
  EVENT_LEADER_COOKIE,
  signEventLeaderToken,
  verifyEventLeaderToken,
} from "@/lib/event-leader-auth";
import {
  generateEventLeaderPassword,
  parseOutingMeta,
  serializeOutingMeta,
} from "@/lib/outing-rsvp";
import { recordAuditLog } from "@/lib/audit";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const admin = createAdminClient();
  const { data: outing, error } = await admin
    .from("outings")
    .select("id, notes")
    .eq("id", outingId)
    .single();

  if (error || !outing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const meta = parseOutingMeta(outing.notes);
  const canManageLeaders = hasAnyRole(auth.ctx.roles, LEADERSHIP_ROLES);

  const prefs = (auth.ctx.user.dashboard_preferences ?? {}) as Record<
    string,
    unknown
  >;
  const hasVaultPassword = Boolean(prefs.qm_vault_password_hash);

  const cookieStore = await cookies();
  const session = verifyEventLeaderToken(
    cookieStore.get(EVENT_LEADER_COOKIE)?.value
  );
  const activeLeaderSession =
    session && session.outingId === outingId
      ? { leaderId: session.leaderId, leaderName: session.leaderName }
      : null;

  return NextResponse.json({
    leaders: (meta.eventLeaders ?? []).map((l) => ({
      id: l.id,
      name: l.name,
      roleLabel: l.roleLabel,
      createdAt: l.createdAt,
    })),
    canManageLeaders,
    hasVaultPassword,
    activeLeaderSession,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const body = await request.json();
  const action = String(body.action ?? "");

  const admin = createAdminClient();
  const { data: outing } = await admin
    .from("outings")
    .select("id, name, notes")
    .eq("id", outingId)
    .single();

  if (!outing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const meta = parseOutingMeta(outing.notes);
  const leaders = meta.eventLeaders ?? [];

  if (action === "login") {
    const leaderName = String(body.leaderName ?? "").trim().toLowerCase();
    const password = String(body.password ?? "").trim();
    const matched = leaders.find(
      (l) => l.name.trim().toLowerCase() === leaderName
    );
    if (!matched) {
      return NextResponse.json(
        { error: "Invalid event leader name or password." },
        { status: 401 }
      );
    }

    let plain = "";
    try {
      plain = decryptSecret(matched.encryptedPassword);
    } catch {
      return NextResponse.json(
        { error: "Could not verify leader password." },
        { status: 500 }
      );
    }

    if (plain !== password) {
      return NextResponse.json(
        { error: "Invalid event leader name or password." },
        { status: 401 }
      );
    }

    const token = signEventLeaderToken({
      outingId,
      leaderId: matched.id,
      leaderName: matched.name,
      exp: Date.now() + 1000 * 60 * 60 * 4,
    });

    const response = NextResponse.json({
      ok: true,
      leaderName: matched.name,
    });
    response.cookies.set(EVENT_LEADER_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 4,
    });
    return response;
  }

  if (action === "logout") {
    const response = NextResponse.json({ ok: true });
    response.cookies.delete(EVENT_LEADER_COOKIE);
    return response;
  }

  // Remaining actions require Quartermaster / Leadership role
  if (!hasAnyRole(auth.ctx.roles, LEADERSHIP_ROLES)) {
    return NextResponse.json(
      { error: "Forbidden: only Quartermasters and Admins can manage event leaders" },
      { status: 403 }
    );
  }

  if (action === "add") {
    const name = String(body.name ?? "").trim();
    const roleLabel = String(body.roleLabel ?? "Event Leader").trim();
    if (!name) {
      return NextResponse.json({ error: "Leader name is required" }, { status: 400 });
    }

    const plainPassword = generateEventLeaderPassword();
    const newLeader = {
      id: `ldr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      roleLabel,
      encryptedPassword: encryptSecret(plainPassword),
      createdAt: new Date().toISOString(),
    };

    meta.eventLeaders = [...leaders, newLeader];
    const { error } = await admin
      .from("outings")
      .update({ notes: serializeOutingMeta(meta) })
      .eq("id", outingId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "outing.leader.add",
      entityType: "outing",
      entityId: outingId,
      newValues: { name, roleLabel },
    });

    return NextResponse.json(
      {
        leader: {
          id: newLeader.id,
          name: newLeader.name,
          roleLabel: newLeader.roleLabel,
          createdAt: newLeader.createdAt,
        },
        generatedPassword: plainPassword,
      },
      { status: 201 }
    );
  }

  if (action === "regenerate") {
    const leaderId = String(body.leaderId ?? "");
    const plainPassword = generateEventLeaderPassword();
    meta.eventLeaders = leaders.map((l) =>
      l.id === leaderId
        ? { ...l, encryptedPassword: encryptSecret(plainPassword) }
        : l
    );

    const { error } = await admin
      .from("outings")
      .update({ notes: serializeOutingMeta(meta) })
      .eq("id", outingId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ leaderId, generatedPassword: plainPassword });
  }

  if (action === "remove") {
    const leaderId = String(body.leaderId ?? "");
    meta.eventLeaders = leaders.filter((l) => l.id !== leaderId);
    const { error } = await admin
      .from("outings")
      .update({ notes: serializeOutingMeta(meta) })
      .eq("id", outingId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "reveal") {
    const qmPassword = String(body.qmPassword ?? "").trim();
    if (qmPassword.length < 4) {
      return NextResponse.json(
        { error: "Please enter a password of at least 4 characters." },
        { status: 400 }
      );
    }

    const prefs = (auth.ctx.user.dashboard_preferences ?? {}) as Record<
      string,
      unknown
    >;
    const existingHash =
      typeof prefs.qm_vault_password_hash === "string"
        ? prefs.qm_vault_password_hash
        : null;
    const inputHash = sha256Hash(`${auth.ctx.user.id}:${qmPassword}`);

    if (!existingHash) {
      // First-time setup: save Quartermaster's own password hash
      await admin
        .from("users")
        .update({
          dashboard_preferences: {
            ...prefs,
            qm_vault_password_hash: inputHash,
          },
        })
        .eq("id", auth.ctx.user.id);
    } else if (existingHash !== inputHash) {
      return NextResponse.json(
        { error: "Incorrect Quartermaster password." },
        { status: 403 }
      );
    }

    const passwords: Record<string, string> = {};
    for (const l of leaders) {
      try {
        passwords[l.id] = decryptSecret(l.encryptedPassword);
      } catch {
        passwords[l.id] = "(unable to decrypt)";
      }
    }

    return NextResponse.json({ passwords });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
