-- ─── Kids' routines (2026-12-30) ────────────────────────────────────────────
-- planner_settings.kids: [{ "id", "name", "archived" }]. null means nobody's been
-- asked yet; [] means no kids at home.
-- childcare_people.kind: 'person' (a grandparent, a nanny) or 'place' (school, daycare).
-- Who takes and picks up each kid lives inside the childcare blocks, which are
-- already JSON, so those need no change.
-- Run after appearance.sql. Adds two empty columns and changes no existing rows.
-- Safe to run more than once.

begin;

alter table public.planner_settings add column if not exists kids jsonb;
alter table public.childcare_people add column if not exists kind text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'planner_settings_kids_check') then
    alter table public.planner_settings
      add constraint planner_settings_kids_check
      check (kids is null or (jsonb_typeof(kids) = 'array' and pg_column_size(kids) < 8192));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'childcare_people_kind_check') then
    alter table public.childcare_people
      add constraint childcare_people_kind_check check (kind is null or kind in ('person', 'place'));
  end if;
end;
$$;

commit;

-- Tells Supabase's API about the new columns right away.
notify pgrst, 'reload schema';

-- Should show two rows: childcare_people / kind and planner_settings / kids.
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and (table_name, column_name) in (('planner_settings', 'kids'), ('childcare_people', 'kind'))
order by table_name;
