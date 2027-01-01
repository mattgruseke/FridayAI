// Server side of repeating tasks, used by PUT /api/items: checking off a repeating
// task makes the next copy, and un-checking it takes that copy back if it hasn't been
// touched. The date rules are in src/config/repeat.ts; columns in
// supabase/recurring-tasks.sql.

import type { Item, RepeatInput } from "@/api/client";
import {
  addDays,
  daysBetween,
  firstDue,
  MAX_EVERY,
  nextDue,
  REPEAT_UNITS,
  ruleOf,
  showFromFor,
  type RepeatUnit,
} from "@/config/repeat";
import { removeLinksFor } from "@/lib/listRecords";
import { isLocalMode, localStore } from "@/lib/local";
import { loadLocalTasks, saveLocalTasks } from "@/lib/localTasks";
import { createClient } from "@/lib/supabase/server";

export const parseRepeat = (value: unknown): { repeat: RepeatInput } | { error: string } => {
  if (value === null) return { repeat: null };
  const v = value as Record<string, unknown>;
  if (!v || typeof v !== "object" || !REPEAT_UNITS.includes(v.unit as RepeatUnit))
    return { error: "Invalid repeat" };
  const every = Number(v.every ?? 1);
  if (!Number.isInteger(every) || every < 1 || every > MAX_EVERY)
    return { error: `Repeat every 1 to ${MAX_EVERY}` };
  const weekdays = Array.isArray(v.weekdays) ? [...new Set(v.weekdays)] : [];
  if (weekdays.some((d) => !Number.isInteger(d) || (d as number) < 0 || (d as number) > 6))
    return { error: "Invalid days of the week" };
  return {
    repeat: {
      unit: v.unit as RepeatUnit,
      every,
      weekdays: v.unit === "week" ? (weekdays as number[]).sort((a, b) => a - b) : [],
      from_done: v.from_done === true,
    },
  };
};

// The columns to save when a task's repeat is set or stopped. A repeating task needs a
// due date to count from, so one without gets its first date on the schedule.
export const repeatColumns = (repeat: RepeatInput, due: string | null, today: string): Partial<Item> => {
  if (!repeat) {
    return {
      repeat_unit: null,
      repeat_every: 1,
      repeat_weekdays: [],
      repeat_from_done: false,
      repeat_start: null,
      show_from: null,
    };
  }
  const due_on = due ?? firstDue(repeat.unit, repeat.weekdays, today);
  return {
    repeat_unit: repeat.unit,
    repeat_every: repeat.every,
    repeat_weekdays: repeat.weekdays,
    repeat_from_done: repeat.from_done,
    repeat_start: due_on,
    due_on,
    show_from: showFromFor(repeat.unit, due_on, today),
  };
};

// The next copy of a task just checked off on `doneOn`. It keeps the name, notes, flag,
// lock, person, provider and place in the list; a booked time moves along with the due date.
const nextCopy = (item: Item, doneOn: string, today: string): Partial<Item> => {
  const rule = ruleOf(item)!;
  const due = nextDue(rule, item.due_on ?? null, doneOn);
  const scheduled_on =
    item.scheduled_on && item.due_on ? addDays(item.scheduled_on, daysBetween(item.due_on, due)) : null;
  return {
    title: item.title,
    category: "none",
    notes: item.notes,
    flag: item.flag ?? null,
    is_private: !!item.is_private,
    provider_id: item.provider_id ?? null,
    ...(item.assigned_to ? { assigned_to: item.assigned_to } : {}),
    sort_order: item.sort_order,
    status: scheduled_on ? "scheduled" : "not_started",
    due_on: due,
    scheduled_on,
    scheduled_time: scheduled_on ? item.scheduled_time : null,
    repeat_unit: rule.unit,
    repeat_every: rule.every,
    repeat_weekdays: rule.weekdays,
    repeat_from_done: rule.fromDone,
    repeat_start: rule.fromDone ? due : rule.start,
    show_from: showFromFor(rule.unit, due, today),
  };
};

export const getTask = async (id: string): Promise<Item | null> => {
  if (isLocalMode) {
    await loadLocalTasks();
    return localStore.items.find((i) => i.id === id) ?? null;
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("items").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as Item) ?? null;
};

// Makes the next copy of `item` (as it is after being checked off) and records it on
// the finished one. Returns the copy.
export const spawnNext = async (userId: string, item: Item, doneOn: string, today: string): Promise<Item> => {
  const fields = nextCopy(item, doneOn, today);
  if (isLocalMode) {
    await loadLocalTasks();
    const copy = {
      ...item,
      ...fields,
      id: crypto.randomUUID(),
      done: false,
      box: null,
      created_at: new Date().toISOString(),
      completed_at: null,
      repeat_next_id: null,
    } as Item;
    localStore.items.push(copy);
    const original = localStore.items.find((i) => i.id === item.id);
    if (original) original.repeat_next_id = copy.id;
    await saveLocalTasks();
    return copy;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .insert({ ...fields, user_id: userId })
    .select("*")
    .single();
  if (error) throw error;
  const { error: linkError } = await supabase.from("items").update({ repeat_next_id: data.id }).eq("id", item.id);
  if (linkError) throw linkError;
  return data as Item;
};

// Un-checking a repeating task: removes the copy it made, unless that copy has been
// finished too. Returns the removed copy's id, or null.
export const takeBackNext = async (userId: string, item: Item): Promise<string | null> => {
  if (!item.repeat_next_id) return null;
  const copy = await getTask(item.repeat_next_id);
  if (copy?.done) return null;
  if (copy) await removeLinksFor(userId, "task", copy.id);
  if (isLocalMode) {
    await loadLocalTasks();
    localStore.items = localStore.items.filter((i) => i.id !== item.repeat_next_id);
    const original = localStore.items.find((i) => i.id === item.id);
    if (original) original.repeat_next_id = null;
    await saveLocalTasks();
    return copy ? copy.id : null;
  }
  const supabase = await createClient();
  if (copy) {
    const { error } = await supabase.from("items").delete().eq("id", copy.id);
    if (error) throw error;
  }
  const { error } = await supabase.from("items").update({ repeat_next_id: null }).eq("id", item.id);
  if (error) throw error;
  return copy ? copy.id : null;
};
