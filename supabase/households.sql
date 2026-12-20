-- ─── Households (2026-12-20) ────────────────────────────────────────────────
-- Friday is for couples: data belongs to a household, and everyone in it can see
-- and change it. user_id on each row stays, and now means "added by".
-- Notifications, profiles, invite codes and the waitlist stay per person.
--
-- Safe to run more than once. Everything here is also at the end of schema.sql
-- for new projects.

create table if not exists public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text check (char_length(name) <= 80),
  created_at timestamptz not null default now()
);

-- One household per person. Partners only for now: at most two members (see the
-- trigger below).
create table if not exists public.household_members (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  role         text not null default 'owner' check (role in ('owner', 'partner')),
  created_at   timestamptz not null default now()
);

create index if not exists household_members_household_id_idx on public.household_members (household_id);

-- The signed-in person's household. security definer so policies can call it
-- without tripping over household_members' own policies.
create or replace function public.my_household_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select household_id from public.household_members where user_id = auth.uid()
$$;

grant execute on function public.my_household_id() to authenticated;

create or replace function public.limit_household_size()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (select count(*) from public.household_members where household_id = new.household_id) >= 2 then
    raise exception 'A household can have two people for now';
  end if;
  return new;
end;
$$;

drop trigger if exists household_members_limit on public.household_members;
create trigger household_members_limit
  before insert on public.household_members
  for each row execute function public.limit_household_size();

alter table public.households enable row level security;
alter table public.household_members enable row level security;

drop policy if exists "Members read their household" on public.households;
create policy "Members read their household" on public.households
  for select using (id = public.my_household_id());
drop policy if exists "Members rename their household" on public.households;
create policy "Members rename their household" on public.households
  for update using (id = public.my_household_id()) with check (id = public.my_household_id());

-- Joining and leaving happen through functions (the partner invite), never directly.
drop policy if exists "Members see who's in their household" on public.household_members;
create policy "Members see who's in their household" on public.household_members
  for select using (household_id = public.my_household_id());

-- Partners can see each other's name (for "added by").
drop policy if exists "Household members read each other's profile" on public.user_profiles;
create policy "Household members read each other's profile" on public.user_profiles
  for select using (
    id in (select m.user_id from public.household_members m where m.household_id = public.my_household_id())
  );

-- Everyone who already has an account gets a household of their own.
do $$
declare
  u record;
  h uuid;
begin
  for u in select id from auth.users where id not in (select user_id from public.household_members) loop
    insert into public.households default values returning id into h;
    insert into public.household_members (user_id, household_id, role) values (u.id, h, 'owner');
  end loop;
end;
$$;

-- Each household table: add household_id, fill it from whoever added the row, key
-- its one-per-person rules on the household instead, and replace the "own rows"
-- policies with household ones.
do $$
declare
  t text;
  p record;
  c record;
  household_tables text[] := array[
    'items', 'restaurants', 'restaurant_visits', 'intake_responses', 'home_improvements',
    'maintenance_items', 'maintenance_services', 'service_providers', 'calendar_events',
    'childcare_people', 'childcare_schedules', 'childcare_overrides', 'planner_days',
    'planner_settings', 'meals', 'grocery_weeks', 'brain_dump', 'entries', 'links',
    'watchlist', 'calendar_feeds'
  ];
begin
  foreach t in array household_tables loop
    execute format(
      'alter table public.%I add column if not exists household_id uuid references public.households (id) on delete cascade', t);
    execute format(
      'update public.%I x set household_id = m.household_id from public.household_members m
         where m.user_id = x.user_id and x.household_id is null', t);
    execute format('alter table public.%I alter column household_id set default public.my_household_id()', t);
    execute format('alter table public.%I alter column household_id set not null', t);
    execute format('create index if not exists %I on public.%I (household_id)', t || '_household_id_idx', t);

    -- "One per person" (unique or primary key including user_id) becomes "one per household".
    for c in
      select con.conname, con.contype, array_agg(att.attname::text order by k.ord) as cols
      from pg_constraint con
      join pg_class cls on cls.oid = con.conrelid
      join pg_namespace n on n.oid = cls.relnamespace
      cross join lateral unnest(con.conkey) with ordinality as k (attnum, ord)
      join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k.attnum
      where n.nspname = 'public' and cls.relname = t and con.contype in ('u', 'p')
      group by con.conname, con.contype
      having 'user_id' = any (array_agg(att.attname::text))
    loop
      execute format('alter table public.%I drop constraint %I', t, c.conname);
      execute format(
        'alter table public.%I add %s (%s)',
        t,
        case when c.contype = 'p' then 'primary key' else 'unique' end,
        (select string_agg(quote_ident(case when col = 'user_id' then 'household_id' else col end), ', ')
           from unnest(c.cols) as col)
      );
    end loop;

    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;

    execute format(
      'create policy "Household reads" on public.%I for select using (household_id = public.my_household_id())', t);
    execute format(
      'create policy "Household deletes" on public.%I for delete using (household_id = public.my_household_id())', t);
    -- Rows with a parent must point at a parent in the same household.
    if t = 'restaurant_visits' then
      execute $p$create policy "Household adds" on public.restaurant_visits for insert with check (
        household_id = public.my_household_id() and user_id = auth.uid()
        and exists (select 1 from public.restaurants r where r.id = restaurant_id and r.household_id = public.my_household_id()))$p$;
      execute $p$create policy "Household edits" on public.restaurant_visits for update
        using (household_id = public.my_household_id()) with check (
        household_id = public.my_household_id()
        and exists (select 1 from public.restaurants r where r.id = restaurant_id and r.household_id = public.my_household_id()))$p$;
    elsif t = 'maintenance_services' then
      execute $p$create policy "Household adds" on public.maintenance_services for insert with check (
        household_id = public.my_household_id() and user_id = auth.uid()
        and exists (select 1 from public.maintenance_items i where i.id = item_id and i.household_id = public.my_household_id()))$p$;
      execute $p$create policy "Household edits" on public.maintenance_services for update
        using (household_id = public.my_household_id()) with check (
        household_id = public.my_household_id()
        and exists (select 1 from public.maintenance_items i where i.id = item_id and i.household_id = public.my_household_id()))$p$;
    else
      execute format(
        'create policy "Household adds" on public.%I for insert with check (household_id = public.my_household_id() and user_id = auth.uid())', t);
      execute format(
        'create policy "Household edits" on public.%I for update using (household_id = public.my_household_id()) with check (household_id = public.my_household_id())', t);
    end if;
  end loop;
end;
$$;

-- Task reordering works across the household's tasks.
create or replace function public.reorder_items(p_ids uuid[])
returns void
language sql
set search_path = public
as $$
  with ordered as (
    select i.id, row_number() over (order by t.ord) as rn
    from unnest(p_ids) with ordinality as t (id, ord)
    join public.items i on i.id = t.id and i.household_id = public.my_household_id()
  ),
  slots as (
    select i.sort_order, row_number() over (order by i.sort_order) as rn
    from public.items i
    join ordered o on o.id = i.id
  )
  update public.items i
    set sort_order = s.sort_order
    from ordered o
    join slots s on s.rn = o.rn
    where i.id = o.id;
$$;

-- Uploaded files stay in the uploader's folder; partners can open and delete them.
drop policy if exists "Users read own inspection reports" on storage.objects;
drop policy if exists "Users delete own inspection reports" on storage.objects;
drop policy if exists "Users read own home records" on storage.objects;
drop policy if exists "Users delete own home records" on storage.objects;
drop policy if exists "Household reads files" on storage.objects;
drop policy if exists "Household deletes files" on storage.objects;

create policy "Household reads files" on storage.objects
  for select using (
    bucket_id in ('inspection-reports', 'home-records')
    and (storage.foldername(name))[1] in (
      select m.user_id::text from public.household_members m where m.household_id = public.my_household_id()
    )
  );
create policy "Household deletes files" on storage.objects
  for delete using (
    bucket_id in ('inspection-reports', 'home-records')
    and (storage.foldername(name))[1] in (
      select m.user_id::text from public.household_members m where m.household_id = public.my_household_id()
    )
  );

-- New sign-ups get their own household. (The partner invite will instead put the
-- new person into the inviter's household.)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Keep in sync with siteConfig.inviteOnly (src/config/site.ts). While true,
  -- users created without a code (including from the Supabase dashboard) are rejected.
  require_invite constant boolean := true;
  v_code text := upper(nullif(trim(new.raw_user_meta_data ->> 'invite_code'), ''));
  v_household uuid;
begin
  if v_code is not null then
    update public.invite_codes
      set uses_remaining = uses_remaining - 1
      where code = v_code
        and uses_remaining > 0
        and (expires_at is null or expires_at > now());
    if not found then
      raise exception 'Invalid or expired invite code';
    end if;
  elsif require_invite then
    raise exception 'An invite code is required to sign up';
  end if;

  insert into public.user_profiles (id, invite_code_used)
    values (new.id, v_code)
    on conflict (id) do nothing;

  insert into public.households default values returning id into v_household;
  insert into public.household_members (user_id, household_id, role) values (new.id, v_household, 'owner');

  insert into public.notifications (user_id, type, message, action_url)
    values (new.id, 'welcome', 'Welcome! Add your name on your profile page.', '/profile');

  return new;
end;
$$;
