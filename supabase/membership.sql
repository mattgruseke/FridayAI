-- ─── Membership numbers (2026-12-20) ────────────────────────────────────────
-- Every household gets a permanent number in sign-up order ("Household No. 0001"),
-- shown on the Profile membership card. Existing households are numbered by when
-- their first person signed up. Nobody can change a number or skip the line: the
-- only household column people can edit is its name. Run after households.sql.
-- Safe to run more than once.

create sequence if not exists public.household_number_seq;

alter table public.households add column if not exists number integer;

with ordered as (
  select h.id,
         row_number() over (order by coalesce(min(u.created_at), h.created_at), h.created_at, h.id) as rn
  from public.households h
  left join public.household_members m on m.household_id = h.id
  left join auth.users u on u.id = m.user_id
  where h.number is null
  group by h.id, h.created_at
)
update public.households h
  set number = (select coalesce(max(number), 0) from public.households) + o.rn
  from ordered o
  where o.id = h.id;

select setval(
  'public.household_number_seq',
  greatest(coalesce((select max(number) from public.households), 0), 1),
  (select max(number) is not null from public.households)
);

alter table public.households alter column number set default nextval('public.household_number_seq');
alter table public.households alter column number set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'households_number_key') then
    alter table public.households add constraint households_number_key unique (number);
  end if;
end;
$$;

-- People can rename their household, and that's all.
revoke update on public.households from anon, authenticated;
grant update (name) on public.households to authenticated;
