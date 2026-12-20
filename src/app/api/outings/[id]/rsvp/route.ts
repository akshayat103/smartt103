import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, hasAnyRole } from "@/lib/rbac";
import { isUserOutingSpl, parseOutingMeta, serializeOutingMeta } from "@/lib/outing-rsvp";
import {
  syncOutingNormalizedData,
  syncParticipantNormalizedData,
} from "@/lib/outing-db-sync";
import { recordAuditLog } from "@/lib/audit";

async function getOutingAndPermissions(
  outingId: string,
  user: {
    id: string;
    email: string;
    full_name?: string | null;
    view_as_role?: string | null;
  },
  roles: string[]
) {
  const admin = createAdminClient();
  const { data: outing, error } = await admin
    .from("outings")
    .select("*")
    .eq("id", outingId)
    .single();

  if (error || !outing) return null;
  const meta = parseOutingMeta(outing.notes);
  const isAdmin = hasAnyRole(roles as never[], [
    "super_admin",
    "troop_admin",
    "scoutmaster",
  ]);
  const isSpl = isUserOutingSpl(meta, user);
  return { admin, outing, meta, isAdmin, isSpl };
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const info = await getOutingAndPermissions(
    outingId,
    auth.ctx.user,
    auth.ctx.roles
  );
  if (!info) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const { admin, meta, isAdmin, isSpl } = info;
  const canManageRsvp = isAdmin || isSpl;

  const { data: myRows } = await admin
    .from("outing_participants")
    .select("*")
    .eq("outing_id", outingId)
    .eq("user_id", auth.ctx.user.id)
    .order("created_at", { ascending: true });

  const myResponses = myRows ?? [];

  let responses: unknown[] = [];
  if (canManageRsvp) {
    const { data: allRows } = await admin
      .from("outing_participants")
      .select("*, user:users!outing_participants_user_id_fkey(id, full_name, email, dashboard_preferences)")
      .eq("outing_id", outingId)
      .order("created_at", { ascending: false });
    responses = allRows ?? [];
  }

  let splCandidates: Array<{
    id: string;
    full_name: string;
    email: string;
    isRegisteredScout?: boolean;
  }> = [];
  if (isAdmin) {
    const seenEmails = new Set<string>();
    const allRespRows = (responses as Array<{
      id: string;
      user_id: string | null;
      participant_name: string;
      participant_type: string;
      rsvp_status: string;
      role: string | null;
      user?: { email?: string } | null;
    }>).filter(
      (r) => r.rsvp_status === "confirmed" && r.participant_type === "scout"
    );

    for (const r of allRespRows) {
      let scoutEmail = "";
      if (r.role && r.role.startsWith("{")) {
        try {
          const parsed = JSON.parse(r.role) as { answers?: Record<string, string> };
          scoutEmail = (parsed.answers?.scout_email ?? "").trim().toLowerCase();
        } catch {
          // ignore
        }
      }
      const email = scoutEmail || (r.user?.email ?? "").trim().toLowerCase();
      if (email) seenEmails.add(email);
      splCandidates.push({
        id: r.id,
        full_name: r.participant_name,
        email,
        isRegisteredScout: true,
      });
    }

    const { data: users } = await admin
      .from("users")
      .select("id, full_name, email")
      .eq("status", "active")
      .order("full_name", { ascending: true });
    for (const u of users ?? []) {
      const em = u.email.trim().toLowerCase();
      if (!seenEmails.has(em)) {
        splCandidates.push({
          id: u.id,
          full_name: u.full_name,
          email: u.email,
          isRegisteredScout: false,
        });
      }
    }
  }

  return NextResponse.json({
    rsvpForm: meta.rsvpForm,
    splUserIds: meta.splUserIds,
    splEmails: meta.splEmails ?? [],
    canManageRsvp,
    isAdmin,
    myResponse: myResponses[0] ?? null,
    myResponses,
    responses,
    splCandidates,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const info = await getOutingAndPermissions(
    outingId,
    auth.ctx.user,
    auth.ctx.roles
  );
  if (!info) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const { admin, meta, isAdmin, isSpl } = info;
  if (!isAdmin && !isSpl) {
    return NextResponse.json(
      { error: "Forbidden: only SPL, Scoutmaster, or Admins can manage RSVP settings" },
      { status: 403 }
    );
  }

  const body = await request.json();
  if (Array.isArray(body.splEmails)) {
    if (!isAdmin) {
      return NextResponse.json(
        { error: "Only Scoutmaster, Troop Admin, or Super Admin can assign SPLs" },
        { status: 403 }
      );
    }
    meta.splEmails = body.splEmails
      .map((e: unknown) => String(e).trim().toLowerCase())
      .filter(Boolean);
  }
  if (Array.isArray(body.splUserIds)) {
    if (!isAdmin) {
      return NextResponse.json(
        { error: "Only Scoutmaster, Troop Admin, or Super Admin can assign SPLs" },
        { status: 403 }
      );
    }
    meta.splUserIds = body.splUserIds.map(String);
  }

  if (body.rsvpForm) {
    meta.rsvpForm = {
      enabled: Boolean(body.rsvpForm.enabled),
      title: String(body.rsvpForm.title || "Outing RSVP"),
      instructions: String(body.rsvpForm.instructions || ""),
      fields: Array.isArray(body.rsvpForm.fields)
        ? body.rsvpForm.fields
        : meta.rsvpForm.fields,
    };
  }

  const { error } = await admin
    .from("outings")
    .update({ notes: serializeOutingMeta(meta) })
    .eq("id", outingId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await syncOutingNormalizedData(admin, outingId, meta);

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "outing.rsvp_config.update",
    entityType: "outing",
    entityId: outingId,
    newValues: { splUserIds: meta.splUserIds, enabled: meta.rsvpForm.enabled },
  });

  return NextResponse.json({
    rsvpForm: meta.rsvpForm,
    splUserIds: meta.splUserIds,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const info = await getOutingAndPermissions(
    outingId,
    auth.ctx.user,
    auth.ctx.roles
  );
  if (!info) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const { admin, meta } = info;
  if (!meta.rsvpForm.enabled) {
    return NextResponse.json(
      { error: "RSVP form is not open for this outing yet" },
      { status: 400 }
    );
  }

  const body = await request.json();
  const participantName = String(
    body.participant_name || auth.ctx.user.full_name || "Member"
  ).trim();
  const participantType =
    body.participant_type === "adult" ? "adult" : "scout";
  const rsvpStatus =
    body.rsvp_status === "declined" ? "declined" : "confirmed";
  const patrolName = String(body.patrol_name ?? body.answers?.patrol ?? "").trim() || null;
  const answersJson = JSON.stringify({
    answers: body.answers ?? {},
    submitted_at: new Date().toISOString(),
  });

  const responseId = body.response_id ? String(body.response_id) : null;

  const { data: userRows } = await admin
    .from("outing_participants")
    .select("id")
    .eq("outing_id", outingId)
    .eq("user_id", auth.ctx.user.id);

  const existingList = userRows ?? [];
  const targetRow = responseId
    ? existingList.find((r) => r.id === responseId)
    : null;

  if (!targetRow && existingList.length >= 3) {
    return NextResponse.json(
      { error: "Maximum of 3 Scout RSVPs per parent account for an outing." },
      { status: 400 }
    );
  }

  let saved;
  if (targetRow) {
    const { data, error } = await admin
      .from("outing_participants")
      .update({
        participant_name: participantName,
        participant_type: participantType,
        patrol_name: patrolName,
        rsvp_status: rsvpStatus,
        role: answersJson,
      })
      .eq("id", targetRow.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    saved = data;
  } else {
    const { data, error } = await admin
      .from("outing_participants")
      .insert({
        outing_id: outingId,
        user_id: auth.ctx.user.id,
        participant_name: participantName,
        participant_type: participantType,
        patrol_name: patrolName,
        rsvp_status: rsvpStatus,
        role: answersJson,
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    saved = data;
  }

  if (saved?.id) {
    await syncParticipantNormalizedData(
      admin,
      saved.id,
      auth.ctx.user.id,
      participantType,
      (body.answers ?? {}) as Record<string, unknown>
    );
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "outing.rsvp.submit",
    entityType: "outing_participant",
    entityId: saved?.id ?? outingId,
    newValues: { participantName, participantType, rsvpStatus },
  });

  return NextResponse.json({ response: saved }, { status: 201 });
}
