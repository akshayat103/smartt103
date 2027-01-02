import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, hasAnyRole } from "@/lib/rbac";
import {
  isUserOutingSpl,
  parseOutingMeta,
  parseScoutLeaderNames,
  serializeOutingMeta,
  type PatrolGroup,
} from "@/lib/outing-rsvp";
import { syncOutingPatrolsNormalized } from "@/lib/outing-db-sync";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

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
  const canEditByRole = hasAnyRole(auth.ctx.roles, [
    "super_admin",
    "troop_admin",
    "scoutmaster",
    "scout_leader",
  ]);
  const canViewLeadershipInterest = hasAnyRole(auth.ctx.roles, [
    "super_admin",
    "troop_admin",
    "scoutmaster",
    "quartermaster",
    "scout_leader",
  ]);
  const isSplByMeta = isUserOutingSpl(meta, auth.ctx.user);
  let isSpl = isSplByMeta;
  if (!isSpl && (!auth.ctx.user.view_as_role || auth.ctx.user.view_as_role === "scout_leader")) {
    const splNames = parseScoutLeaderNames(meta.details?.scoutLeader);
    if (splNames.length > 0 && auth.ctx.user.email) {
      const { data: splRows } = await admin
        .from("outing_participants")
        .select("participant_name, role, user:users!outing_participants_user_id_fkey(email)")
        .eq("outing_id", outingId)
        .eq("participant_type", "scout")
        .eq("rsvp_status", "confirmed");
      const normUserEmail = auth.ctx.user.email.trim().toLowerCase();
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
  const canEditPatrols = canEditByRole || isSpl;

  const { data: participants } = await admin
    .from("outing_participants")
    .select(
      "id, user_id, participant_name, participant_type, patrol_name, role, rsvp_status, user:users!outing_participants_user_id_fkey(email)"
    )
    .eq("outing_id", outingId)
    .eq("rsvp_status", "confirmed")
    .order("participant_name", { ascending: true });

  const splNames = new Set(parseScoutLeaderNames(meta.details?.scoutLeader));
  const splEmailsNorm = new Set(
    (meta.splEmails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean)
  );

  if (meta.splUserIds.length > 0) {
    const { data: splUserRows } = await admin
      .from("users")
      .select("id, email, full_name")
      .in("id", meta.splUserIds);
    for (const u of splUserRows ?? []) {
      if (u.email) splEmailsNorm.add(u.email.trim().toLowerCase());
      if (u.full_name) splNames.add(u.full_name.trim().toLowerCase());
    }
  }

  const scouts = (participants ?? [])
    .filter((p) => p.participant_type === "scout")
    .map((p) => {
      let leadershipInterest = "";
      let scoutRank = "";
      let scoutEmail = "";
      if (p.role && p.role.startsWith("{")) {
        try {
          const parsed = JSON.parse(p.role) as { answers?: Record<string, string> };
          if (canViewLeadershipInterest) {
            leadershipInterest = parsed.answers?.leadership_role ?? "";
            scoutRank = parsed.answers?.scout_rank ?? "";
          }
          scoutEmail = parsed.answers?.scout_email ?? "";
        } catch {
          // ignore
        }
      }
      const userObj = p.user as unknown as { email?: string } | null;
      const email = scoutEmail || userObj?.email || "";
      return {
        id: p.id,
        name: p.participant_name,
        email,
        patrol_name: p.patrol_name,
        leadership_interest: leadershipInterest,
        scout_rank: scoutRank,
      };
    })
    // Outing-level SPLs do not need to be assigned to any patrol.
    // Match by the scout's own name or email (not registering parent's user_id)
    // so siblings/scouts registered by the same parent are not excluded.
    .filter((s) => {
      const isSplByEmail = Boolean(
        s.email && splEmailsNorm.has(s.email.trim().toLowerCase())
      );
      const isSplByName = splNames.has(s.name.trim().toLowerCase());
      return !isSplByEmail && !isSplByName;
    });

  const nonSplIds = new Set(scouts.map((s) => s.id));
  const cleanedPatrols = (meta.patrols ?? []).map((p) => {
    const filteredMembers = p.memberIds.filter((id) => nonSplIds.has(id));
    const memberSet = new Set(filteredMembers);
    return {
      ...p,
      memberIds: filteredMembers,
      patrolLeaderId:
        p.patrolLeaderId && memberSet.has(p.patrolLeaderId) ? p.patrolLeaderId : null,
      assistantPatrolLeaderId: null,
    };
  });

  const anyScoutHasPatrolName = (participants ?? []).some(
    (p) => p.participant_type === "scout" && Boolean(p.patrol_name)
  );
  const patrolsPublished = Boolean(meta.patrolsPublished) || anyScoutHasPatrolName;

  return NextResponse.json({
    scouts,
    patrols: canEditPatrols || patrolsPublished ? cleanedPatrols : [],
    patrolsPublished,
    canEditPatrols,
    currentUserEmail: (auth.ctx.user.email ?? "").trim().toLowerCase(),
    rsvpEnabled: meta.rsvpForm.enabled,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const admin = createAdminClient();

  const { data: outing } = await admin
    .from("outings")
    .select("id, notes")
    .eq("id", outingId)
    .single();

  if (!outing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const meta = parseOutingMeta(outing.notes);
  const canEditByRole = hasAnyRole(auth.ctx.roles, [
    "super_admin",
    "troop_admin",
    "scoutmaster",
    "scout_leader",
  ]);
  let isSpl = isUserOutingSpl(meta, auth.ctx.user);
  if (!isSpl && (!auth.ctx.user.view_as_role || auth.ctx.user.view_as_role === "scout_leader")) {
    const splNames = parseScoutLeaderNames(meta.details?.scoutLeader);
    if (splNames.length > 0 && auth.ctx.user.email) {
      const { data: splRows } = await admin
        .from("outing_participants")
        .select("participant_name, role, user:users!outing_participants_user_id_fkey(email)")
        .eq("outing_id", outingId)
        .eq("participant_type", "scout")
        .eq("rsvp_status", "confirmed");
      const normUserEmail = auth.ctx.user.email.trim().toLowerCase();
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
  const body = await request.json();

  // Allow a Patrol Leader (matching login email) to save menu items for their own patrol
  if (body.action === "update_menu") {
    const patrolId = String(body.patrolId ?? "");
    const menuItems = Array.isArray(body.menuItems) ? body.menuItems : [];
    const targetPatrol = (meta.patrols ?? []).find((p) => p.id === patrolId);
    if (!targetPatrol) {
      return NextResponse.json({ error: "Patrol not found" }, { status: 404 });
    }

    let isThisPatrolLeader = false;
    if (!canEditByRole && !isSpl && targetPatrol.patrolLeaderId && auth.ctx.user.email) {
      const { data: plRow } = await admin
        .from("outing_participants")
        .select("role, user:users!outing_participants_user_id_fkey(email)")
        .eq("id", targetPatrol.patrolLeaderId)
        .maybeSingle();
      if (plRow) {
        let scoutEmail = "";
        if (plRow.role && String(plRow.role).startsWith("{")) {
          try {
            const parsed = JSON.parse(String(plRow.role)) as { answers?: Record<string, string> };
            scoutEmail = (parsed.answers?.scout_email ?? "").trim().toLowerCase();
          } catch {
            // ignore
          }
        }
        const uObj = plRow.user as unknown as { email?: string } | null;
        const plEmail = scoutEmail || (uObj?.email ?? "").trim().toLowerCase();
        isThisPatrolLeader = plEmail === auth.ctx.user.email.trim().toLowerCase();
      }
    }

    if (!canEditByRole && !isSpl && !isThisPatrolLeader) {
      return NextResponse.json(
        { error: "Forbidden: only the Patrol Leader or outing leaders can update this patrol menu" },
        { status: 403 }
      );
    }

    meta.patrols = (meta.patrols ?? []).map((p) =>
      p.id === patrolId ? { ...p, menuItems } : p
    );

    const { error: menuErr } = await admin
      .from("outings")
      .update({ notes: serializeOutingMeta(meta) })
      .eq("id", outingId);

    if (menuErr) {
      return NextResponse.json({ error: menuErr.message }, { status: 500 });
    }

    return NextResponse.json({ patrols: meta.patrols });
  }

  if (!canEditByRole && !isSpl) {
    return NextResponse.json(
      {
        error:
          "Forbidden: only Scout Leader, assigned SPL, Scoutmaster, Troop Admin, or Super Admin can edit patrol assignments",
      },
      { status: 403 }
    );
  }

  const rawPatrols: PatrolGroup[] = Array.isArray(body.patrols) ? body.patrols : [];
  const patrols: PatrolGroup[] = rawPatrols.map((p) => {
    const memberSet = new Set(p.memberIds ?? []);
    return {
      ...p,
      patrolLeaderId:
        p.patrolLeaderId && memberSet.has(p.patrolLeaderId) ? p.patrolLeaderId : null,
      assistantPatrolLeaderId: null,
    };
  });
  const shouldPublish = Boolean(body.publish);
  meta.patrols = patrols;
  meta.patrolsPublished = shouldPublish;

  const { error: upErr } = await admin
    .from("outings")
    .update({ notes: serializeOutingMeta(meta) })
    .eq("id", outingId);

  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  // Sync patrol_name on outing_participants only when published
  await admin
    .from("outing_participants")
    .update({ patrol_name: null })
    .eq("outing_id", outingId)
    .eq("participant_type", "scout");

  if (shouldPublish) {
    for (const p of patrols) {
      if (p.memberIds.length > 0) {
        await admin
          .from("outing_participants")
          .update({ patrol_name: p.name })
          .in("id", p.memberIds);
      }
    }

    await syncOutingPatrolsNormalized(admin, outingId, patrols);
  } else {
    await syncOutingPatrolsNormalized(admin, outingId, []);
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: shouldPublish ? "outings.patrols.publish" : "outings.patrols.save_draft",
    entityType: "outing",
    entityId: outingId,
    newValues: { patrolCount: patrols.length, published: shouldPublish },
  });

  return NextResponse.json({ patrols, patrolsPublished: shouldPublish });
}
