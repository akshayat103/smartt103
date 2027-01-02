import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { borrowingRequestSchema } from "@/lib/validation";
import { hasAnyRole, hasPermission, LEADERSHIP_ROLES } from "@/lib/rbac";
import { isUserOutingSpl, parseOutingMeta, parseScoutLeaderNames } from "@/lib/outing-rsvp";
import { createNotification, recordAuditLog } from "@/lib/audit";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const isLeader = hasAnyRole(auth.ctx.roles, LEADERSHIP_ROLES);

  let reqQuery = admin
    .from("borrowing_requests")
    .select(
      "*, requester:users!borrowing_requests_requester_id_fkey(id, full_name, email, dashboard_preferences), item:inventory_items(id, name, available_quantity)"
    )
    .order("created_at", { ascending: false });

  let recQuery = admin
    .from("borrowing_records")
    .select(
      "*, item:inventory_items(id, name, storage_location), unit:inventory_item_units(id, unit_label)"
    )
    .order("checkout_date", { ascending: false });

  if (!isLeader) {
    reqQuery = reqQuery.eq("requester_id", auth.ctx.user.id);
    recQuery = recQuery.eq("borrower_id", auth.ctx.user.id);
  }

  const [{ data: requests }, { data: records }] = await Promise.all([
    reqQuery,
    recQuery,
  ]);

  return NextResponse.json({
    requests: requests ?? [],
    records: records ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const body = await request.json();
  const parsed = borrowingRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const admin = createAdminClient();

  if (!hasPermission(auth.ctx.roles, "borrowing.request")) {
    const rawPurpose = (input.purpose ?? "").trim();
    const outingName = rawPurpose.startsWith("Outing:")
      ? rawPurpose.slice("Outing:".length).trim()
      : rawPurpose;
    let isSplForOuting = false;
    if (outingName) {
      const { data: outingRow } = await admin
        .from("outings")
        .select("id, notes")
        .ilike("name", outingName)
        .limit(1)
        .maybeSingle();
      if (outingRow) {
        const meta = parseOutingMeta(outingRow.notes);
        isSplForOuting = isUserOutingSpl(meta, auth.ctx.user);
        if (!isSplForOuting && auth.ctx.user.email) {
          const splNames = parseScoutLeaderNames(meta.details?.scoutLeader);
          if (splNames.length > 0) {
            const { data: splRows } = await admin
              .from("outing_participants")
              .select("participant_name, role, user:users!outing_participants_user_id_fkey(email)")
              .eq("outing_id", outingRow.id)
              .eq("participant_type", "scout")
              .eq("rsvp_status", "confirmed");
            const normUserEmail = auth.ctx.user.email.trim().toLowerCase();
            isSplForOuting = (splRows ?? []).some((sp) => {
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
      }
    }
    if (!isSplForOuting) {
      return NextResponse.json(
        { error: "Forbidden: missing permission borrowing.request" },
        { status: 403 }
      );
    }
  }
  if (input.expected_return_date < input.checkout_date) {
    return NextResponse.json(
      { error: "Expected return date must be on or after checkout date" },
      { status: 400 }
    );
  }

  const { data: targetItem } = await admin
    .from("inventory_items")
    .select("*")
    .eq("id", input.item_id)
    .single();

  if (
    !targetItem ||
    (targetItem as { is_archived?: boolean | null }).is_archived ||
    (targetItem.notes ?? "").includes("[ARCHIVED]")
  ) {
    return NextResponse.json(
      { error: "This equipment is archived and cannot be requested." },
      { status: 400 }
    );
  }

  if (input.direction === "troop_to_user") {
    const { data: avail, error: availErr } = await admin.rpc(
      "check_equipment_availability",
      {
        p_item_id: input.item_id,
        p_unit_id: input.unit_id ?? null,
        p_start_date: input.checkout_date,
        p_end_date: input.expected_return_date,
      }
    );

    if (availErr) {
      return NextResponse.json({ error: availErr.message }, { status: 400 });
    }
    if ((avail ?? 0) < input.quantity || (targetItem.available_quantity ?? 0) < input.quantity) {
      const effectiveAvail = Math.min(avail ?? 0, targetItem.available_quantity ?? 0);
      return NextResponse.json(
        {
          error: `Requested quantity (${input.quantity}) exceeds available (${effectiveAvail}) for those dates.`,
        },
        { status: 409 }
      );
    }
  }

  const { data: reqRow, error } = await admin
    .from("borrowing_requests")
    .insert({
      requester_id: auth.ctx.user.id,
      item_id: input.item_id,
      unit_id: input.unit_id ?? null,
      quantity: input.quantity,
      direction: input.direction,
      lender_name: input.lender_name ?? null,
      checkout_date: input.checkout_date,
      expected_return_date: input.expected_return_date,
      purpose: input.purpose ?? null,
    })
    .select("*")
    .single();

  if (error || !reqRow) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to submit request" },
      { status: 500 }
    );
  }

  // Reserve requested quantity immediately so available = total - requested
  if (input.direction === "troop_to_user") {
    const nextAvail = Math.max(0, (targetItem.available_quantity ?? 0) - input.quantity);
    await admin
      .from("inventory_items")
      .update({ available_quantity: nextAvail })
      .eq("id", input.item_id);
  }

  // Notify Quartermasters (and Scoutmaster/Admins) of the new gear request
  const { data: qmRoles } = await admin
    .from("user_roles")
    .select("user_id, role:roles!inner(name)")
    .in("role.name", ["quartermaster", "super_admin", "troop_admin", "scoutmaster"]);

  const recipientIds = Array.from(
    new Set(
      (qmRoles ?? [])
        .map((r: { user_id: string }) => r.user_id)
        .filter((uid) => uid && uid !== auth.ctx.user.id)
    )
  );
  for (const recipientId of recipientIds) {
    await createNotification({
      userId: recipientId,
      type: "borrowing_request",
      title: "New Gear Request",
      message: `${auth.ctx.user.full_name} requested ${input.quantity}x ${targetItem.name}${input.purpose ? ` (${input.purpose})` : ""}.`,
      link: "/outings",
    });
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "borrowing.request.create",
    entityType: "borrowing_request",
    entityId: reqRow.id,
    newValues: input,
  });

  return NextResponse.json({ request: reqRow }, { status: 201 });
}
