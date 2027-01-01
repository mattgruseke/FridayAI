-- Who a task is for. Run after households.sql and private-items.sql. Safe to re-run.
--
-- assigned_to is someone in the household, or empty for "either of us", which is how every
-- task from before this starts. Who can see and change a task stays as it was: the
-- household, or only the person who added it when it's private (private-items.sql).

-- Pointing at household_members means that when someone leaves, their tasks go back to
-- "either of us".
alter table public.items add column if not exists assigned_to uuid
  references public.household_members (user_id) on delete set null;

create index if not exists items_assigned_to_idx on public.items (assigned_to);

-- Only someone in the task's own household, and a private task only to whoever added it:
-- nobody else can see it.
create or replace function public.check_task_person()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.assigned_to is null then
    return new;
  end if;
  if not exists (
    select 1 from public.household_members
    where user_id = new.assigned_to and household_id = new.household_id
  ) then
    raise exception 'That person isn''t in your household' using errcode = '23514';
  end if;
  if new.is_private and new.assigned_to <> new.user_id then
    raise exception 'A private task can only be yours' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Triggers run in name order, so this one sees user_id after keep_added_by has put it back.
drop trigger if exists task_person_check on public.items;
create trigger task_person_check
  before insert or update on public.items
  for each row execute function public.check_task_person();
