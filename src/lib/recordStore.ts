// Server-side storage and route handlers shared by simple per-user tables. In
// local mode rows are written to .local-data/<file>.json so they survive restarts.

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/local";
import { replaceFile } from "@/lib/replaceFile";
import { createClient } from "@/lib/supabase/server";

export type ParseResult<T> = { ok: true; data: T } | { ok: false; error: string };

export const jsonResponse = (data: unknown, status = 200) =>
  NextResponse.json(data, { status });

// ─── Validation helpers ────────────────────────────────────────────────────

export const text = (value: unknown, max: number) => {
  if (typeof value !== "string") return null;
  return value.trim().slice(0, max) || null;
};

export const isRealDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

// null for blank, undefined for invalid.
export const optionalDate = (value: unknown) => {
  if (value == null || value === "") return null;
  return isRealDate(value) ? value : undefined;
};

// ─── Storage ───────────────────────────────────────────────────────────────

type StoredRow = { id: string; created_at: string };
type LocalData = Record<string, StoredRow[]>;

const localPath = (file: string) => path.join(process.cwd(), ".local-data", `${file}.json`);

const readLocal = async (file: string): Promise<LocalData> => {
  try {
    return JSON.parse(await readFile(localPath(file), "utf8"));
  } catch (err) {
    // Only a missing file means "empty". Treating a damaged file as empty would
    // let the next save wipe it.
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
};

// Reads and changes run one at a time. Changes swap the file in whole, so overlapping
// saves can't lose each other's work and a crash can't leave half a file. Reads wait
// their turn too: on Windows, reading while the file is swapped in makes the swap fail.
let localQueue: Promise<unknown> = Promise.resolve();

const queued = <R>(task: () => Promise<R>): Promise<R> => {
  const run = localQueue.then(task);
  localQueue = run.catch(() => {});
  return run;
};

const changeLocal = <R>(file: string, change: (data: LocalData) => R): Promise<R> =>
  queued(async () => {
    const data = await readLocal(file);
    const result = change(data);
    const target = localPath(file);
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.tmp`;
    await writeFile(temp, JSON.stringify(data, null, 2) + "\n");
    await replaceFile(temp, target);
    return result;
  });

// One table: `table` in Supabase, or that key of .local-data/<file>.json in local
// mode. onChange runs after an update (with the new row) or delete (without), for
// cleaning up anything the old row pointed at.
export const recordStore = <Row extends StoredRow, Input extends object>(
  file: string,
  table: string,
  onChange?: (before: Row, after?: Row) => Promise<void>
) => ({
  list: async (userId: string): Promise<Row[]> => {
    if (isLocalMode) return ((await queued(() => readLocal(file)))[table] ?? []) as Row[];
    const supabase = await createClient();
    // Row-level security limits this to the signed-in person's household.
    const { data, error } = await supabase.from(table).select("*");
    if (error) throw error;
    return (data ?? []) as Row[];
  },

  create: async (userId: string, input: Input): Promise<Row> => {
    if (isLocalMode) {
      const row = { id: randomUUID(), created_at: new Date().toISOString(), ...input };
      await changeLocal(file, (data) => {
        data[table] = [...(data[table] ?? []), row];
      });
      return row as unknown as Row;
    }
    const supabase = await createClient();
    const { data, error } = await supabase
      .from(table)
      .insert({ user_id: userId, ...input })
      .select("*")
      .single();
    if (error) throw error;
    return data as Row;
  },

  // Returns null if there's no such row.
  update: async (userId: string, id: string, input: Input): Promise<Row | null> => {
    let before: Row;
    let after: Row;
    if (isLocalMode) {
      const change = await changeLocal(file, (data) => {
        const rows = data[table] ?? [];
        const index = rows.findIndex((r) => r.id === id);
        if (index < 0) return null;
        const old = rows[index];
        rows[index] = { ...old, ...input };
        data[table] = rows;
        return { old, row: rows[index] };
      });
      if (!change) return null;
      before = change.old as Row;
      after = change.row as Row;
    } else {
      const supabase = await createClient();
      const { data: old, error: readError } = await supabase
        .from(table)
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (readError) throw readError;
      if (!old) return null;
      const { data, error } = await supabase
        .from(table)
        .update(input)
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      before = old as Row;
      after = data as Row;
    }
    await onChange?.(before, after);
    return after;
  },

  remove: async (userId: string, id: string): Promise<void> => {
    let removed: Row | undefined;
    if (isLocalMode) {
      removed = (await changeLocal(file, (data) => {
        const rows = data[table] ?? [];
        data[table] = rows.filter((r) => r.id !== id);
        return rows.find((r) => r.id === id);
      })) as Row | undefined;
    } else {
      const supabase = await createClient();
      const { data, error } = await supabase
        .from(table)
        .delete()
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) throw error;
      removed = (data ?? undefined) as Row | undefined;
    }
    if (removed) await onChange?.(removed);
  },
});

// ─── Route handlers ────────────────────────────────────────────────────────

const errorMessage = (err: unknown) =>
  (err as { message?: string })?.message || "Something went wrong";

// GET, POST, PUT ?id=, DELETE ?id= for one table. Row-level security
// (supabase/schema.sql) limits queries to the signed-in person's household, which
// is what lets partners share. user_id on a row is who added it.
export const recordRoutes = <Row extends StoredRow, Input extends object>(
  store: ReturnType<typeof recordStore<Row, Input>>,
  parse: (body: Record<string, unknown>, userId: string) => Promise<ParseResult<Input>>,
  beforeDelete?: (userId: string, id: string) => Promise<void>,
  // Rows people can lock (supabase/private-items.sql): a boolean is_private in the
  // body is saved; leaving it out keeps the row as it was.
  { lockable = false }: { lockable?: boolean } = {}
) => {
  const withLock = (body: Record<string, unknown>, data: Input): Input =>
    lockable && typeof body.is_private === "boolean" ? { ...data, is_private: body.is_private } : data;

  const withUser =
    (handler: (userId: string, request: Request) => Promise<Response>) =>
    async (request: Request) => {
      const { user, errorResponse } = await requireUser();
      if (errorResponse) return errorResponse;
      try {
        return await handler(user!.id, request);
      } catch (err) {
        return jsonResponse({ message: errorMessage(err) }, 500);
      }
    };

  const idOf = (request: Request) => new URL(request.url).searchParams.get("id");

  return {
    GET: withUser(async (userId) => jsonResponse(await store.list(userId))),

    POST: withUser(async (userId, request) => {
      const body = await request.json();
      const parsed = await parse(body, userId);
      if (!parsed.ok) return jsonResponse({ message: parsed.error }, 400);
      return jsonResponse(await store.create(userId, withLock(body, parsed.data)), 201);
    }),

    PUT: withUser(async (userId, request) => {
      const id = idOf(request);
      if (!id) return jsonResponse({ message: "Missing id" }, 400);
      const body = await request.json();
      const parsed = await parse(body, userId);
      if (!parsed.ok) return jsonResponse({ message: parsed.error }, 400);
      const row = await store.update(userId, id, withLock(body, parsed.data));
      return row ? jsonResponse(row) : jsonResponse({ message: "Not found" }, 404);
    }),

    DELETE: withUser(async (userId, request) => {
      const id = idOf(request);
      if (!id) return jsonResponse({ message: "Missing id" }, 400);
      await beforeDelete?.(userId, id);
      await store.remove(userId, id);
      return new NextResponse(null, { status: 204 });
    }),
  };
};
