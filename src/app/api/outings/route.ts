import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { outingSchema } from "@/lib/validation";
import { ADMIN_ROLES, LEADERSHIP_ROLES, hasAnyRole } from "@/lib/rbac";
import { parseOutingMeta, serializeOutingMeta, DEFAULT_RSVP_FIELDS } from "@/lib/outing-rsvp";
import { recordAuditLog } from "@/lib/audit";
import type { RoleName } from "@/lib/types";

const OUTING_LEADER_ROLES: RoleName[] = ["super_admin", "troop_admin", "scoutmaster"];

export async function GET() {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const isAdmin = hasAnyRole(auth.ctx.roles, OUTING_LEADER_ROLES) || hasAnyRole(auth.ctx.roles, ADMIN_ROLES);
  const canManageEquipment = hasAnyRole(auth.ctx.roles, LEADERSHIP_ROLES);
  const admin = createAdminClient();
  const [{ data, error }, splRes, pendingReqRes] = await Promise.all([
    admin
      .from("outings")
      .select(
        "*, organizer:users!outings_organizer_id_fkey(id, full_name, email, dashboard_preferences), outing_inventory(id, required_quantity, assigned_quantity, checked_out_quantity, returned_quantity, status, item:inventory_items(id, name, available_quantity))"
      )
      .order("start_date", { ascending: true }),
    isAdmin
      ? admin
          .from("users")
          .select("id, full_name, email")
          .eq("status", "active")
          .order("full_name", { ascending: true })
      : Promise.resolve({ data: [] }),
    canManageEquipment
      ? admin
          .from("borrowing_requests")
          .select("id, purpose, status")
          .in("status", ["pending", "approved"])
      : Promise.resolve({ data: [] }),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const pendingBorrowReqs = (pendingReqRes.data ?? []) as Array<{
    id: string;
    purpose: string | null;
    status: string;
  }>;

  const enriched = (data ?? []).map((o) => {
    const meta = parseOutingMeta(o.notes);
    const invReqCount = Array.isArray(o.outing_inventory)
      ? o.outing_inventory.filter(
          (eq: { status?: string; checked_out_quantity?: number }) =>
            eq.status === "requested" ||
            (eq.status === "assigned" && (eq.checked_out_quantity ?? 0) === 0)
        ).length
      : 0;
    const normName = o.name.trim().toLowerCase();
    const borrowReqCount = pendingBorrowReqs.filter((r) => {
      const p = (r.purpose ?? "").trim().toLowerCase();
      return p === normName || p === `outing: ${normName}`;
    }).length;
    return {
      ...o,
      rsvp_enabled: meta.rsvpForm.enabled,
      spl_user_ids: meta.splUserIds,
      archived: Boolean(meta.archived),
      pending_gear_requests_count: invReqCount + borrowReqCount,
    };
  });

  return NextResponse.json({
    outings: enriched,
    isAdmin,
    canManageEquipment,
    splCandidates: splRes.data ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: OUTING_LEADER_ROLES });
  if (auth.error) return auth.error;

  const body = await request.json();
  const parsed = outingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (input.end_date < input.start_date) {
    return NextResponse.json(
      { error: "End date must be on or after start date" },
      { status: 400 }
    );
  }

  const isAdmin = hasAnyRole(auth.ctx.roles, OUTING_LEADER_ROLES);
  const splUserIds =
    isAdmin && Array.isArray(body.spl_user_ids)
      ? body.spl_user_ids.map(String)
      : [];

  const deadline = String(body.details?.permissionSlipDeadline ?? "").trim();
  if (!deadline) {
    return NextResponse.json(
      { error: "Interest form deadline is required when creating an event." },
      { status: 400 }
    );
  }

  const serializedNotes = serializeOutingMeta({
    plainNotes: input.notes ?? "",
    splUserIds,
    rsvpForm: {
      enabled: Boolean(body.rsvp_enabled),
      title: `${input.name} RSVP`,
      instructions: "Please complete this RSVP form if you plan to attend.",
      fields: DEFAULT_RSVP_FIELDS,
    },
    details: {
      scoutLeader: String(body.details?.scoutLeader ?? "TBD"),
      adultLeader: String(body.details?.adultLeader ?? "TBD"),
      eventLabel: String(body.details?.eventLabel ?? ""),
      permissionSlipDeadline: deadline,
      summary: String(body.details?.summary ?? input.description ?? ""),
    },
    patrols: [
      {
        id: "patrol-adults",
        name: "Adults",
        patrolLeaderId: null,
        assistantPatrolLeaderId: null,
        memberIds: [],
      },
    ],
  });

  const admin = createAdminClient();
  const { data: outing, error } = await admin
    .from("outings")
    .insert({
      ...input,
      notes: serializedNotes,
      organizer_id: auth.ctx.user.id,
      created_by: auth.ctx.user.id,
    })
    .select("*")
    .single();

  if (error || !outing) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create outing" },
      { status: 500 }
    );
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "outing.create",
    entityType: "outing",
    entityId: outing.id,
    newValues: { name: outing.name, start_date: outing.start_date },
  });

  return NextResponse.json({ outing }, { status: 201 });
}
