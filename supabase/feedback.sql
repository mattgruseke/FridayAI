-- In-app feedback: the "Send feedback" button in the account menu saves here, and
-- admins read it at /admin/feedback. Run after invites.sql (it uses is_admin()).
-- Safe to re-run.
--
-- People can add feedback but never read it back; only admins can read it or mark
-- it done, through the admin_ functions below.

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users (id) on delete set null default auth.uid(),
  kind        text not null check (kind in ('bug', 'idea', 'confusing', 'praise')),
  message     text not null check (length(trim(message)) between 1 and 5000),
  page        text,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.feedback enable row level security;

drop policy if exists "Users can send feedback" on public.feedback;
create policy "Users can send feedback" on public.feedback
  for insert to authenticated
  with check (user_id = auth.uid());

-- All feedback, newest first, with who sent it.
create or replace function public.admin_feedback()
returns table (
  id uuid,
  kind text,
  message text,
  page text,
  created_at timestamptz,
  resolved_at timestamptz,
  email text,
  full_name text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see feedback';
  end if;
  return query
    select f.id, f.kind, f.message, f.page, f.created_at, f.resolved_at,
           u.email::text, p.full_name
    from public.feedback f
    left join auth.users u on u.id = f.user_id
    left join public.user_profiles p on p.id = f.user_id
    order by f.created_at desc;
end;
$$;

revoke execute on function public.admin_feedback() from public, anon;
grant execute on function public.admin_feedback() to authenticated;

-- Marks one piece of feedback done (or not done again).
create or replace function public.admin_resolve_feedback(p_id uuid, p_resolved boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can update feedback';
  end if;
  update public.feedback
    set resolved_at = case when p_resolved then coalesce(resolved_at, now()) end
    where id = p_id;
end;
$$;

revoke execute on function public.admin_resolve_feedback(uuid, boolean) from public, anon;
grant execute on function public.admin_resolve_feedback(uuid, boolean) to authenticated;
