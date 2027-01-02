import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasAnyRole } from "@/lib/rbac";
import { ALL_NEW_HIRE_STEP_IDS } from "@/lib/new-hire-checklist";

export const dynamic = "force-dynamic";

const REVIEWER_ROLES = ["super_admin", "troop_admin", "scoutmaster"] as const;

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const isFreshmanView =
    auth.ctx.user.view_as_role === "freshman" ||
    (auth.ctx.roles.length > 0 && auth.ctx.roles.every((r) => r === "freshman"));

  const canReviewNewHires =
    !isFreshmanView &&
    hasAnyRole(auth.ctx.roles, [...REVIEWER_ROLES]);

  const admin = createAdminClient();
  const prefs = (auth.ctx.user.dashboard_preferences ?? {}) as Record<string, unknown>;
  const progress = (prefs.new_hire_progress ?? {}) as {
    completedIds?: string[];
    driveLink?: string;
    scoutName?: string;
    scoutEmail?: string;
    adultBsaId?: string;
    scoutBsaId?: string;
    updatedAt?: string;
  };

  let newHires: Array<{
    id: string;
    full_name: string;
    email: string;
    status: string;
    completedIds: string[];
    driveLink: string;
    scoutName: string;
    scoutEmail: string;
    adultBsaId: string;
    scoutBsaId: string;
    updatedAt: string | null;
  }> = [];

  if (canReviewNewHires) {
    const { data: roleRows } = await admin
      .from("user_roles")
      .select("user_id, role:roles!inner(name)")
      .eq("role.name", "freshman");

    const freshmanIds = Array.from(
      new Set((roleRows ?? []).map((r: { user_id: string }) => r.user_id).filter(Boolean))
    );

    if (freshmanIds.length > 0) {
      const { data: userRows } = await admin
        .from("users")
        .select("id, full_name, email, status, dashboard_preferences")
        .in("id", freshmanIds)
        .order("full_name", { ascending: true });

      newHires = (userRows ?? []).map((u) => {
        const uPrefs = (u.dashboard_preferences ?? {}) as Record<string, unknown>;
        const uProg = (uPrefs.new_hire_progress ?? {}) as {
          completedIds?: string[];
          driveLink?: string;
          scoutName?: string;
          scoutEmail?: string;
          adultBsaId?: string;
          scoutBsaId?: string;
          updatedAt?: string;
        };
        return {
          id: u.id,
          full_name: u.full_name,
          email: u.email,
          status: u.status,
          completedIds: Array.isArray(uProg.completedIds) ? uProg.completedIds : [],
          driveLink: typeof uProg.driveLink === "string" ? uProg.driveLink : "",
          scoutName: typeof uProg.scoutName === "string" ? uProg.scoutName : "",
          scoutEmail: typeof uProg.scoutEmail === "string" ? uProg.scoutEmail : "",
          adultBsaId: typeof uProg.adultBsaId === "string" ? uProg.adultBsaId : "",
          scoutBsaId: typeof uProg.scoutBsaId === "string" ? uProg.scoutBsaId : "",
          updatedAt: uProg.updatedAt ?? null,
        };
      });
    }
  }

  return NextResponse.json({
    completedIds: Array.isArray(progress.completedIds) ? progress.completedIds : [],
    driveLink: typeof progress.driveLink === "string" ? progress.driveLink : "",
    scoutName: typeof progress.scoutName === "string" ? progress.scoutName : "",
    scoutEmail: typeof progress.scoutEmail === "string" ? progress.scoutEmail : "",
    adultBsaId: typeof progress.adultBsaId === "string" ? progress.adultBsaId : "",
    scoutBsaId: typeof progress.scoutBsaId === "string" ? progress.scoutBsaId : "",
    updatedAt: progress.updatedAt ?? null,
    canReviewNewHires,
    isFreshmanView,
    newHires,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const body = await request.json();
  const validSet = new Set(ALL_NEW_HIRE_STEP_IDS);
  const completedIds: string[] = Array.isArray(body.completedIds)
    ? Array.from(new Set(body.completedIds.map(String).filter((id: string) => validSet.has(id))))
    : [];

  const admin = createAdminClient();
  const { data: current } = await admin
    .from("users")
    .select("dashboard_preferences")
    .eq("id", auth.ctx.user.id)
    .single();

  const existingPrefs = ((current?.dashboard_preferences ?? {}) as Record<string, unknown>) || {};
  const prevProg = (existingPrefs.new_hire_progress ?? {}) as {
    driveLink?: string;
    scoutName?: string;
    scoutEmail?: string;
    adultBsaId?: string;
    scoutBsaId?: string;
  };
  const driveLink =
    typeof body.driveLink === "string"
      ? body.driveLink.trim()
      : typeof prevProg.driveLink === "string"
        ? prevProg.driveLink
        : "";
  const scoutName =
    typeof body.scoutName === "string"
      ? body.scoutName.trim()
      : typeof prevProg.scoutName === "string"
        ? prevProg.scoutName
        : "";
  const scoutEmail =
    typeof body.scoutEmail === "string"
      ? body.scoutEmail.trim()
      : typeof prevProg.scoutEmail === "string"
        ? prevProg.scoutEmail
        : "";
  const adultBsaId =
    typeof body.adultBsaId === "string"
      ? body.adultBsaId.trim()
      : typeof prevProg.adultBsaId === "string"
        ? prevProg.adultBsaId
        : "";
  const scoutBsaId =
    typeof body.scoutBsaId === "string"
      ? body.scoutBsaId.trim()
      : typeof prevProg.scoutBsaId === "string"
        ? prevProg.scoutBsaId
        : "";

  if (completedIds.includes("drive_1_setup") && !driveLink) {
    return NextResponse.json(
      { error: "Please enter your Google Drive folder link before checking this step." },
      { status: 400 }
    );
  }

  if (completedIds.includes("scout_0_info") && (!scoutName || !scoutEmail)) {
    return NextResponse.json(
      { error: "Please enter Scout's Name and Email before checking this step." },
      { status: 400 }
    );
  }

  if (completedIds.includes("adult_3_application") && !adultBsaId) {
    return NextResponse.json(
      { error: "Please enter the Adult BSA ID before saving this completed step." },
      { status: 400 }
    );
  }

  if (completedIds.includes("scout_2_application") && !scoutBsaId) {
    return NextResponse.json(
      { error: "Please enter the Scout BSA ID before saving this completed step." },
      { status: 400 }
    );
  }

  const updatedAt = new Date().toISOString();

  const nextPrefs = {
    ...existingPrefs,
    new_hire_progress: {
      completedIds,
      driveLink,
      scoutName,
      scoutEmail,
      adultBsaId,
      scoutBsaId,
      updatedAt,
    },
  };

  const { error } = await admin
    .from("users")
    .update({ dashboard_preferences: nextPrefs })
    .eq("id", auth.ctx.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    completedIds,
    driveLink,
    scoutName,
    scoutEmail,
    adultBsaId,
    scoutBsaId,
    updatedAt,
  });
}
