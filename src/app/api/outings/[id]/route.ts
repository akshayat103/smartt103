import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, COMMITTEE_AND_UP, hasAnyRole } from "@/lib/rbac";
import { isUserOutingSpl, parseOutingMeta, serializeOutingMeta } from "@/lib/outing-rsvp";
import { syncOutingNormalizedData } from "@/lib/outing-db-sync";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: outing, error } = await admin
    .from("outings")
    .select(
      `*,
      organizer:users!outings_organizer_id_fkey(id, full_name, email),
      participants:outing_participants(*, user:users!outing_participants_user_id_fkey(id, full_name, email)),
      equipment:outing_inventory(
        *,
        item:inventory_items(id, name, brand, model, quantity_owned, available_quantity, storage_location),
        unit:inventory_item_units(id, unit_label, condition, status),
        responsible_user:users!outing_inventory_responsible_user_id_fkey(id, full_name, email),
        requester:users!outing_inventory_requested_by_fkey(id, full_name, email)
      )`
    )
    .eq("id", id)
    .single();

  if (error || !outing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const meta = parseOutingMeta(outing.notes);

  // Resolve emails for SPL and Adult Leader names so all viewers see Name + Email
  const leaderEmails: Record<string, string> = {};
  const leaderRawNames = [
    ...(meta.details?.scoutLeader ?? "").split(","),
    ...(meta.details?.adultLeader ?? "").split(","),
  ]
    .map((s) => s.replace(/\s*\([^)]*\)\s*$/, "").trim())
    .filter((s) => s.length > 0 && s.toLowerCase() !== "tbd");

  if (leaderRawNames.length > 0) {
    const { data: userRows } = await admin
      .from("users")
      .select("full_name, email")
      .eq("status", "active");
    for (const u of userRows ?? []) {
      if (u.full_name && u.email) {
        leaderEmails[u.full_name.trim().toLowerCase()] = u.email.trim();
      }
    }
    for (const part of outing.participants ?? []) {
      let pEmail = (part.user as { email?: string } | null)?.email || "";
      if (part.role && String(part.role).startsWith("{")) {
        try {
          const parsed = JSON.parse(String(part.role)) as {
            answers?: Record<string, string>;
          };
          pEmail =
            parsed.answers?.scout_email || parsed.answers?.parents_email || pEmail;
        } catch {
          // ignore
        }
      }
      if (
        part.participant_name &&
        pEmail &&
        !leaderEmails[String(part.participant_name).trim().toLowerCase()]
      ) {
        leaderEmails[String(part.participant_name).trim().toLowerCase()] =
          pEmail.trim();
      }
    }
  }

  const patrolByMemberId = new Map<string, string>();
  for (const p of meta.patrols ?? []) {
    for (const mid of p.memberIds ?? []) {
      patrolByMemberId.set(mid, p.name);
    }
  }
  const enrichedParticipants = (outing.participants ?? []).map(
    (part: { id: string; patrol_name: string | null }) => ({
      ...part,
      patrol_name: patrolByMemberId.get(part.id) ?? part.patrol_name ?? null,
    })
  );

  return NextResponse.json({
    outing: {
      ...outing,
      participants: enrichedParticipants,
      details: meta.details,
      leader_emails: leaderEmails,
      rsvp_enabled: meta.rsvpForm.enabled,
      spl_user_ids: meta.splUserIds,
      spl_emails: meta.splEmails ?? [],
      patrols: meta.patrols ?? [],
      selected_checklist_items: meta.selectedChecklistItems ?? [],
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await request.json();
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("outings")
    .select("*")
    .eq("id", id)
    .single();
  if (!existing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const meta = parseOutingMeta(existing.notes);
  const canEdit =
    hasAnyRole(auth.ctx.roles, COMMITTEE_AND_UP) ||
    isUserOutingSpl(meta, auth.ctx.user);
  if (!canEdit) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let metaChanged = false;
  if (Array.isArray(body.selected_checklist_items)) {
    meta.selectedChecklistItems = body.selected_checklist_items.map((x: unknown) =>
      String(x)
    );
    metaChanged = true;
  }

  const allowed: Record<string, unknown> = {};
  for (const key of [
    "name",
    "outing_type",
    "description",
    "start_date",
    "end_date",
    "location",
    "status",
  ]) {
    if (key in body) allowed[key] = body[key];
  }

  if (typeof body.archived === "boolean") {
    meta.archived = body.archived;
    metaChanged = true;
  }
  if (Array.isArray(body.spl_user_ids) && hasAnyRole(auth.ctx.roles, ADMIN_ROLES)) {
    meta.splUserIds = body.spl_user_ids.map(String);
    metaChanged = true;
  }

  if (body.details) {
    meta.details = {
      scoutLeader: String(body.details.scoutLeader ?? meta.details.scoutLeader ?? "TBD"),
      adultLeader: String(body.details.adultLeader ?? meta.details.adultLeader ?? "TBD"),
      eventLabel: String(body.details.eventLabel ?? meta.details.eventLabel ?? ""),
      permissionSlipDeadline: String(
        body.details.permissionSlipDeadline ?? meta.details.permissionSlipDeadline ?? ""
      ),
      summary: String(body.details.summary ?? meta.details.summary ?? ""),
      locationAddress: String(
        body.details.locationAddress ?? meta.details.locationAddress ?? ""
      ),
      googleMapsUrl: String(
        body.details.googleMapsUrl ?? meta.details.googleMapsUrl ?? ""
      ),
    };
    metaChanged = true;
  }

  if (metaChanged) {
    allowed.notes = serializeOutingMeta(meta);
  }

  const { data, error } = await admin
    .from("outings")
    .update(allowed)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (metaChanged) {
    await syncOutingNormalizedData(admin, id, meta);
  }

  return NextResponse.json({
    outing: {
      ...data,
      details: meta.details,
      rsvp_enabled: meta.rsvpForm.enabled,
      archived: Boolean(meta.archived),
    },
  });
}
