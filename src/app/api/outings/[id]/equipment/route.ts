import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEADERSHIP_ROLES, hasAnyRole } from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";
import { isUserOutingSpl, parseOutingMeta } from "@/lib/outing-rsvp";
import { syncTransactionOutingAndPhoto } from "@/lib/outing-db-sync";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const body = await request.json();
  const action = body.action as "assign" | "checkout" | "return";
  const admin = createAdminClient();

  const isLeaderRole = hasAnyRole(auth.ctx.roles, LEADERSHIP_ROLES);

  if (action === "assign") {
    if (!isLeaderRole) {
      const { data: outingRow } = await admin
        .from("outings")
        .select("notes")
        .eq("id", outingId)
        .single();
      const meta = parseOutingMeta(outingRow?.notes ?? null);
      const isSpl = isUserOutingSpl(meta, auth.ctx.user);

      let isPatrolLeader = false;
      const plParticipantIds = (meta.patrols ?? [])
        .map((p) => p.patrolLeaderId)
        .filter((pid): pid is string => Boolean(pid));

      if (!isSpl && plParticipantIds.length > 0) {
        const { data: plRows } = await admin
          .from("outing_participants")
          .select("id, participant_name, role, user:users!outing_participants_user_id_fkey(email)")
          .in("id", plParticipantIds);

        const userEmail = auth.ctx.user.email.trim().toLowerCase();
        const userName = auth.ctx.user.full_name.trim().toLowerCase();
        isPatrolLeader = (plRows ?? []).some((r) => {
          let scoutEmail = "";
          if (r.role && String(r.role).startsWith("{")) {
            try {
              const parsed = JSON.parse(String(r.role)) as { answers?: Record<string, string> };
              scoutEmail = (parsed.answers?.scout_email ?? "").trim().toLowerCase();
            } catch {
              // ignore
            }
          }
          const uEmail = ((r.user as { email?: string } | null)?.email ?? "").trim().toLowerCase();
          const emailMatch = Boolean((scoutEmail || uEmail) && (scoutEmail === userEmail || uEmail === userEmail));
          const nameMatch = r.participant_name.trim().toLowerCase() === userName;
          return emailMatch || nameMatch;
        });
      }

      if (!isSpl && !isPatrolLeader) {
        return NextResponse.json(
          { error: "Forbidden: only Leaders, SPL, or Patrol Leaders of this outing can request equipment" },
          { status: 403 }
        );
      }
    }

    const { data, error } = await admin.rpc("assign_outing_equipment", {
      p_outing_id: outingId,
      p_item_id: body.item_id,
      p_unit_id: body.unit_id ?? null,
      p_quantity: Number(body.quantity ?? 1),
      p_actor_id: auth.ctx.user.id,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const patrolLabel = String(body.patrol_name || "Troop").trim() || "Troop";
    try {
      await admin
        .from("outing_inventory")
        .update({
          notes: patrolLabel,
          requested_by: auth.ctx.user.id,
          requested_at: new Date().toISOString(),
        })
        .eq("id", String(data));
    } catch {
      await admin
        .from("outing_inventory")
        .update({ notes: patrolLabel })
        .eq("id", String(data));
    }

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "outing.equipment.assign",
      entityType: "outing_inventory",
      entityId: String(data),
      newValues: { ...body, patrol_name: patrolLabel },
    });
    return NextResponse.json({ outingInventoryId: data }, { status: 201 });
  }

  if (action === "checkout" && !isLeaderRole) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (
    action === "return" &&
    !isLeaderRole &&
    !hasAnyRole(auth.ctx.roles, ["scout_leader"])
  ) {
    const { data: outingRow } = await admin
      .from("outings")
      .select("notes")
      .eq("id", outingId)
      .single();
    const meta = parseOutingMeta(outingRow?.notes ?? null);
    if (!isUserOutingSpl(meta, auth.ctx.user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  if (action === "checkout") {
    const { error } = await admin.rpc("checkout_outing_equipment", {
      p_outing_inventory_id: body.outing_inventory_id,
      p_actor_id: auth.ctx.user.id,
      p_responsible_user_id: body.responsible_user_id ?? auth.ctx.user.id,
      p_condition: body.condition ?? "good",
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const rawLabel = String(body.unit_label ?? "").trim();
    let resolvedUnitId: string | null = body.unit_id ? String(body.unit_id) : null;

    const { data: oiRow } = await admin
      .from("outing_inventory")
      .select("item_id, unit_id")
      .eq("id", body.outing_inventory_id)
      .single();

    if (oiRow?.item_id) {
      if (resolvedUnitId) {
        await admin
          .from("inventory_item_units")
          .update({ status: "checked_out" })
          .eq("id", resolvedUnitId);
        await admin
          .from("outing_inventory")
          .update({ unit_id: resolvedUnitId })
          .eq("id", body.outing_inventory_id);
      } else if (rawLabel) {
        const { data: existingUnit } = await admin
          .from("inventory_item_units")
          .select("id")
          .eq("item_id", oiRow.item_id)
          .ilike("unit_label", rawLabel)
          .maybeSingle();

        if (existingUnit?.id) {
          resolvedUnitId = existingUnit.id;
          await admin
            .from("inventory_item_units")
            .update({ status: "checked_out" })
            .eq("id", resolvedUnitId);
        } else {
          const { data: newUnit } = await admin
            .from("inventory_item_units")
            .insert({
              item_id: oiRow.item_id,
              unit_label: rawLabel,
              condition: body.condition ?? "good",
              status: "checked_out",
            })
            .select("id")
            .single();
          if (newUnit?.id) {
            resolvedUnitId = newUnit.id;
          }
        }

        if (resolvedUnitId) {
          await admin
            .from("outing_inventory")
            .update({ unit_id: resolvedUnitId })
            .eq("id", body.outing_inventory_id);
        }
      }

      await syncTransactionOutingAndPhoto(
        admin,
        oiRow.item_id,
        resolvedUnitId ?? oiRow.unit_id ?? null,
        outingId,
        null
      );
    }

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "outing.equipment.checkout",
      entityType: "outing_inventory",
      entityId: body.outing_inventory_id,
      newValues: {
        condition: body.condition ?? "good",
        unit_id: resolvedUnitId,
        unit_label: rawLabel || null,
      },
    });
    return NextResponse.json({ success: true });
  }

  if (action === "return") {
    const { error } = await admin.rpc("return_outing_equipment", {
      p_outing_inventory_id: body.outing_inventory_id,
      p_actor_id: auth.ctx.user.id,
      p_returned_qty: Number(body.returned_qty ?? 0),
      p_damaged_qty: Number(body.damaged_qty ?? 0),
      p_missing_qty: Number(body.missing_qty ?? 0),
      p_condition: body.condition ?? "good",
      p_notes: body.notes ?? null,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (body.photo_url || Number(body.damaged_qty ?? 0) > 0 || body.condition === "needs_repair" || body.condition === "damaged") {
      const { data: oi } = await admin
        .from("outing_inventory")
        .select("item_id, unit_id")
        .eq("id", body.outing_inventory_id)
        .single();

      if (oi?.item_id) {
        await syncTransactionOutingAndPhoto(
          admin,
          oi.item_id,
          oi.unit_id ?? null,
          outingId,
          body.photo_url ? String(body.photo_url) : null
        );

        const photos = body.photo_url ? [String(body.photo_url)] : [];
        await admin.from("equipment_inspections").insert({
          item_id: oi.item_id,
          unit_id: oi.unit_id ?? null,
          outing_id: outingId,
          inspector_id: auth.ctx.user.id,
          inspection_type: "return",
          condition: body.condition ?? "good",
          notes: body.notes ?? null,
          photos,
        });

        if (Number(body.damaged_qty ?? 0) > 0 || body.condition === "needs_repair" || body.condition === "damaged") {
          await admin.from("damage_reports").insert({
            item_id: oi.item_id,
            unit_id: oi.unit_id ?? null,
            outing_id: outingId,
            reported_by: auth.ctx.user.id,
            severity: body.condition === "damaged" ? "major" : "moderate",
            description: body.notes || `Returned in ${body.condition} condition`,
            photos,
          });
        }
      }
    }

    await recordAuditLog({
      actorId: auth.ctx.user.id,
      action: "outing.equipment.return",
      entityType: "outing_inventory",
      entityId: body.outing_inventory_id,
      newValues: body,
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
