import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES } from "@/lib/rbac";
import { createNotification, recordAuditLog } from "@/lib/audit";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ roles: LEADERSHIP_ROLES });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await request.json();
  const action = body.action as "approve" | "reject";
  const admin = createAdminClient();

  const { data: sub } = await admin
    .from("purchase_submissions")
    .select("*")
    .eq("id", id)
    .single();

  if (!sub) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }

  if (action === "reject") {
    const { data, error } = await admin
      .from("purchase_submissions")
      .update({
        status: "rejected",
        reviewed_by: auth.ctx.user.id,
        reviewed_at: new Date().toISOString(),
        review_notes: body.review_notes ?? null,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await createNotification({
      userId: sub.submitted_by,
      type: "purchase_rejected",
      title: "Purchase Receipt Needs Attention",
      message: `Your purchase submission for ${sub.item_name} was rejected. ${body.review_notes ?? ""}`,
      link: "/purchases",
    });

    return NextResponse.json({ submission: data });
  }

  if (action === "approve") {
    const convert = body.convert_to_inventory !== false;
    const { data: invId, error } = await admin.rpc(
      "approve_purchase_and_convert",
      {
        p_submission_id: id,
        p_reviewer_id: auth.ctx.user.id,
        p_convert_to_inventory: convert,
        p_category_id: body.category_id ?? null,
      }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await createNotification({
      userId: sub.submitted_by,
      type: "purchase_approved",
      title: "Purchase Receipt Approved",
      message: `Thank you! Your purchase of ${sub.quantity}x ${sub.item_name} has been approved${convert ? " and added to Troop Inventory" : ""}.`,
      link: "/purchases",
    });

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "purchase.approve",
      entityType: "purchase_submission",
      entityId: id,
      newValues: { converted_inventory_item_id: invId },
    });

    return NextResponse.json({ success: true, inventoryItemId: invId });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
