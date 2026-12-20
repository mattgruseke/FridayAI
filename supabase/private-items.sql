-- ─── Private items (2026-12-20) ─────────────────────────────────────────────
-- Everything in a household is shared, except what someone locks: a locked row
-- (is_private) is seen, changed and deleted only by the person who added it
-- (user_id). Run after households.sql. Safe to run more than once.
--
-- Not lockable, because the household runs on them together: the weekly plan,
-- childcare, groceries and the home intake. Restaurant visits and maintenance
-- services follow their restaurant or maintenance item. Links show only when both
-- ends do.

-- Only the person who added a row can see it while it's locked.
create or replace function public.can_see(p_household uuid, p_private boolean, p_added_by uuid)
returns boolean
language sql
stable
as $$
  select p_household = public.my_household_id() and (not p_private or p_added_by = auth.uid())
$$;

-- Who added a row never changes: otherwise a partner could make a row "theirs"
-- and lock it.
create or replace function public.keep_added_by()
returns trigger
language plpgsql
as $$
begin
  new.user_id := old.user_id;
  return new;
end;
$$;

do $$
declare
  t text;
  p record;
  lockable text[] := array[
    'items', 'brain_dump', 'entries', 'watchlist', 'calendar_events', 'restaurants', 'meals',
    'home_improvements', 'maintenance_items', 'service_providers', 'calendar_feeds'
  ];
begin
  foreach t in array lockable loop
    execute format('alter table public.%I add column if not exists is_private boolean not null default false', t);

    execute format('drop trigger if exists keep_added_by on public.%I', t);
    execute format(
      'create trigger keep_added_by before update on public.%I for each row execute function public.keep_added_by()', t);

    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;

    execute format(
      'create policy "Household reads" on public.%I for select using (public.can_see(household_id, is_private, user_id))', t);
    execute format(
      'create policy "Household adds" on public.%I for insert with check (household_id = public.my_household_id() and user_id = auth.uid())', t);
    execute format(
      'create policy "Household edits" on public.%I for update using (public.can_see(household_id, is_private, user_id)) with check (public.can_see(household_id, is_private, user_id))', t);
    execute format(
      'create policy "Household deletes" on public.%I for delete using (public.can_see(household_id, is_private, user_id))', t);
  end loop;
end;
$$;

-- Visits and services: visible only along with their (possibly locked) parent. The
-- parent lookups run under the parent table's own policies.
do $$
declare
  t text;
  p record;
  parent_check text;
begin
  foreach t in array array['restaurant_visits', 'maintenance_services'] loop
    parent_check := case t
      when 'restaurant_visits' then 'exists (select 1 from public.restaurants r where r.id = restaurant_id)'
      else 'exists (select 1 from public.maintenance_items i where i.id = item_id)'
    end;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format(
      'create policy "Household reads" on public.%I for select using (household_id = public.my_household_id() and %s)', t, parent_check);
    execute format(
      'create policy "Household adds" on public.%I for insert with check (household_id = public.my_household_id() and user_id = auth.uid() and %s)', t, parent_check);
    execute format(
      'create policy "Household edits" on public.%I for update using (household_id = public.my_household_id() and %s) with check (household_id = public.my_household_id() and %s)', t, parent_check, parent_check);
    execute format(
      'create policy "Household deletes" on public.%I for delete using (household_id = public.my_household_id() and %s)', t, parent_check);
  end loop;
end;
$$;

-- Links: shown only when you can see what's at both ends, so linking a locked task to
-- a shared note doesn't hint at the task. Runs under the linked tables' policies.
create or replace function public.can_see_link_end(p_type text, p_id text)
returns boolean
language sql
stable
as $$
  select case p_type
    when 'task' then exists (select 1 from public.items where id::text = p_id)
    when 'entry' then exists (select 1 from public.entries where id::text = p_id)
    when 'dump' then exists (select 1 from public.brain_dump where id::text = p_id)
    else false
  end
$$;

do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'links' loop
    execute format('drop policy %I on public.links', p.policyname);
  end loop;
end;
$$;

create policy "Household reads" on public.links for select using (
  household_id = public.my_household_id()
  and public.can_see_link_end(a_type, a_id) and public.can_see_link_end(b_type, b_id));
create policy "Household adds" on public.links for insert with check (
  household_id = public.my_household_id() and user_id = auth.uid()
  and public.can_see_link_end(a_type, a_id) and public.can_see_link_end(b_type, b_id));
create policy "Household edits" on public.links for update
  using (household_id = public.my_household_id()
    and public.can_see_link_end(a_type, a_id) and public.can_see_link_end(b_type, b_id))
  with check (household_id = public.my_household_id()
    and public.can_see_link_end(a_type, a_id) and public.can_see_link_end(b_type, b_id));
create policy "Household deletes" on public.links for delete using (
  household_id = public.my_household_id()
  and public.can_see_link_end(a_type, a_id) and public.can_see_link_end(b_type, b_id));
