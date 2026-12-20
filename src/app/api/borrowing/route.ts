import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { borrowingRequestSchema } from "@/lib/validation";
import { hasAnyRole, hasPermission, LEADERSHIP_ROLES } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";
import {
  EVENT_LEADER_COOKIE,
  verifyEventLeaderToken,
} from "@/lib/event-leader-auth";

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

  const cookieStore = await cookies();
  const leaderSession = verifyEventLeaderToken(
    cookieStore.get(EVENT_LEADER_COOKIE)?.value
  );
  const canRequest =
    hasPermission(auth.ctx.roles, "borrowing.request") ||
    Boolean(leaderSession);

  if (!canRequest) {
    return NextResponse.json(
      {
        error:
          "Forbidden: Scouts must log into an Event Leader account assigned by the Quartermaster to request gear.",
      },
      { status: 403 }
    );
  }

  const body = await request.json();
  const parsed = borrowingRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (input.expected_return_date < input.checkout_date) {
    return NextResponse.json(
      { error: "Expected return date must be on or after checkout date" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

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
    if ((avail ?? 0) < input.quantity) {
      return NextResponse.json(
        {
          error: `Requested quantity (${input.quantity}) exceeds available (${avail ?? 0}) for those dates.`,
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

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "borrowing.request.create",
    entityType: "borrowing_request",
    entityId: reqRow.id,
    newValues: input,
  });

  return NextResponse.json({ request: reqRow }, { status: 201 });
}
