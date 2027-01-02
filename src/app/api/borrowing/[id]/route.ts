import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasAnyRole } from "@/lib/rbac";
import { createNotification, recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await request.json();
  const action = body.action as "approve" | "reject" | "checkout" | "return";
  const admin = createAdminClient();

  const isQuartermaster =
    hasAnyRole(auth.ctx.roles, ["quartermaster"]) ||
    auth.ctx.user.view_as_role === "quartermaster";

  if (!isQuartermaster) {
    return NextResponse.json(
      {
        error: `Forbidden: only the Quartermaster can approve, checkout, or return gear (current roles: ${auth.ctx.roles.join(", ") || "none"})`,
      },
      { status: 403 }
    );
  }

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
      .select("*, item:inventory_items(id, name, quantity_owned, available_quantity)")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: error?.message ?? "Not found" }, { status: 400 });
    }

    // If rejected, restore the reserved quantity back to available_quantity
    const itemInfo = updated.item as {
      id: string;
      name: string;
      quantity_owned: number;
      available_quantity: number;
    } | null;
    if (action === "reject" && updated.direction === "troop_to_user" && itemInfo) {
      const restored = Math.min(
        itemInfo.quantity_owned,
        (itemInfo.available_quantity ?? 0) + updated.quantity
      );
      await admin
        .from("inventory_items")
        .update({ available_quantity: restored })
        .eq("id", itemInfo.id);
    }

    await createNotification({
      userId: updated.requester_id,
      type: `borrowing_${newStatus}`,
      title: `Gear Request ${action === "approve" ? "Approved" : "Rejected"}`,
      message: `Your request for ${updated.quantity}x ${itemInfo?.name ?? "equipment"}${updated.purpose ? ` (${updated.purpose})` : ""} was ${newStatus}.`,
      link: "/outings",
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
    // Restore reserved quantity before RPC so checkout_borrowing_request doesn't double-decrement
    const { data: reqBefore } = await admin
      .from("borrowing_requests")
      .select("id, item_id, quantity, direction, status, item:inventory_items(quantity_owned, available_quantity)")
      .eq("id", id)
      .single();

    if (
      reqBefore &&
      reqBefore.direction === "troop_to_user" &&
      (reqBefore.status === "pending" || reqBefore.status === "approved")
    ) {
      const inv = reqBefore.item as unknown as {
        quantity_owned: number;
        available_quantity: number;
      } | null;
      if (inv) {
        await admin
          .from("inventory_items")
          .update({
            available_quantity: Math.min(
              inv.quantity_owned,
              (inv.available_quantity ?? 0) + reqBefore.quantity
            ),
          })
          .eq("id", reqBefore.item_id);
      }
    }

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
