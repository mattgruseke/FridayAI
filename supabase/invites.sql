-- Waitlist invites and the admin Waitlist page (/admin/waitlist). Run after schema.sql.
-- Safe to re-run.
--
-- Only admins can use the admin_ functions. Make yourself an admin once:
--   update public.user_profiles set role = 'admin'
--   where id = (select id from auth.users where email = 'you@example.com');

-- The personal invite code sent to each person, so the page can show it.
alter table public.waitlist add column if not exists invite_code text;

-- join_waitlist() now reports whether the email is new, so the waitlist emails go
-- out once per person, not every time someone submits the form again.
drop function if exists public.join_waitlist(text, text, text[]);
create function public.join_waitlist(p_name text, p_email text, p_uses text[] default '{}')
returns boolean
language sql
security definer
set search_path = public
as $$
  insert into public.waitlist (name, email, uses)
  values (nullif(trim(p_name), ''), lower(trim(p_email)), coalesce(p_uses, '{}'))
  on conflict (email) do update
    set name = coalesce(waitlist.name, excluded.name),
        uses = array(select distinct u from unnest(waitlist.uses || excluded.uses) as u)
  returning (xmax = 0);
$$;

revoke execute on function public.join_waitlist(text, text, text[]) from public;
grant execute on function public.join_waitlist(text, text, text[]) to anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_profiles where id = auth.uid() and role = 'admin');
$$;

grant execute on function public.is_admin() to authenticated;

-- Everyone on the waitlist, with whether they've been invited and whether they've
-- made an account (matched by email).
create or replace function public.admin_waitlist()
returns table (
  id uuid,
  name text,
  email text,
  uses text[],
  created_at timestamptz,
  invited_at timestamptz,
  invite_code text,
  joined_at timestamptz,
  confirmed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see the waitlist';
  end if;
  return query
    select w.id, w.name, w.email, w.uses, w.created_at, w.invited_at, w.invite_code,
           u.created_at, u.email_confirmed_at
    from public.waitlist w
    left join auth.users u on lower(u.email) = w.email
    order by w.created_at desc;
end;
$$;

revoke execute on function public.admin_waitlist() from public, anon;
grant execute on function public.admin_waitlist() to authenticated;

-- Everyone with an account, including people who signed up with a shared code and
-- were never on the waitlist. confirmed_at is empty until they click the email link.
create or replace function public.admin_accounts()
returns table (
  email text,
  full_name text,
  invite_code_used text,
  created_at timestamptz,
  confirmed_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see accounts';
  end if;
  return query
    select u.email::text, p.full_name, p.invite_code_used, u.created_at,
           u.email_confirmed_at, u.last_sign_in_at
    from auth.users u
    left join public.user_profiles p on p.id = u.id
    order by u.created_at desc;
end;
$$;

revoke execute on function public.admin_accounts() from public, anon;
grant execute on function public.admin_accounts() to authenticated;

-- Makes a one-time invite code for one waitlist entry, good for 30 days, and marks
-- them invited. Inviting again makes a fresh code; the old one still works until it
-- expires or is used.
create or replace function public.admin_invite(p_waitlist_id uuid)
returns table (code text, name text, email text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := 'FRI-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
begin
  if not public.is_admin() then
    raise exception 'Only admins can send invites';
  end if;

  insert into public.invite_codes (code, uses_remaining, expires_at)
    values (v_code, 1, now() + interval '30 days');

  return query
    update public.waitlist w
      set invited_at = now(), invite_code = v_code
      where w.id = p_waitlist_id
      returning v_code, w.name, w.email;

  if not found then
    raise exception 'That person is not on the waitlist';
  end if;
end;
$$;

revoke execute on function public.admin_invite(uuid) from public, anon;
grant execute on function public.admin_invite(uuid) to authenticated;
