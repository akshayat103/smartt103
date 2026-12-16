import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { COMMITTEE_AND_UP, hasAnyRole } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const canViewAll = hasAnyRole(auth.ctx.roles, COMMITTEE_AND_UP);

  let query = admin
    .from("donations")
    .select("*")
    .order("donation_date", { ascending: false });

  if (!canViewAll) {
    query = query.eq("donor_user_id", auth.ctx.user.id);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ donations: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ roles: COMMITTEE_AND_UP });
  if (auth.error) return auth.error;

  const body = await request.json();
  const donorName = String(body.donor_name ?? "").trim();
  if (!donorName) {
    return NextResponse.json({ error: "Donor name is required" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("donations")
    .insert({
      donor_user_id: body.donor_user_id ?? null,
      donor_name: donorName,
      donor_email: body.donor_email ?? null,
      donation_type: body.donation_type ?? "monetary",
      amount: body.amount !== undefined ? Number(body.amount) : null,
      item_description: body.item_description ?? null,
      donation_date: body.donation_date ?? new Date().toISOString().slice(0, 10),
      payment_method: body.payment_method ?? null,
      notes: body.notes ?? null,
      recorded_by: auth.ctx.user.id,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "donation.create",
    entityType: "donation",
    entityId: data.id,
    newValues: { donor_name: donorName, amount: data.amount },
  });

  return NextResponse.json({ donation: data }, { status: 201 });
}
