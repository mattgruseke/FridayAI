// Repeating tasks: the rules for when the next one is due, when it shows up, and how
// a repeat is described. Used by /api/items (which makes the next copy when one is
// checked off) and by the task screens. Dates are YYYY-MM-DD strings in local time.
// The columns live in supabase/recurring-tasks.sql.

import type { Item } from "@/api/client";
import { fromDateString, toDateString } from "./homeRecords";

export const REPEAT_UNITS = ["day", "week", "month", "year"] as const;
export type RepeatUnit = (typeof REPEAT_UNITS)[number];

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type RepeatRule = {
  unit: RepeatUnit;
  every: number; // every N units
  weekdays: number[]; // weekly only; 0 = Sunday. Empty means the start date's day.
  fromDone: boolean; // count from when it was done, not a fixed schedule
  start: string; // the date the schedule counts from
};

export const MAX_EVERY = 365;

export const addDays = (date: string, days: number) => {
  const d = fromDateString(date);
  d.setDate(d.getDate() + days);
  return toDateString(d);
};

export const daysBetween = (from: string, to: string) =>
  Math.round((fromDateString(to).getTime() - fromDateString(from).getTime()) / 86_400_000);

// `months` after `date`, on the same day of the month, or the month's last day when
// it's shorter (Jan 31 + 1 month = Feb 28).
const addMonths = (date: string, months: number) => {
  const d = fromDateString(date);
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return toDateString(target);
};

const sundayOf = (date: string) => addDays(date, -fromDateString(date).getDay());

const later = (a: string, b: string) => (a > b ? a : b);

// The first date on the schedule that falls after `after`. The start date itself counts.
export const nextOccurrence = (rule: RepeatRule, after: string): string => {
  const every = Math.max(1, Math.floor(rule.every));
  const { start } = rule;
  if (start > after) {
    // Weekly on set days: the start is only on the schedule if it's one of them.
    if (rule.unit !== "week" || rule.weekdays.length === 0 || rule.weekdays.includes(fromDateString(start).getDay()))
      return start;
  }

  if (rule.unit === "day" || (rule.unit === "week" && rule.weekdays.length === 0)) {
    const step = rule.unit === "day" ? every : every * 7;
    const k = Math.max(0, Math.floor(daysBetween(start, after) / step) + 1);
    return addDays(start, k * step);
  }

  if (rule.unit === "week") {
    const days = [...new Set(rule.weekdays)].sort((a, b) => a - b);
    const firstWeek = sundayOf(start);
    const weeksIn = Math.max(0, Math.floor(daysBetween(firstWeek, after) / 7));
    // Only every Nth week is on the schedule, counted from the start's week.
    for (let week = Math.floor(weeksIn / every) * every; ; week += every) {
      for (const day of days) {
        const date = addDays(firstWeek, week * 7 + day);
        if (date > after && date >= start) return date;
      }
    }
  }

  const step = rule.unit === "month" ? every : every * 12;
  const a = fromDateString(start);
  const b = fromDateString(after);
  const monthsIn = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  for (let k = Math.max(0, Math.floor(monthsIn / step)); ; k++) {
    const date = addMonths(start, k * step);
    if (date > after) return date;
  }
};

// When the copy made by checking a task off is due. A fixed schedule picks its next
// date after both the old due date and the day it was done, so doing it early or late
// never makes a copy that's already due. Counting from done adds the gap to that day.
export const nextDue = (rule: RepeatRule, prevDue: string | null, doneOn: string): string => {
  const every = Math.max(1, Math.floor(rule.every));
  if (rule.fromDone) {
    if (rule.unit === "day") return addDays(doneOn, every);
    if (rule.unit === "week") return addDays(doneOn, every * 7);
    return addMonths(doneOn, rule.unit === "month" ? every : every * 12);
  }
  return nextOccurrence(rule, later(prevDue ?? doneOn, doneOn));
};

// The first due date for a task that's just been set to repeat and has none yet:
// today, or for weekly on set days, the first of those days from today.
export const firstDue = (unit: RepeatUnit, weekdays: number[], today: string) =>
  unit === "week" && weekdays.length > 0
    ? nextOccurrence({ unit, every: 1, weekdays, fromDone: false, start: today }, addDays(today, -1))
    : today;

// How long before its due date a copy shows up: the day before for daily and weekly
// repeats, a week before for monthly and yearly ones.
export const leadDays = (unit: RepeatUnit) => (unit === "day" || unit === "week" ? 1 : 7);

// When a copy due on `due` should show up, or null if that's already today or earlier.
export const showFromFor = (unit: RepeatUnit, due: string, today: string) => {
  const from = addDays(due, -leadDays(unit));
  return from > today ? from : null;
};

// A repeat copy that hasn't reached its show-up date. Lists leave these out; the
// Tasks page shows them under "Coming up".
export const isWaiting = (item: Pick<Item, "done" | "show_from">, today: string) =>
  !item.done && !!item.show_from && item.show_from > today;

export const ruleOf = (item: Item): RepeatRule | null =>
  item.repeat_unit
    ? {
        unit: item.repeat_unit,
        every: item.repeat_every ?? 1,
        weekdays: item.repeat_weekdays ?? [],
        fromDone: !!item.repeat_from_done,
        start: item.repeat_start ?? item.due_on ?? toDateString(new Date()),
      }
    : null;

const UNIT_WORDS: Record<RepeatUnit, [string, string]> = {
  day: ["day", "days"],
  week: ["week", "weeks"],
  month: ["month", "months"],
  year: ["year", "years"],
};

// "Every day", "Every 2 weeks on Mon, Thu", "Every 3 months after done".
export const describeRepeat = (rule: Pick<RepeatRule, "unit" | "every" | "weekdays" | "fromDone">) => {
  const [one, many] = UNIT_WORDS[rule.unit];
  const every = rule.every > 1 ? `Every ${rule.every} ${many}` : `Every ${one}`;
  if (rule.fromDone) return `${every} after done`;
  if (rule.unit === "week" && rule.weekdays.length > 0) {
    const days = [...new Set(rule.weekdays)].sort((a, b) => a - b).map((d) => WEEKDAYS[d]);
    return `${every} on ${days.join(", ")}`;
  }
  return every;
};
