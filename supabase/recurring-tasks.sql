-- Repeating tasks (2026-12-21). Run after households.sql. Safe to re-run.
--
-- A task repeats when repeat_unit is set. Checking it off makes a fresh copy with the
-- next due date (see /api/items and src/config/repeat.ts); the finished one stays as
-- a record and points at its copy through repeat_next_id, so un-checking it by
-- mistake removes the copy again. A copy stays out of lists until show_from.

alter table public.items add column if not exists repeat_unit text
  check (repeat_unit in ('day', 'week', 'month', 'year'));
-- Every N units: every 2 weeks, every 3 months.
alter table public.items add column if not exists repeat_every smallint not null default 1
  check (repeat_every between 1 and 365);
-- Weekly only: which days, 0 = Sunday ... 6 = Saturday. Empty means the due date's day.
alter table public.items add column if not exists repeat_weekdays smallint[] not null default '{}'
  check (repeat_weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]);
-- false: a fixed schedule (trash every Tuesday). true: counted from when it was done.
alter table public.items add column if not exists repeat_from_done boolean not null default false;
-- The date the schedule is counted from, so "the 31st" stays the 31st after February.
alter table public.items add column if not exists repeat_start date;
-- A waiting copy shows up in lists from this date. Null means it shows now.
alter table public.items add column if not exists show_from date;
-- On a finished repeating task: the copy it made.
alter table public.items add column if not exists repeat_next_id uuid
  references public.items (id) on delete set null;
