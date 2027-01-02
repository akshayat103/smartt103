-- Migration 008: Add 'freshman' (and ensure 'scout_leader') in public.roles

ALTER TABLE public.roles
  DROP CONSTRAINT IF EXISTS roles_name_check;

ALTER TABLE public.roles
  ADD CONSTRAINT roles_name_check CHECK (
    name IN (
      'super_admin',
      'troop_admin',
      'scoutmaster',
      'quartermaster',
      'committee_member',
      'scout_leader',
      'parent',
      'scout',
      'freshman'
    )
  );

INSERT INTO public.roles (name, display_name, description, hierarchy_level)
VALUES
  ('scout_leader', 'Scout Leader', 'Youth leader / Senior Patrol Leader', 40),
  ('freshman', 'Freshman', 'New joining member completing onboarding checklist', 10)
ON CONFLICT (name) DO NOTHING;
