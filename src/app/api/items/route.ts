import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isLocalMode, localStore } from "@/lib/local";
import { loadLocalTasks, saveLocalTasks } from "@/lib/localTasks";
import { removeLinksFor } from "@/lib/listRecords";
import { providerExists } from "@/lib/homeRecords";
import { createTask } from "@/lib/taskStore";
import { ITEM_BOXES, ITEM_FLAGS, ITEM_STATUSES, type ItemBox, type ItemFlag, type ItemStatus } from "@/api/client";
import { isValidTime, normalizeTime } from "@/config/familyCalendar";
import { isRealDate } from "@/lib/recordStore";
import { moveEntertainmentOutOfTasks } from "@/lib/watchlist";
import { getTask, parseRepeat, repeatColumns, spawnNext, takeBackNext } from "@/lib/repeatTasks";
import { isWaiting, showFromFor } from "@/config/repeat";
import { toDateString } from "@/config/homeRecords";
import type { Item } from "@/api/client";

// The person's own date, sent by the app (?today= or { today }), so "waiting until"
// follows their clock rather than the server's. Falls back to the server's date.
const todayFrom = (value: unknown) => (isRealDate(value) ? value : toDateString(new Date()));

const isStatus = (value: unknown): value is ItemStatus =>
  ITEM_STATUSES.includes(value as ItemStatus);

const isBox = (value: unknown): value is ItemBox => ITEM_BOXES.includes(value as ItemBox);

const isFlag = (value: unknown): value is ItemFlag => ITEM_FLAGS.includes(value as ItemFlag);

// Someone's id, or null for "either of us". The database checks they're in the household.
const PERSON = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isPerson = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && PERSON.test(value));
const PRIVATE_IS_YOURS = "A private task can only be yours. Share it first to give it to someone else.";

// Tasks. Row-level security on `items` (supabase/schema.sql) limits every query
// to the signed-in person's household, so partners share one list. user_id on a
// row is who added it.

const jsonResponse = (data: unknown, status = 200) =>
  NextResponse.json(data, { status });

// GET /api/items?today=YYYY-MM-DD[&upcoming=1] — the current user's tasks in priority
// order. Tasks are only tasks: entertainment saved as tasks before it had its own list
// moves there first. Repeat copies still waiting to show up (show_from after today)
// are left out unless upcoming=1.
export async function GET(request: Request) {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  try {
    await moveEntertainmentOutOfTasks(user!.id);
  } catch {
    // The tasks still load; the move is tried again next time.
  }

  const params = new URL(request.url).searchParams;
  const today = todayFrom(params.get("today"));
  const upcoming = params.get("upcoming") === "1";
  const shown = (items: Item[]) => (upcoming ? items : items.filter((i) => !isWaiting(i, today)));

  if (isLocalMode) {
    await loadLocalTasks();
    return jsonResponse(shown([...localStore.items].sort((a, b) => a.sort_order - b.sort_order)));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("items").select("*").order("sort_order");
  if (error) return jsonResponse({ message: error.message }, 500);
  return jsonResponse(shown((data || []) as Item[]));
}

// POST /api/items
// Body: { title: string, flag?: ItemFlag | null, notes?: string | null, is_private?: boolean,
//         due_on?: string | null, assigned_to?: string | null }
export async function POST(request: Request) {
  const supabase = await createClient();
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const { title, flag = null, notes = null, is_private = false, due_on = null, assigned_to = null } = await request.json();
  if (typeof title !== "string" || !title.trim()) {
    return jsonResponse({ message: "Title is required" }, 400);
  }
  if (flag !== null && !isFlag(flag)) {
    return jsonResponse({ message: "Invalid flag" }, 400);
  }

  if (notes !== null && (typeof notes !== "string" || notes.length > 5000)) {
    return jsonResponse({ message: "Notes can be at most 5000 characters" }, 400);
  }

  if (due_on !== null && !isRealDate(due_on)) return jsonResponse({ message: "Invalid date" }, 400);
  if (!isPerson(assigned_to)) return jsonResponse({ message: "Invalid person" }, 400);
  if (is_private === true && assigned_to && assigned_to !== user!.id) {
    return jsonResponse({ message: PRIVATE_IS_YOURS }, 400);
  }

  try {
    return jsonResponse(
      await createTask(user!.id, {
        title: title.trim(),
        flag,
        notes: notes?.trim() || null,
        isPrivate: is_private === true,
        dueOn: due_on,
        assignedTo: assigned_to,
      }),
      201
    );
  } catch (err) {
    return jsonResponse({ message: (err as { message?: string })?.message || "Couldn't add the task" }, 500);
  }
}

// PUT /api/items?id=xxx
// Body: { title?: string, done?: boolean, status?: ItemStatus, notes?: string | null,
//         scheduled_on?: string | null, scheduled_time?: string | null,
//         due_on?: string | null, provider_id?: string | null, flag?: ItemFlag | null,
//         is_private?: boolean, assigned_to?: string | null, repeat?: RepeatInput,
//         today?: YYYY-MM-DD }
// scheduled_time is read along with scheduled_on, since a time needs a date.
// Checking off a repeating task also makes its next copy (returned as `spawned`);
// un-checking it takes that copy back (its id returned as `removed_id`).
export async function PUT(request: Request) {
  const supabase = await createClient();
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return jsonResponse({ message: "Missing id" }, 400);

  const payload = await request.json();
  const update: Record<string, unknown> = {};
  if (typeof payload.title === "string" && payload.title.trim()) {
    update.title = payload.title.trim();
  }
  // Locked: only whoever added it sees it (supabase/private-items.sql).
  if (typeof payload.is_private === "boolean") {
    update.is_private = payload.is_private;
  }
  if (typeof payload.done === "boolean") {
    update.done = payload.done;
    update.completed_at = payload.done ? new Date().toISOString() : null;
  }
  if (isStatus(payload.status)) {
    update.status = payload.status;
  }
  if ("box" in payload) {
    if (payload.box !== null && !isBox(payload.box)) {
      return jsonResponse({ message: "Invalid box" }, 400);
    }
    update.box = payload.box;
  }
  if (payload.notes === null || typeof payload.notes === "string") {
    const notes = payload.notes?.trim() || null;
    if (notes && notes.length > 5000) {
      return jsonResponse({ message: "Notes can be at most 5000 characters" }, 400);
    }
    update.notes = notes;
  }
  if ("scheduled_on" in payload) {
    const date = payload.scheduled_on || null;
    const time = (date && payload.scheduled_time) || null;
    if (date && !isRealDate(date)) return jsonResponse({ message: "Invalid date" }, 400);
    if (time && !isValidTime(normalizeTime(String(time)))) {
      return jsonResponse({ message: "Invalid time" }, 400);
    }
    update.scheduled_on = date;
    update.scheduled_time = time && normalizeTime(String(time));
  }
  if ("flag" in payload) {
    if (payload.flag !== null && !isFlag(payload.flag)) return jsonResponse({ message: "Invalid flag" }, 400);
    update.flag = payload.flag;
  }
  if ("due_on" in payload) {
    const due = payload.due_on || null;
    if (due && !isRealDate(due)) return jsonResponse({ message: "Invalid due date" }, 400);
    update.due_on = due;
  }
  if ("provider_id" in payload) {
    const providerId = payload.provider_id || null;
    if (providerId !== null && !(await providerExists(user!.id, providerId))) {
      return jsonResponse({ message: "Unknown service provider" }, 400);
    }
    update.provider_id = providerId;
  }
  if ("assigned_to" in payload) {
    if (!isPerson(payload.assigned_to)) return jsonResponse({ message: "Invalid person" }, 400);
    update.assigned_to = payload.assigned_to;
  }
  // Repeats, people and locks: these need the task as it is now.
  const today = todayFrom(payload.today);
  const touchesRepeat = "repeat" in payload || "due_on" in update || "done" in update;
  const needsCurrent = touchesRepeat || "assigned_to" in update || update.is_private === true;
  const current = needsCurrent ? await getTask(id).catch(() => null) : null;
  if (needsCurrent && !current) return jsonResponse({ message: "Not found" }, 404);

  // Nobody else can see a private task, so locking one takes your partner's name off it.
  if (current && (update.is_private ?? current.is_private)) {
    const addedBy = current.user_id ?? user!.id;
    if (update.assigned_to && update.assigned_to !== addedBy) return jsonResponse({ message: PRIVATE_IS_YOURS }, 400);
    if (!("assigned_to" in update) && current.assigned_to && current.assigned_to !== addedBy) update.assigned_to = null;
  }

  if ("repeat" in payload) {
    const parsed = parseRepeat(payload.repeat);
    if ("error" in parsed) return jsonResponse({ message: parsed.error }, 400);
    const due = "due_on" in update ? (update.due_on as string | null) : (current!.due_on ?? null);
    Object.assign(update, repeatColumns(parsed.repeat, due, today));
  } else if ("due_on" in update && current!.repeat_unit) {
    // Moving a repeating task's date moves its schedule with it.
    const due = update.due_on as string | null;
    if (due) update.repeat_start = due;
    update.show_from = due ? showFromFor(current!.repeat_unit, due, today) : null;
  }
  // Something checked off shows wherever finished tasks do, even an early copy.
  if (update.done === true && current?.show_from) update.show_from = null;

  if (Object.keys(update).length === 0) {
    return jsonResponse({ message: "No valid fields to update" }, 400);
  }

  const justDone = update.done === true && current && !current.done;
  const justReopened = update.done === false && current && current.done;

  // After the save: make or take back the next copy of a repeating task.
  const followUp = async (saved: Item) => {
    const result: { spawned: Item | null; removed_id: string | null } = { spawned: null, removed_id: null };
    if (justDone && saved.repeat_unit && !saved.repeat_next_id) {
      result.spawned = await spawnNext(user!.id, saved, today, today);
    } else if (justReopened && saved.repeat_next_id) {
      result.removed_id = await takeBackNext(user!.id, saved);
    }
    return result;
  };

  if (isLocalMode) {
    await loadLocalTasks();
    const item = localStore.items.find((i) => i.id === id);
    if (!item) return jsonResponse({ message: "Not found" }, 404);
    Object.assign(item, update);
    await saveLocalTasks();
    const extra = await followUp(item);
    return jsonResponse({ ...(await getTask(id)), ...extra });
  }

  const { data, error } = await supabase
    .from("items")
    .update(update)
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) return jsonResponse({ message: error.message }, 500);
  if (!data) return jsonResponse({ message: "Not found" }, 404);

  // The task itself saved either way; a failed copy is reported, not undone.
  try {
    const extra = await followUp(data as Item);
    const next_id = extra.spawned ? extra.spawned.id : extra.removed_id ? null : data.repeat_next_id;
    return jsonResponse({ ...data, repeat_next_id: next_id, ...extra });
  } catch (err) {
    console.error("repeat follow-up failed:", err);
    return jsonResponse({ ...data, repeat_error: "Saved, but the next repeat couldn't be made. Refresh to check." });
  }
}

// DELETE /api/items?id=xxx
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return jsonResponse({ message: "Missing id" }, 400);

  await removeLinksFor(user!.id, "task", id);

  if (isLocalMode) {
    await loadLocalTasks();
    localStore.items = localStore.items.filter((i) => i.id !== id);
    await saveLocalTasks();
    return new NextResponse(null, { status: 204 });
  }

  const { error } = await supabase
    .from("items")
    .delete()
    .eq("id", id);

  if (error) return jsonResponse({ message: error.message }, 500);

  return new NextResponse(null, { status: 204 });
}
