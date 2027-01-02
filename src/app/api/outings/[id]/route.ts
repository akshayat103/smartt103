import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, COMMITTEE_AND_UP, hasAnyRole } from "@/lib/rbac";
import {
  isUserOutingSpl,
  parseOutingMeta,
  parseScoutLeaderNames,
  serializeOutingMeta,
} from "@/lib/outing-rsvp";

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
        responsible_user:users!outing_inventory_responsible_user_id_fkey(id, full_name, email)
      )`
    )
    .eq("id", id)
    .single();

  if (error || !outing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const meta = parseOutingMeta(outing.notes);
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

  // Resolve requester user details safely even before migration 005 is applied
  const requesterIds = Array.from(
    new Set(
      (outing.equipment ?? [])
        .map((eq: { requested_by?: string | null }) => eq.requested_by)
        .filter((uid: string | null | undefined): uid is string => Boolean(uid))
    )
  );
  const requesterMap = new Map<
    string,
    { id: string; full_name: string; email: string }
  >();
  if (requesterIds.length > 0) {
    const { data: reqUsers } = await admin
      .from("users")
      .select("id, full_name, email")
      .in("id", requesterIds);
    for (const u of reqUsers ?? []) {
      requesterMap.set(u.id, u);
    }
  }
  const enrichedEquipment = (outing.equipment ?? []).map(
    (eq: { requested_by?: string | null }) => ({
      ...eq,
      requester: eq.requested_by ? (requesterMap.get(eq.requested_by) ?? null) : null,
    })
  );

  let splUsers: Array<{ id: string; full_name: string; email: string }> = [];
  if (meta.splUserIds.length > 0) {
    const { data: splData } = await admin
      .from("users")
      .select("id, full_name, email")
      .in("id", meta.splUserIds);
    splUsers = splData ?? [];
  }

  return NextResponse.json({
    outing: {
      ...outing,
      participants: enrichedParticipants,
      equipment: enrichedEquipment,
      details: meta.details,
      rsvp_enabled: meta.rsvpForm.enabled,
      patrols_published: Boolean(meta.patrolsPublished),
      spl_user_ids: meta.splUserIds,
      spl_users: splUsers,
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
  let isSpl = isUserOutingSpl(meta, auth.ctx.user);
  if (!isSpl && (!auth.ctx.user.view_as_role || auth.ctx.user.view_as_role === "scout_leader")) {
    const splNames = parseScoutLeaderNames(meta.details?.scoutLeader);
    if (splNames.length > 0 && auth.ctx.user.email) {
      const { data: splRows } = await admin
        .from("outing_participants")
        .select("participant_name, role, user:users!outing_participants_user_id_fkey(email)")
        .eq("outing_id", id)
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
  const canEdit =
    hasAnyRole(auth.ctx.roles, [...COMMITTEE_AND_UP, "scout_leader"]) || isSpl;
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
  if (typeof body.rsvp_enabled === "boolean") {
    meta.rsvpForm.enabled = body.rsvp_enabled;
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

    // Sync splUserIds & splEmails from the selected Scout Leader(s) in Edit Outing Details
    const splNames = parseScoutLeaderNames(meta.details.scoutLeader);
    if (splNames.length > 0) {
      const { data: scoutParts } = await admin
        .from("outing_participants")
        .select("user_id, participant_name, role, user:users!outing_participants_user_id_fkey(email)")
        .eq("outing_id", id)
        .eq("participant_type", "scout")
        .eq("rsvp_status", "confirmed");

      const nextSplIds = new Set<string>();
      const nextSplEmails = new Set<string>();
      for (const sp of scoutParts ?? []) {
        const pName = (sp.participant_name ?? "").trim().toLowerCase();
        if (!splNames.includes(pName)) continue;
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
        const email = scoutEmail || (uObj?.email ?? "").trim().toLowerCase();
        if (email) nextSplEmails.add(email);
        // Only add user_id if the user's own email matches scoutEmail (avoid granting parent account SPL if sibling registered)
        if (sp.user_id && (!scoutEmail || scoutEmail === (uObj?.email ?? "").trim().toLowerCase())) {
          nextSplIds.add(sp.user_id);
        }
      }
      meta.splUserIds = Array.from(nextSplIds);
      meta.splEmails = Array.from(nextSplEmails);
    } else {
      meta.splUserIds = [];
      meta.splEmails = [];
    }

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

  return NextResponse.json({
    outing: {
      ...data,
      details: meta.details,
      rsvp_enabled: meta.rsvpForm.enabled,
      archived: Boolean(meta.archived),
    },
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({
    roles: ["super_admin", "troop_admin", "scoutmaster"],
  });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("outings")
    .select("id, name")
    .eq("id", id)
    .single();

  if (!existing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const { error } = await admin.from("outings").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
