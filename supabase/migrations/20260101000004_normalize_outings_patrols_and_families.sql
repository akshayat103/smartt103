-- =============================================================================
-- TroopHub Schema Optimization: Normalize Outings, Leaders, Patrols,
-- Participants, and Parent-Scout Family Links
-- =============================================================================

-- 1. Case-insensitive email index on users + Parent-Scout family links
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON public.users (LOWER(email));

CREATE TABLE IF NOT EXISTS public.parent_scout_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  scout_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'parent' CHECK (relationship IN ('parent', 'guardian')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (parent_user_id, scout_user_id),
  CONSTRAINT chk_parent_not_self CHECK (parent_user_id <> scout_user_id)
);

-- 2. Move outing metadata out of outings.notes into proper columns
ALTER TABLE public.outings
  ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rsvp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rsvp_form JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS event_label TEXT,
  ADD COLUMN IF NOT EXISTS permission_slip_deadline TEXT,
  ADD COLUMN IF NOT EXISTS selected_checklist_items TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_outings_archived_start
  ON public.outings (archived, start_date DESC);

-- 3. Outing-level Leaders (SPLs, Adult Leaders, Event Leaders)
CREATE TABLE IF NOT EXISTS public.outing_leaders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outing_id UUID NOT NULL REFERENCES public.outings(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  email TEXT,
  leader_role TEXT NOT NULL CHECK (leader_role IN ('spl', 'adult_leader', 'event_leader')),
  access_password_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_outing_leaders_outing_role
  ON public.outing_leaders (outing_id, leader_role);

CREATE INDEX IF NOT EXISTS idx_outing_leaders_email_lower
  ON public.outing_leaders (outing_id, LOWER(email))
  WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_outing_leaders_unique_user_role
  ON public.outing_leaders (outing_id, user_id, leader_role)
  WHERE user_id IS NOT NULL;

-- 4. Normalized Patrols & Patrol Members (PL / APL / Member)
CREATE TABLE IF NOT EXISTS public.outing_patrols (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outing_id UUID NOT NULL REFERENCES public.outings(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (outing_id, name)
);

CREATE TABLE IF NOT EXISTS public.outing_patrol_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outing_id UUID NOT NULL REFERENCES public.outings(id) ON DELETE CASCADE,
  patrol_id UUID NOT NULL REFERENCES public.outing_patrols(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.outing_participants(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'pl', 'apl')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (outing_id, participant_id)
);

CREATE INDEX IF NOT EXISTS idx_outing_patrol_members_patrol
  ON public.outing_patrol_members (patrol_id);

-- 5. Separate registrant identity and structured RSVP answers on outing_participants
ALTER TABLE public.outing_participants
  ADD COLUMN IF NOT EXISTS registered_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS participant_email TEXT,
  ADD COLUMN IF NOT EXISTS rsvp_answers JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_outing_participants_email_lower
  ON public.outing_participants (outing_id, LOWER(participant_email))
  WHERE participant_email IS NOT NULL;

-- 6. RLS Policies for new tables
ALTER TABLE public.parent_scout_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outing_leaders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outing_patrols ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outing_patrol_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS parent_scout_links_select ON public.parent_scout_links;
CREATE POLICY parent_scout_links_select ON public.parent_scout_links
  FOR SELECT TO authenticated
  USING (
    parent_user_id = auth.uid()
    OR scout_user_id = auth.uid()
    OR public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster'])
  );

DROP POLICY IF EXISTS outing_leaders_select ON public.outing_leaders;
CREATE POLICY outing_leaders_select ON public.outing_leaders
  FOR SELECT TO authenticated
  USING (public.has_permission('outings.view'));

DROP POLICY IF EXISTS outing_patrols_select ON public.outing_patrols;
CREATE POLICY outing_patrols_select ON public.outing_patrols
  FOR SELECT TO authenticated
  USING (public.has_permission('outings.view'));

DROP POLICY IF EXISTS outing_patrol_members_select ON public.outing_patrol_members;
CREATE POLICY outing_patrol_members_select ON public.outing_patrol_members
  FOR SELECT TO authenticated
  USING (public.has_permission('outings.view'));
