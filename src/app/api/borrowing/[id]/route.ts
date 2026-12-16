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
  const action = body.action as "approve" | "reject" | "checkout" | "return";
  const admin = createAdminClient();

  if (action === "approve" || action === "reject") {
    const newStatus = action === "approve" ? "approved" : "rejected";
    const { data: updated, error } = await admin
      .from("borrowing_requests")
      .update({
        status: newStatus,
        reviewed_by: auth.ctx.user.id,
        reviewed_at: new Date().toISOString(),
        review_notes: body.review_notes ?? null,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: error?.message ?? "Not found" }, { status: 400 });
    }

    await createNotification({
      userId: updated.requester_id,
      type: `borrowing_${newStatus}`,
      title: `Borrowing Request ${action === "approve" ? "Approved" : "Rejected"}`,
      message: `Your equipment borrowing request was ${newStatus}.`,
      link: "/borrowing",
    });

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: `borrowing.request.${action}`,
      entityType: "borrowing_request",
      entityId: id,
    });

    return NextResponse.json({ request: updated });
  }

  if (action === "checkout") {
    const { data: recordId, error } = await admin.rpc(
      "checkout_borrowing_request",
      {
        p_request_id: id,
        p_actor_id: auth.ctx.user.id,
        p_condition: body.condition ?? "good",
      }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "borrowing.checkout",
      entityType: "borrowing_record",
      entityId: String(recordId),
    });

    return NextResponse.json({ recordId });
  }

  if (action === "return") {
    const { error } = await admin.rpc("return_borrowing_record", {
      p_record_id: id,
      p_actor_id: auth.ctx.user.id,
      p_condition: body.condition ?? "good",
      p_notes: body.notes ?? null,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "borrowing.return",
      entityType: "borrowing_record",
      entityId: id,
      newValues: { condition: body.condition ?? "good" },
    });

    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
