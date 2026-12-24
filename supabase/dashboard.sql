-- ─── Dashboard layout (2026-12-24) ──────────────────────────────────────────
-- Each person's Dashboard widgets: their order and which are switched off
-- (Customize on the Dashboard; widget ids in src/config/dashboard.ts). Stored as
-- { "order": [...], "hidden": [...] }; the app cleans it before saving.
-- Run after partner-invites.sql. Safe to run more than once.

alter table public.user_profiles add column if not exists dashboard jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_profiles_dashboard_check') then
    alter table public.user_profiles
      add constraint user_profiles_dashboard_check
      check (dashboard is null or (jsonb_typeof(dashboard) = 'object' and pg_column_size(dashboard) < 4096));
  end if;
end;
$$;

grant update (dashboard) on public.user_profiles to authenticated;
