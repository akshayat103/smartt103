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
        access_password_hash: ev.passwordHash || null,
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
