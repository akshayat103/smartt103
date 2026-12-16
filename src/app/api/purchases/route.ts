import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { purchaseSubmissionSchema } from "@/lib/validation";
import { COMMITTEE_AND_UP, hasAnyRole } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const canViewAll = hasAnyRole(auth.ctx.roles, COMMITTEE_AND_UP);

  let query = admin
    .from("purchase_submissions")
    .select(
      "*, submitter:users!purchase_submissions_submitted_by_fkey(id, full_name, email), receipts:purchase_receipts(*)"
    )
    .order("created_at", { ascending: false });

  if (!canViewAll) {
    query = query.eq("submitted_by", auth.ctx.user.id);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ purchases: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth({ permission: "wishlist.commit" });
  if (auth.error) return auth.error;

  const body = await request.json();
  const parsed = purchaseSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const admin = createAdminClient();

  const { data: submission, error } = await admin
    .from("purchase_submissions")
    .insert({
      wishlist_item_id: input.wishlist_item_id ?? null,
      commitment_id: input.commitment_id ?? null,
      submitted_by: auth.ctx.user.id,
      item_name: input.item_name,
      quantity: input.quantity,
      purchase_amount: input.purchase_amount,
      purchase_date: input.purchase_date,
      vendor: input.vendor ?? null,
      notes: input.notes ?? null,
    })
    .select("*")
    .single();

  if (error || !submission) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to submit purchase" },
      { status: 500 }
    );
  }

  if (Array.isArray(body.receipts) && body.receipts.length > 0) {
    const receiptRows = body.receipts.map(
      (r: { storage_path: string; file_name: string; mime_type: string; file_size: number }) => ({
        purchase_submission_id: submission.id,
        storage_path: r.storage_path,
        file_name: r.file_name,
        mime_type: r.mime_type,
        file_size: r.file_size,
      })
    );
    await admin.from("purchase_receipts").insert(receiptRows);
  }

  if (input.commitment_id) {
    await admin
      .from("wishlist_commitments")
      .update({ status: "purchased" })
      .eq("id", input.commitment_id);
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: "purchase.submit",
    entityType: "purchase_submission",
    entityId: submission.id,
    newValues: { item_name: input.item_name, amount: input.purchase_amount },
  });

  return NextResponse.json({ submission }, { status: 201 });
}
