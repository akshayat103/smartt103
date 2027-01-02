import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, hasAnyRole } from "@/lib/rbac";
import {
  isUserOutingSpl,
  parseOutingMeta,
  parseScoutLeaderNames,
  serializeOutingMeta,
} from "@/lib/outing-rsvp";
import { recordAuditLog } from "@/lib/audit";

function isPastDeadline(deadlineStr?: string | null): boolean {
  if (!deadlineStr) return false;
  const trimmed = deadlineStr.trim();
  if (!trimmed || trimmed.toLowerCase() === "tbd") return false;
  // If YYYY-MM-DD, treat end of that day (23:59:59) as deadline
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? new Date(`${trimmed}T23:59:59`)
    : new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return false;
  return Date.now() > parsed.getTime();
}

async function getOutingAndPermissions(
  outingId: string,
  userId: string,
  userEmail: string,
  userFullName: string,
  roles: string[],
  viewAsRole?: string | null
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
  const isScoutLeader = hasAnyRole(roles as never[], ["scout_leader"]);
  let isSpl =
    isScoutLeader ||
    isUserOutingSpl(meta, {
      id: userId,
      email: userEmail,
      full_name: userFullName,
      view_as_role: viewAsRole,
    });

  if (!isSpl && (!viewAsRole || viewAsRole === "scout_leader")) {
    const splNames = parseScoutLeaderNames(meta.details?.scoutLeader);
    if (splNames.length > 0 && userEmail) {
      const { data: splRows } = await admin
        .from("outing_participants")
        .select("participant_name, role, user:users!outing_participants_user_id_fkey(email)")
        .eq("outing_id", outingId)
        .eq("participant_type", "scout")
        .eq("rsvp_status", "confirmed");
      const normUserEmail = userEmail.trim().toLowerCase();
      isSpl = (splRows ?? []).some((sp) => {
        if (!splNames.includes((sp.participant_name ?? "").trim().toLowerCase())) {
          return false;
        }
        let scoutEmail = "";
        if (sp.role && String(sp.role).startsWith("{")) {
          try {
            const parsed = JSON.parse(String(sp.role)) as { answers?: Record<string, string> };
            scoutEmail = (parsed.answers?.scout_email ?? "").trim().toLowerCase();
          } catch {
            // ignore
          }
        }
        const uObj = sp.user as unknown as { email?: string } | null;
        const rowEmail = scoutEmail || (uObj?.email ?? "").trim().toLowerCase();
        return rowEmail === normUserEmail;
      });
    }
  }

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
    auth.ctx.user.id,
    auth.ctx.user.email,
    auth.ctx.user.full_name,
    auth.ctx.roles,
    auth.ctx.user.view_as_role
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
  }

  const pastDeadline = isPastDeadline(meta.details.permissionSlipDeadline);

  return NextResponse.json({
    rsvpForm: meta.rsvpForm,
    splUserIds: meta.splUserIds,
    splEmails: meta.splEmails ?? [],
    rsvpDeadline: meta.details.permissionSlipDeadline ?? "",
    pastDeadline,
    canManageRsvp,
    isAdmin,
    userEmail: auth.ctx.user.email ?? "",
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
    auth.ctx.user.id,
    auth.ctx.user.email,
    auth.ctx.user.full_name,
    auth.ctx.roles,
    auth.ctx.user.view_as_role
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
    auth.ctx.user.id,
    auth.ctx.user.email,
    auth.ctx.user.full_name,
    auth.ctx.roles,
    auth.ctx.user.view_as_role
  );
  if (!info) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const { admin, meta } = info;
  const pastDeadline = isPastDeadline(meta.details.permissionSlipDeadline);
  const body = await request.json();
  const action = String(body.action ?? "submit");

  if (!meta.rsvpForm.enabled && action !== "cancel") {
    return NextResponse.json(
      { error: "RSVP form is not open for this outing yet" },
      { status: 400 }
    );
  }

  const responseId = body.response_id ? String(body.response_id) : null;

  if (action === "cancel") {
    if (!responseId) {
      return NextResponse.json({ error: "response_id is required to cancel" }, { status: 400 });
    }
    const { data: cancelled, error: cancelErr } = await admin
      .from("outing_participants")
      .update({ rsvp_status: "declined" })
      .eq("id", responseId)
      .eq("outing_id", outingId)
      .eq("user_id", auth.ctx.user.id)
      .select("*")
      .single();
    if (cancelErr) {
      return NextResponse.json({ error: cancelErr.message }, { status: 500 });
    }
    // If this scout had a linked attending adult row and no other confirmed scout from this user has them attending, mark that adult row declined too
    const { data: stillConfirmed } = await admin
      .from("outing_participants")
      .select("id")
      .eq("outing_id", outingId)
      .eq("user_id", auth.ctx.user.id)
      .eq("participant_type", "scout")
      .eq("rsvp_status", "confirmed");
    if (!stillConfirmed || stillConfirmed.length === 0) {
      await admin
        .from("outing_participants")
        .update({ rsvp_status: "declined" })
        .eq("outing_id", outingId)
        .eq("user_id", auth.ctx.user.id)
        .eq("participant_type", "adult");
    }
    return NextResponse.json({ response: cancelled });
  }

  if (pastDeadline) {
    return NextResponse.json(
      {
        error:
          "The interest form deadline has passed. You can no longer submit or re-register — please contact the event SPL.",
      },
      { status: 400 }
    );
  }

  if (action === "reregister") {
    if (!responseId) {
      return NextResponse.json({ error: "response_id is required to re-register" }, { status: 400 });
    }
    const { data: restored, error: restoreErr } = await admin
      .from("outing_participants")
      .update({ rsvp_status: "confirmed" })
      .eq("id", responseId)
      .eq("outing_id", outingId)
      .eq("user_id", auth.ctx.user.id)
      .select("*")
      .single();
    if (restoreErr || !restored) {
      return NextResponse.json(
        { error: restoreErr?.message ?? "Failed to re-register" },
        { status: 500 }
      );
    }
    // Also re-confirm linked attending parent if present in saved answers
    if (restored.role && String(restored.role).startsWith("{")) {
      try {
        const parsed = JSON.parse(String(restored.role)) as { answers?: Record<string, string> };
        const drivingChoice = String(parsed.answers?.attending_driving_choice ?? "").trim();
        const adultWillAttend =
          drivingChoice.startsWith("Drive and attend") ||
          drivingChoice.toLowerCase().includes("will attend");
        const parentName = String(
          parsed.answers?.parent_signature_name || parsed.answers?.parent_name || ""
        ).trim();
        if (adultWillAttend && parentName) {
          await admin
            .from("outing_participants")
            .update({ rsvp_status: "confirmed" })
            .eq("outing_id", outingId)
            .eq("user_id", auth.ctx.user.id)
            .eq("participant_type", "adult")
            .ilike("participant_name", parentName);
        }
      } catch {
        // ignore
      }
    }
    return NextResponse.json({ response: restored });
  }

  const participantName = String(
    body.participant_name || auth.ctx.user.full_name || "Member"
  ).trim();
  const participantType =
    body.participant_type === "adult" ? "adult" : "scout";
  const answersObj = (body.answers ?? {}) as Record<string, string>;
  const adultPhone = String(answersObj.adult_phone ?? "").trim();
  if (adultPhone && !/^\d+$/.test(adultPhone)) {
    return NextResponse.json(
      { error: "Adult Phone number must contain only numbers." },
      { status: 400 }
    );
  }
  const leadershipChoice = String(answersObj.leadership_role ?? "").trim();
  if (
    participantType === "scout" &&
    leadershipChoice &&
    leadershipChoice !== "None at all" &&
    leadershipChoice !== "No" &&
    !String(answersObj.scout_rank ?? "").trim()
  ) {
    return NextResponse.json(
      { error: "Please select your Scout Rank when requesting a leadership opportunity." },
      { status: 400 }
    );
  }
  const rsvpStatus =
    body.rsvp_status === "declined" ? "declined" : "confirmed";
  const patrolName = String(body.patrol_name ?? body.answers?.patrol ?? "").trim() || null;
  const answersJson = JSON.stringify({
    answers: body.answers ?? {},
    submitted_at: new Date().toISOString(),
  });

  const { data: userRows } = await admin
    .from("outing_participants")
    .select("id")
    .eq("outing_id", outingId)
    .eq("user_id", auth.ctx.user.id);

  const existingList = userRows ?? [];
  const targetRow = responseId
    ? existingList.find((r) => r.id === responseId)
    : null;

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

  // If a Scout RSVP indicates the guardian/parent will attend, also register them as an adult participant & adult leader candidate
  if (participantType === "scout" && rsvpStatus === "confirmed") {
    const drivingChoice = String(answersObj.attending_driving_choice ?? "").trim();
    const adultWillAttend =
      drivingChoice.startsWith("Drive and attend") ||
      drivingChoice.toLowerCase().includes("will attend");
    const parentName = String(
      answersObj.parent_signature_name ||
        answersObj.parent_name ||
        auth.ctx.user.full_name ||
        ""
    ).trim();

    if (adultWillAttend && parentName) {
      const parentRoleJson = JSON.stringify({
        answers: {
          parents_email: answersObj.parents_email || auth.ctx.user.email || "",
          attending_driving_choice: drivingChoice,
          seat_belts: answersObj.seat_belts || "",
          vehicle_make_model_year: answersObj.vehicle_make_model_year || "",
          for_scout: participantName,
        },
        submitted_at: new Date().toISOString(),
      });

      const { data: existingAdult } = await admin
        .from("outing_participants")
        .select("id")
        .eq("outing_id", outingId)
        .eq("user_id", auth.ctx.user.id)
        .eq("participant_type", "adult")
        .ilike("participant_name", parentName)
        .maybeSingle();

      if (existingAdult?.id) {
        await admin
          .from("outing_participants")
          .update({
            rsvp_status: "confirmed",
            role: parentRoleJson,
          })
          .eq("id", existingAdult.id);
      } else {
        await admin.from("outing_participants").insert({
          outing_id: outingId,
          user_id: auth.ctx.user.id,
          participant_name: parentName,
          participant_type: "adult",
          rsvp_status: "confirmed",
          role: parentRoleJson,
        });
      }
    }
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
