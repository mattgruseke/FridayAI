-- ─── Appearance (2026-12-29) ────────────────────────────────────────────────
-- Each person's dark mode and accent color, saved to their account so every page
-- and every device (including the iPhone home-screen app) uses the same choice.
-- Stored as { "dark": true, "accent": "brass" }; the app checks it before saving
-- (parseAppearance in src/lib/theme.ts).
-- Run after dashboard.sql. Safe to run more than once.

alter table public.user_profiles add column if not exists appearance jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_profiles_appearance_check') then
    alter table public.user_profiles
      add constraint user_profiles_appearance_check
      check (
        appearance is null
        or (
          jsonb_typeof(appearance) = 'object'
          and jsonb_typeof(appearance -> 'dark') = 'boolean'
          and jsonb_typeof(appearance -> 'accent') = 'string'
          and pg_column_size(appearance) < 1024
        )
      );
  end if;
end;
$$;

grant update (appearance) on public.user_profiles to authenticated;
