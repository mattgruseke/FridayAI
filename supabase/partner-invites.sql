-- ─── Partner invites and the Tasks default view (2026-12-24) ────────────────
-- Run after households.sql, membership.sql and invites.sql. Safe to run more than once.
--
-- Partner invites: from Profile, someone invites their partner by email. The invite is
-- a one-time HOME-XXXXXXXX code, good for 14 days, that also works as a sign-up code
-- (sign-up is invite-only). Signing up with it puts the new account straight into the
-- inviter's household as its partner, with full access, instead of a new household.
-- A household has at most two people (households.sql), so it only works while there's
-- room, and a household has at most one open invite: a new one replaces the old.
--
-- Partners joining with an account they already have isn't supported yet.

-- ─── Tasks default view ─────────────────────────────────────────────────────
-- Each person's own choice of how Tasks opens: list, board (Kanban) or boxes (matrix).
alter table public.user_profiles add column if not exists task_view text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_profiles_task_view_check') then
    alter table public.user_profiles
      add constraint user_profiles_task_view_check check (task_view in ('list', 'board', 'boxes'));
  end if;
end;
$$;

grant update (task_view) on public.user_profiles to authenticated;

-- ─── Partner invites ────────────────────────────────────────────────────────
create table if not exists public.household_invites (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  code         text not null unique check (code = upper(code)),
  email        text check (char_length(email) <= 320),
  name         text check (char_length(name) <= 80),
  invited_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '14 days',
  accepted_by  uuid references auth.users (id) on delete set null,
  accepted_at  timestamptz,
  canceled_at  timestamptz
);

create index if not exists household_invites_household_id_idx on public.household_invites (household_id);

-- Members can see their own household's invites. Making, cancelling and accepting
-- them only happens through the functions below.
alter table public.household_invites enable row level security;
revoke insert, update, delete on public.household_invites from anon, authenticated;

drop policy if exists "Members see their household's invites" on public.household_invites;
create policy "Members see their household's invites" on public.household_invites
  for select using (household_id = public.my_household_id());

-- An invite that can still be used: not accepted, not cancelled, not expired, and
-- its household still has room.
create or replace function public.open_household_invite(p_code text)
returns public.household_invites
language sql
stable
security definer
set search_path = public
as $$
  select i.*
  from public.household_invites i
  where i.code = upper(trim(p_code))
    and i.accepted_at is null
    and i.canceled_at is null
    and i.expires_at > now()
    and (select count(*) from public.household_members m where m.household_id = i.household_id) < 2
$$;

revoke execute on function public.open_household_invite(text) from public, anon, authenticated;

-- Makes a new invite for the signed-in person's household, replacing any open one.
create or replace function public.create_partner_invite(p_email text, p_name text default null)
returns table (code text, email text, name text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_household uuid := public.my_household_id();
  v_code text := 'HOME-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
  v_email text := lower(nullif(trim(p_email), ''));
begin
  if v_household is null then
    raise exception 'You need to be signed in to invite someone';
  end if;
  if (select count(*) from public.household_members m where m.household_id = v_household) >= 2 then
    raise exception 'Your household already has two people';
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'That email already has a Friday account. Joining with an existing account isn''t supported yet.';
  end if;

  update public.household_invites i
    set canceled_at = now()
    where i.household_id = v_household and i.accepted_at is null and i.canceled_at is null;

  return query
    insert into public.household_invites (household_id, code, email, name, invited_by)
    values (v_household, v_code, v_email, nullif(trim(p_name), ''), auth.uid())
    returning household_invites.code, household_invites.email, household_invites.name, household_invites.expires_at;
end;
$$;

revoke execute on function public.create_partner_invite(text, text) from public, anon;
grant execute on function public.create_partner_invite(text, text) to authenticated;

-- Cancels the signed-in person's household's open invite, so its link stops working.
create or replace function public.cancel_partner_invite()
returns void
language sql
security definer
set search_path = public
as $$
  update public.household_invites
    set canceled_at = now()
    where household_id = public.my_household_id() and accepted_at is null and canceled_at is null;
$$;

revoke execute on function public.cancel_partner_invite() from public, anon;
grant execute on function public.cancel_partner_invite() to authenticated;

-- The sign-up page checks a code before asking for a password. Partner invites count.
create or replace function public.check_invite_code(p_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.invite_codes
    where code = upper(trim(p_code))
      and uses_remaining > 0
      and (expires_at is null or expires_at > now())
  ) or (public.open_household_invite(p_code)).id is not null;
$$;

grant execute on function public.check_invite_code(text) to anon, authenticated;

-- New sign-ups: with a partner invite, join that household; otherwise redeem the
-- invite code and get a household of their own (as in households.sql).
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
  v_invite public.household_invites;
  v_household uuid;
begin
  if v_code is not null then
    v_invite := public.open_household_invite(v_code);
  end if;

  if v_invite.id is not null then
    update public.household_invites
      set accepted_by = new.id, accepted_at = now()
      where id = v_invite.id and accepted_at is null;
    if not found then
      raise exception 'Invalid or expired invite code';
    end if;
  elsif v_code is not null then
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

  if v_invite.id is not null then
    insert into public.household_members (user_id, household_id, role)
      values (new.id, v_invite.household_id, 'partner');
  else
    insert into public.households default values returning id into v_household;
    insert into public.household_members (user_id, household_id, role) values (new.id, v_household, 'owner');
  end if;

  insert into public.notifications (user_id, type, message, action_url)
    values (new.id, 'welcome', 'Welcome! Add your name on your profile page.', '/profile');

  return new;
end;
$$;
