import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, hasAnyRole } from "@/lib/rbac";
import {
  isUserOutingSpl,
  parseOutingMeta,
  parseScoutLeaderNames,
  serializeOutingMeta,
  type PatrolGroup,
} from "@/lib/outing-rsvp";
import { syncOutingPatrolsNormalized } from "@/lib/outing-db-sync";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth({ permission: "outings.view" });
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const admin = createAdminClient();

  const { data: outing, error } = await admin
    .from("outings")
    .select("id, notes, start_date, end_date")
    .eq("id", outingId)
    .single();

  if (error || !outing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const meta = parseOutingMeta(outing.notes);
  const canEditByRole = hasAnyRole(auth.ctx.roles, [
    "super_admin",
    "troop_admin",
    "scoutmaster",
    "scout_leader",
  ]);
  const canViewLeadershipInterest = hasAnyRole(auth.ctx.roles, [
    "super_admin",
    "troop_admin",
    "scoutmaster",
    "quartermaster",
    "scout_leader",
  ]);
  const isSplByMeta = isUserOutingSpl(meta, auth.ctx.user);
  let isSpl = isSplByMeta;
  if (!isSpl && (!auth.ctx.user.view_as_role || auth.ctx.user.view_as_role === "scout_leader")) {
    const splNames = parseScoutLeaderNames(meta.details?.scoutLeader);
    if (splNames.length > 0 && auth.ctx.user.email) {
      const { data: splRows } = await admin
        .from("outing_participants")
        .select("participant_name, role, user:users!outing_participants_user_id_fkey(email)")
        .eq("outing_id", outingId)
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
  const canEditPatrols = canEditByRole || isSpl;

  const { data: participants } = await admin
    .from("outing_participants")
    .select(
      "id, user_id, participant_name, participant_type, patrol_name, role, rsvp_status, user:users!outing_participants_user_id_fkey(email)"
    )
    .eq("outing_id", outingId)
    .eq("rsvp_status", "confirmed")
    .order("participant_name", { ascending: true });

  const splNames = new Set(parseScoutLeaderNames(meta.details?.scoutLeader));
  const splEmailsNorm = new Set(
    (meta.splEmails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean)
  );

  if (meta.splUserIds.length > 0) {
    const { data: splUserRows } = await admin
      .from("users")
      .select("id, email, full_name")
      .in("id", meta.splUserIds);
    for (const u of splUserRows ?? []) {
      if (u.email) splEmailsNorm.add(u.email.trim().toLowerCase());
      if (u.full_name) splNames.add(u.full_name.trim().toLowerCase());
    }
  }

  const currentUserEmail = (auth.ctx.user.email ?? "").trim().toLowerCase();

  const scouts = (participants ?? [])
    .filter((p) => p.participant_type === "scout")
    .map((p) => {
      let leadershipInterest = "";
      let scoutRank = "";
      let scoutEmail = "";
      let dietaryRestrictions = "";
      if (p.role && p.role.startsWith("{")) {
        try {
          const parsed = JSON.parse(p.role) as { answers?: Record<string, string> };
          if (canViewLeadershipInterest) {
            leadershipInterest = parsed.answers?.leadership_role ?? "";
            scoutRank = parsed.answers?.scout_rank ?? "";
          }
          scoutEmail = parsed.answers?.scout_email ?? "";
          dietaryRestrictions = parsed.answers?.dietary_restrictions ?? "";
        } catch {
          // ignore
        }
      }
      const userObj = p.user as unknown as { email?: string } | null;
      const email = scoutEmail || userObj?.email || "";
      return {
        id: p.id,
        name: p.participant_name,
        email,
        patrol_name: p.patrol_name,
        leadership_interest: leadershipInterest,
        scout_rank: scoutRank,
        dietary_restrictions: dietaryRestrictions,
      };
    })
    // Outing-level SPLs do not need to be assigned to any patrol.
    // Match by the scout's own name or email (not registering parent's user_id)
    // so siblings/scouts registered by the same parent are not excluded.
    .filter((s) => {
      const isSplByEmail = Boolean(
        s.email && splEmailsNorm.has(s.email.trim().toLowerCase())
      );
      const isSplByName = splNames.has(s.name.trim().toLowerCase());
      return !isSplByEmail && !isSplByName;
    });

  const adults = (participants ?? [])
    .filter((p) => p.participant_type === "adult")
    .map((p) => {
      let adultEmail = "";
      if (p.role && p.role.startsWith("{")) {
        try {
          const parsed = JSON.parse(p.role) as { answers?: Record<string, string> };
          adultEmail = parsed.answers?.parents_email ?? "";
        } catch {
          // ignore
        }
      }
      const userObj = p.user as unknown as { email?: string } | null;
      return {
        id: p.id,
        name: p.participant_name,
        email: adultEmail || userObj?.email || "",
        patrol_name: "Adults",
        leadership_interest: "",
        scout_rank: "",
        dietary_restrictions: "",
      };
    });

  const nonSplIds = new Set(scouts.map((s) => s.id));
  const adultIds = adults.map((a) => a.id);
  const rawMetaPatrols = meta.patrols ?? [];
  const hasAdultsPatrol = rawMetaPatrols.some(
    (p) => p.id === "patrol-adults" || p.name.trim().toLowerCase() === "adults"
  );
  const patrolsWithAdults = hasAdultsPatrol
    ? rawMetaPatrols
    : [
        ...rawMetaPatrols,
        {
          id: "patrol-adults",
          name: "Adults",
          patrolLeaderId: null,
          assistantPatrolLeaderId: null,
          memberIds: [],
        },
      ];

  const cleanedPatrols = patrolsWithAdults.map((p) => {
    const isAdultsPatrol =
      p.id === "patrol-adults" || p.name.trim().toLowerCase() === "adults";
    if (isAdultsPatrol) {
      return {
        ...p,
        name: "Adults",
        memberIds: adultIds,
        patrolLeaderId: null,
        assistantPatrolLeaderId: null,
      };
    }
    const filteredMembers = p.memberIds.filter((id) => nonSplIds.has(id));
    const memberSet = new Set(filteredMembers);
    return {
      ...p,
      memberIds: filteredMembers,
      patrolLeaderId:
        p.patrolLeaderId && memberSet.has(p.patrolLeaderId) ? p.patrolLeaderId : null,
      assistantPatrolLeaderId: null,
    };
  });

  const anyScoutHasPatrolName = (participants ?? []).some(
    (p) => p.participant_type === "scout" && Boolean(p.patrol_name)
  );
  const patrolsPublished = Boolean(meta.patrolsPublished) || anyScoutHasPatrolName;

  // Determine which scout IDs belong to a patrol where currentUserEmail is the Patrol Leader
  const scoutEmailById = new Map(
    scouts.map((s) => [s.id, s.email.trim().toLowerCase()])
  );
  const myPlPatrolMemberIds = new Set<string>();
  for (const p of cleanedPatrols) {
    if (!p.patrolLeaderId || !currentUserEmail) continue;
    const plEmail = scoutEmailById.get(p.patrolLeaderId) ?? "";
    if (plEmail === currentUserEmail) {
      for (const mid of p.memberIds) myPlPatrolMemberIds.add(mid);
    }
  }

  const scopedScouts = scouts.map((s) => ({
    ...s,
    dietary_restrictions:
      canEditPatrols || myPlPatrolMemberIds.has(s.id) ? s.dietary_restrictions : "",
  }));

  const { data: invRows } = await admin
    .from("inventory_items")
    .select("*")
    .order("name", { ascending: true });

  const inventoryItems = (invRows ?? [])
    .filter(
      (it: { is_archived?: boolean | null; notes?: string | null; available_quantity?: number }) =>
        !it.is_archived &&
        !(it.notes ?? "").includes("[ARCHIVED]") &&
        (it.available_quantity ?? 0) > 0
    )
    .map((it: { id: string; name: string; available_quantity: number; quantity_owned: number }) => ({
      id: it.id,
      name: it.name,
      available_quantity: it.available_quantity,
      quantity_owned: it.quantity_owned,
    }));

  return NextResponse.json({
    scouts: scopedScouts,
    adults,
    patrols: canEditPatrols || patrolsPublished ? cleanedPatrols : [],
    patrolsPublished,
    canEditPatrols,
    currentUserEmail,
    currentUserName: auth.ctx.user.full_name ?? "",
    startDate: outing.start_date ?? "",
    endDate: outing.end_date ?? "",
    inventoryItems,
    rsvpEnabled: meta.rsvpForm.enabled,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id: outingId } = await context.params;
  const admin = createAdminClient();

  const { data: outing } = await admin
    .from("outings")
    .select("id, notes")
    .eq("id", outingId)
    .single();

  if (!outing) {
    return NextResponse.json({ error: "Outing not found" }, { status: 404 });
  }

  const meta = parseOutingMeta(outing.notes);
  const canEditByRole = hasAnyRole(auth.ctx.roles, [
    "super_admin",
    "troop_admin",
    "scoutmaster",
    "scout_leader",
  ]);
  let isSpl = isUserOutingSpl(meta, auth.ctx.user);
  if (!isSpl && (!auth.ctx.user.view_as_role || auth.ctx.user.view_as_role === "scout_leader")) {
    const splNames = parseScoutLeaderNames(meta.details?.scoutLeader);
    if (splNames.length > 0 && auth.ctx.user.email) {
      const { data: splRows } = await admin
        .from("outing_participants")
        .select("participant_name, role, user:users!outing_participants_user_id_fkey(email)")
        .eq("outing_id", outingId)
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
  const body = await request.json();

  // Allow Patrol Leader or patrol members (for their own checkboxes/prices/payments) to save assignments
  if (
    body.action === "update_menu" ||
    body.action === "update_gear" ||
    body.action === "update_food_assignments" ||
    body.action === "update_assignments"
  ) {
    const patrolId = String(body.patrolId ?? "");
    const targetPatrol = (meta.patrols ?? []).find((p) => p.id === patrolId);
    if (!targetPatrol) {
      return NextResponse.json({ error: "Patrol not found" }, { status: 404 });
    }

    let isThisPatrolLeader = false;
    let isThisPatrolMember = false;
    if (!canEditByRole && !isSpl && auth.ctx.user.email) {
      const normEmail = auth.ctx.user.email.trim().toLowerCase();
      if (targetPatrol.memberIds.length > 0) {
        const { data: memRows } = await admin
          .from("outing_participants")
          .select("id, role, user:users!outing_participants_user_id_fkey(email)")
          .in("id", targetPatrol.memberIds);
        for (const r of memRows ?? []) {
          let scoutEmail = "";
          if (r.role && String(r.role).startsWith("{")) {
            try {
              const parsed = JSON.parse(String(r.role)) as { answers?: Record<string, string> };
              scoutEmail = (parsed.answers?.scout_email ?? "").trim().toLowerCase();
            } catch {
              // ignore
            }
          }
          const uObj = r.user as unknown as { email?: string } | null;
          const rowEmail = scoutEmail || (uObj?.email ?? "").trim().toLowerCase();
          if (rowEmail === normEmail) {
            isThisPatrolMember = true;
            if (r.id === targetPatrol.patrolLeaderId) {
              isThisPatrolLeader = true;
            }
          }
        }
      }
    }

    const allowed =
      body.action === "update_assignments"
        ? canEditByRole || isSpl || isThisPatrolLeader || isThisPatrolMember
        : canEditByRole || isSpl || isThisPatrolLeader;

    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden: insufficient permissions to update this patrol" },
        { status: 403 }
      );
    }

    if (body.action === "update_menu") {
      const menuItems = Array.isArray(body.menuItems) ? body.menuItems : [];
      meta.patrols = (meta.patrols ?? []).map((p) =>
        p.id === patrolId ? { ...p, menuItems } : p
      );
    } else if (body.action === "update_gear") {
      const nextGearItems = Array.isArray(body.gearItems) ? body.gearItems : [];
      const prevGearItems = targetPatrol.gearItems ?? [];

      const prevByItem = new Map<string, number>();
      for (const gi of prevGearItems) {
        if (gi.itemId) {
          prevByItem.set(gi.itemId, (prevByItem.get(gi.itemId) ?? 0) + Number(gi.quantity || 0));
        }
      }
      const nextByItem = new Map<string, number>();
      for (const gi of nextGearItems) {
        if (gi.itemId) {
          nextByItem.set(gi.itemId, (nextByItem.get(gi.itemId) ?? 0) + Number(gi.quantity || 0));
        }
      }

      const affectedItemIds = Array.from(
        new Set([...prevByItem.keys(), ...nextByItem.keys()])
      );

      for (const itemId of affectedItemIds) {
        const delta = (nextByItem.get(itemId) ?? 0) - (prevByItem.get(itemId) ?? 0);
        if (delta === 0) continue;
        const { data: invRow } = await admin
          .from("inventory_items")
          .select("id, name, quantity_owned, available_quantity")
          .eq("id", itemId)
          .single();
        if (!invRow) continue;
        if (delta > 0 && (invRow.available_quantity ?? 0) < delta) {
          return NextResponse.json(
            {
              error: `Only ${invRow.available_quantity ?? 0} unit(s) of ${invRow.name} available.`,
            },
            { status: 409 }
          );
        }
        const updatedAvail = Math.max(
          0,
          Math.min(invRow.quantity_owned ?? 0, (invRow.available_quantity ?? 0) - delta)
        );
        await admin
          .from("inventory_items")
          .update({ available_quantity: updatedAvail })
          .eq("id", itemId);
      }

      meta.patrols = (meta.patrols ?? []).map((p) =>
        p.id === patrolId ? { ...p, gearItems: nextGearItems } : p
      );
    } else if (body.action === "update_food_assignments") {
      const foodAssignments = Array.isArray(body.foodAssignments) ? body.foodAssignments : [];
      meta.patrols = (meta.patrols ?? []).map((p) =>
        p.id === patrolId ? { ...p, foodAssignments } : p
      );
    } else {
      const ingredientAssignments = Array.isArray(body.ingredientAssignments)
        ? body.ingredientAssignments
        : targetPatrol.ingredientAssignments ?? [];
      const gearAssignments = Array.isArray(body.gearAssignments)
        ? body.gearAssignments
        : targetPatrol.gearAssignments ?? [];
      const scoutPurchases =
        body.scoutPurchases && typeof body.scoutPurchases === "object"
          ? body.scoutPurchases
          : targetPatrol.scoutPurchases ?? {};
      const paymentSettlements = Array.isArray(body.paymentSettlements)
        ? body.paymentSettlements
        : targetPatrol.paymentSettlements ?? [];
      meta.patrols = (meta.patrols ?? []).map((p) =>
        p.id === patrolId
          ? {
              ...p,
              ingredientAssignments,
              gearAssignments,
              scoutPurchases,
              paymentSettlements,
            }
          : p
      );
    }

    const { error: menuErr } = await admin
      .from("outings")
      .update({ notes: serializeOutingMeta(meta) })
      .eq("id", outingId);

    if (menuErr) {
      return NextResponse.json({ error: menuErr.message }, { status: 500 });
    }

    if (body.action === "update_gear") {
      const { data: invRows } = await admin
        .from("inventory_items")
        .select("*")
        .order("name", { ascending: true });
      const updatedInventory = (invRows ?? [])
        .filter(
          (it: { is_archived?: boolean | null; notes?: string | null; available_quantity?: number }) =>
            !it.is_archived &&
            !(it.notes ?? "").includes("[ARCHIVED]") &&
            (it.available_quantity ?? 0) > 0
        )
        .map((it: { id: string; name: string; available_quantity: number; quantity_owned: number }) => ({
          id: it.id,
          name: it.name,
          available_quantity: it.available_quantity,
          quantity_owned: it.quantity_owned,
        }));
      return NextResponse.json({ patrols: meta.patrols, inventoryItems: updatedInventory });
    }

    return NextResponse.json({ patrols: meta.patrols });
  }

  if (!canEditByRole && !isSpl) {
    return NextResponse.json(
      {
        error:
          "Forbidden: only Scout Leader, assigned SPL, Scoutmaster, Troop Admin, or Super Admin can edit patrol assignments",
      },
      { status: 403 }
    );
  }

  const { data: partRows } = await admin
    .from("outing_participants")
    .select("id, participant_type")
    .eq("outing_id", outingId)
    .eq("rsvp_status", "confirmed");

  const validScoutIds = new Set(
    (partRows ?? []).filter((r) => r.participant_type === "scout").map((r) => r.id)
  );
  const validAdultIds = (partRows ?? [])
    .filter((r) => r.participant_type === "adult")
    .map((r) => r.id);

  const rawPatrols: PatrolGroup[] = Array.isArray(body.patrols) ? body.patrols : [];
  const patrols: PatrolGroup[] = rawPatrols.map((p) => {
    const isAdults =
      p.id === "patrol-adults" || p.name.trim().toLowerCase() === "adults";
    if (isAdults) {
      return {
        ...p,
        name: "Adults",
        memberIds: validAdultIds,
        patrolLeaderId: null,
        assistantPatrolLeaderId: null,
      };
    }
    const scoutOnlyMembers = (p.memberIds ?? []).filter((id) => validScoutIds.has(id));
    const memberSet = new Set(scoutOnlyMembers);
    return {
      ...p,
      memberIds: scoutOnlyMembers,
      patrolLeaderId:
        p.patrolLeaderId && memberSet.has(p.patrolLeaderId) ? p.patrolLeaderId : null,
      assistantPatrolLeaderId: null,
    };
  });
  const shouldPublish = Boolean(body.publish);
  meta.patrols = patrols;
  meta.patrolsPublished = shouldPublish;

  const { error: upErr } = await admin
    .from("outings")
    .update({ notes: serializeOutingMeta(meta) })
    .eq("id", outingId);

  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  // Sync patrol_name on outing_participants only when published
  await admin
    .from("outing_participants")
    .update({ patrol_name: null })
    .eq("outing_id", outingId)
    .eq("participant_type", "scout");

  if (shouldPublish) {
    for (const p of patrols) {
      if (p.memberIds.length > 0) {
        await admin
          .from("outing_participants")
          .update({ patrol_name: p.name })
          .in("id", p.memberIds);
      }
    }

    await syncOutingPatrolsNormalized(admin, outingId, patrols);
  } else {
    await syncOutingPatrolsNormalized(admin, outingId, []);
  }

  await recordAuditLog({
    actorId: auth.ctx.user.id,
    action: shouldPublish ? "outings.patrols.publish" : "outings.patrols.save_draft",
    entityType: "outing",
    entityId: outingId,
    newValues: { patrolCount: patrols.length, published: shouldPublish },
  });

  return NextResponse.json({ patrols, patrolsPublished: shouldPublish });
}
