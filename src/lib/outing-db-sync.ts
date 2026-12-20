import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutingMeta, PatrolGroup } from "./outing-rsvp";

function splitLeaderEntries(raw?: string | null): Array<{ name: string; email: string | null }> {
  if (!raw || raw.trim().toLowerCase() === "tbd") return [];
  const results: Array<{ name: string; email: string | null }> = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || trimmed.toLowerCase() === "tbd") continue;
    const match = trimmed.match(/^(.*?)\s*\(([^)@\s]+@[^)\s]+)\)\s*$/);
    if (match) {
      results.push({ name: match[1].trim(), email: match[2].trim().toLowerCase() });
    } else {
      results.push({ name: trimmed, email: null });
    }
  }
  return results;
}

/**
 * Best-effort sync of OutingMeta into normalized relational columns/tables.
 * Safe to call both before and after running migration 20260101000004.
 */
export async function syncOutingNormalizedData(
  admin: SupabaseClient,
  outingId: string,
  meta: OutingMeta
): Promise<void> {
  try {
    await admin
      .from("outings")
      .update({
        archived: Boolean(meta.archived),
        rsvp_enabled: Boolean(meta.rsvpForm?.enabled),
        rsvp_form: meta.rsvpForm ?? {},
        event_label: meta.details?.eventLabel || null,
        permission_slip_deadline: meta.details?.permissionSlipDeadline || null,
        selected_checklist_items: meta.selectedChecklistItems ?? [],
      })
      .eq("id", outingId);
  } catch {
    // Migration may not be applied yet; ignore
  }

  try {
    const { error: delErr } = await admin
      .from("outing_leaders")
      .delete()
      .eq("outing_id", outingId);
    if (delErr) return;

    const leaderRows: Array<{
      outing_id: string;
      user_id: string | null;
      display_name: string;
      email: string | null;
      leader_role: "spl" | "adult_leader" | "event_leader";
      access_password_hash: string | null;
    }> = [];

    const seenSplKeys = new Set<string>();
    const splEntries = splitLeaderEntries(meta.details?.scoutLeader);
    for (const s of splEntries) {
      const key = s.email || s.name.toLowerCase();
      seenSplKeys.add(key);
      leaderRows.push({
        outing_id: outingId,
        user_id: null,
        display_name: s.name,
        email: s.email,
        leader_role: "spl",
        access_password_hash: null,
      });
    }
    for (const uid of meta.splUserIds ?? []) {
      leaderRows.push({
        outing_id: outingId,
        user_id: uid,
        display_name: uid,
        email: null,
        leader_role: "spl",
        access_password_hash: null,
      });
    }
    for (const em of meta.splEmails ?? []) {
      const norm = em.trim().toLowerCase();
      if (norm && !seenSplKeys.has(norm)) {
        seenSplKeys.add(norm);
        leaderRows.push({
          outing_id: outingId,
          user_id: null,
          display_name: norm,
          email: norm,
          leader_role: "spl",
          access_password_hash: null,
        });
      }
    }

    for (const a of splitLeaderEntries(meta.details?.adultLeader)) {
      leaderRows.push({
        outing_id: outingId,
        user_id: null,
        display_name: a.name,
        email: a.email,
        leader_role: "adult_leader",
        access_password_hash: null,
      });
    }

    for (const ev of meta.eventLeaders ?? []) {
      leaderRows.push({
        outing_id: outingId,
        user_id: null,
        display_name: ev.name,
        email: null,
        leader_role: "event_leader",
        access_password_hash: ev.encryptedPassword || null,
      });
    }

    if (leaderRows.length > 0) {
      await admin.from("outing_leaders").insert(leaderRows);
    }
  } catch {
    // Migration may not be applied yet; ignore
  }
}

export async function syncOutingPatrolsNormalized(
  admin: SupabaseClient,
  outingId: string,
  patrols: PatrolGroup[]
): Promise<void> {
  try {
    const { error: delMemErr } = await admin
      .from("outing_patrol_members")
      .delete()
      .eq("outing_id", outingId);
    if (delMemErr) return;

    await admin.from("outing_patrols").delete().eq("outing_id", outingId);

    for (let idx = 0; idx < patrols.length; idx++) {
      const p = patrols[idx];
      const { data: insertedPatrol, error: pErr } = await admin
        .from("outing_patrols")
        .insert({
          outing_id: outingId,
          name: p.name,
          sort_order: idx,
        })
        .select("id")
        .single();

      if (pErr || !insertedPatrol) continue;

      const memberRows = p.memberIds.map((pid) => {
        let role: "member" | "pl" | "apl" = "member";
        if (p.patrolLeaderId === pid) role = "pl";
        else if (p.assistantPatrolLeaderId === pid) role = "apl";
        return {
          outing_id: outingId,
          patrol_id: insertedPatrol.id,
          participant_id: pid,
          role,
        };
      });

      if (memberRows.length > 0) {
        await admin.from("outing_patrol_members").insert(memberRows);
      }
    }
  } catch {
    // Migration may not be applied yet; ignore
  }
}

export async function syncParticipantNormalizedData(
  admin: SupabaseClient,
  participantId: string,
  registeredByUserId: string,
  participantType: "scout" | "adult",
  answers: Record<string, unknown>
): Promise<void> {
  try {
    const rawEmail = String(
      answers?.scout_email || answers?.parents_email || ""
    )
      .trim()
      .toLowerCase();

    await admin
      .from("outing_participants")
      .update({
        registered_by_user_id: registeredByUserId,
        participant_email: rawEmail || null,
        rsvp_answers: answers ?? {},
      })
      .eq("id", participantId);

    if (participantType === "scout" && rawEmail) {
      const { data: scoutUser } = await admin
        .from("users")
        .select("id")
        .ilike("email", rawEmail)
        .maybeSingle();

      if (scoutUser?.id && scoutUser.id !== registeredByUserId) {
        await admin
          .from("parent_scout_links")
          .upsert(
            {
              parent_user_id: registeredByUserId,
              scout_user_id: scoutUser.id,
              relationship: "parent",
            },
            { onConflict: "parent_user_id,scout_user_id" }
          );
      }
    }
  } catch {
    // Migration may not be applied yet; ignore
  }
}

export async function syncTransactionOutingAndPhoto(
  admin: SupabaseClient,
  itemId: string,
  unitId: string | null,
  outingId: string,
  photoUrl?: string | null
): Promise<void> {
  try {
    let query = admin
      .from("inventory_transactions")
      .select("id")
      .eq("item_id", itemId)
      .order("created_at", { ascending: false })
      .limit(1);

    if (unitId) {
      query = query.eq("unit_id", unitId);
    }

    const { data: latestTx } = await query.maybeSingle();
    if (latestTx?.id) {
      await admin
        .from("inventory_transactions")
        .update({
          outing_id: outingId,
          ...(photoUrl ? { photo_url: photoUrl } : {}),
        })
        .eq("id", latestTx.id);
    }
  } catch {
    // Migration may not be applied yet; ignore
  }
}
