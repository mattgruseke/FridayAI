-- Limits on the public waitlist form, so a script can't fill the waitlist or use it to
-- email strangers from our address. Run after invites.sql. Safe to re-run.
--
-- The counts live here, not in the app: Vercel runs many copies of the app at once, and
-- they can't see each other's counts.
--
-- In any 24 hours:
--   10 submissions per visitor (joining takes two: the form, then the checklist)
--   30 new people get emails; anyone after that still joins, just without the emails
--   600 submissions in total, then the form says to try again tomorrow
-- To change one, edit it below and run this file again.

-- One row per accepted submission. Rows over two days old go when the next one arrives. `visitor` is a scrambled form of the
-- internet address, never the address itself.
create table if not exists public.waitlist_attempts (
  id         bigint generated always as identity primary key,
  visitor    text check (char_length(visitor) <= 64),
  emailed    boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists waitlist_attempts_created_at_idx on public.waitlist_attempts (created_at);

alter table public.waitlist_attempts enable row level security;
revoke all on public.waitlist_attempts from anon, authenticated;

-- Returns true when the waitlist emails should go out: the person is new, and today's
-- emails aren't used up. Over a limit it saves nothing and answers 429.
--
-- Joining twice with the same email keeps one entry: the first name given stays, and newly
-- checked uses are added to the ones already saved.
drop function if exists public.join_waitlist(text, text, text[]);
drop function if exists public.join_waitlist(text, text, text[], text);
create function public.join_waitlist(
  p_name text,
  p_email text,
  p_uses text[] default '{}',
  p_visitor text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  c_per_visitor constant int := 10;
  c_emails      constant int := 30;
  c_total       constant int := 600;
  v_since       constant timestamptz := now() - interval '24 hours';
  v_new         boolean;
  v_email       boolean;
begin
  -- One at a time, so submissions sent together can't all slip in under the limit.
  perform pg_advisory_xact_lock(hashtext('join_waitlist'));

  delete from public.waitlist_attempts where created_at < now() - interval '2 days';

  -- Checked before looking up the email, so the answer never gives away who's on the list.
  if (select count(*) from public.waitlist_attempts where created_at > v_since) >= c_total
    or (p_visitor is not null and
        (select count(*) from public.waitlist_attempts
          where visitor = p_visitor and created_at > v_since) >= c_per_visitor)
  then
    raise exception 'Too many waitlist sign-ups' using errcode = 'PT429';
  end if;

  insert into public.waitlist (name, email, uses)
  values (nullif(trim(p_name), ''), lower(trim(p_email)), coalesce(p_uses, '{}'))
  on conflict (email) do update
    set name = coalesce(waitlist.name, excluded.name),
        uses = array(select distinct u from unnest(waitlist.uses || excluded.uses) as u)
  returning (xmax = 0) into v_new;

  v_email := v_new and
    (select count(*) from public.waitlist_attempts where emailed and created_at > v_since) < c_emails;

  insert into public.waitlist_attempts (visitor, emailed) values (p_visitor, v_email);
  return v_email;
end;
$$;

revoke execute on function public.join_waitlist(text, text, text[], text) from public;
grant execute on function public.join_waitlist(text, text, text[], text) to anon, authenticated;
