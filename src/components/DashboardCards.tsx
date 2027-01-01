"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "../api/client";
import type { DumpItem, Entry, Item, MaintenanceItem, MaintenanceService } from "../api/client";
import { COUNTS_EVENT } from "../config/lists";
import { addMonths, dueState, formatDate } from "../config/homeRecords";
import { isFor } from "../config/tasks";
import { useAuth } from "../contexts/AuthContext";
import "./WeekCards.css";

// Dashboard widgets that aren't about the week: top tasks, home upkeep, goals and the
// Brain Dump. Each loads its own data, so a widget that's switched off costs nothing.
// Same card look as the week widgets (WeekCards.tsx).

const LIMIT = 5;

const Card = ({ title, more, children }: { title: string; more: { href: string; label: string }; children: React.ReactNode }) => (
  <section className="week-card">
    <div className="week-head">
      <h2 className="week-title">{title}</h2>
      <Link href={more.href} className="week-more">
        {more.label} →
      </Link>
    </div>
    {children}
  </section>
);

const Note = ({ children }: { children: React.ReactNode }) => <p className="week-loading">{children}</p>;

// Loads once, and again whenever the page fires `reloadOn`.
function useLoad<T>(load: () => Promise<T>, reloadOn?: string) {
  const [value, setValue] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const run = () =>
      load()
        .then((loaded) => {
          setValue(loaded);
          setFailed(false);
        })
        .catch(() => setFailed(true));
    run();
    if (!reloadOn) return;
    window.addEventListener(reloadOn, run);
    return () => window.removeEventListener(reloadOn, run);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { value, failed };
}

// ── Top tasks: open tasks in priority order ──
export const TasksCard = () => {
  const { value: items, failed } = useLoad<Item[]>(() => api.items.getAll());
  const { user } = useAuth();
  // Yours and the ones for either of you; your partner's are on their own Dashboard.
  const open = (items ?? []).filter((i) => !i.done && isFor(i, user?.id ?? null, true));
  return (
    <Card title="Top tasks" more={{ href: "/tasks", label: "Tasks" }}>
      {failed ? (
        <Note>Couldn&apos;t load your tasks.</Note>
      ) : items === null ? (
        <Note>Loading…</Note>
      ) : open.length === 0 ? (
        <Note>
          Nothing open for you. <Link href="/tasks">Add a task →</Link>
        </Note>
      ) : (
        <>
          {open.slice(0, LIMIT).map((item) => (
            <Link key={item.id} href={`/tasks#task-${item.id}`} className="week-row week-row--link week-row--single">
              <span className="week-text">{item.title}</span>
            </Link>
          ))}
          {open.length > LIMIT && (
            <Link href="/tasks" className="week-row week-row--link week-row--single">
              <span className="week-empty">+ {open.length - LIMIT} more</span>
            </Link>
          )}
        </>
      )}
    </Card>
  );
};

// ── Home upkeep: maintenance that's overdue or due within 30 days ──
export const UpkeepCard = () => {
  const { value, failed } = useLoad<[MaintenanceItem[], MaintenanceService[]]>(() =>
    Promise.all([api.home.maintenance.getAll(), api.home.services.getAll()])
  );

  const due = value
    ? value[0]
        .map((item) => {
          const lastDone = value[1]
            .filter((s) => s.item_id === item.id)
            .reduce<string | null>((latest, s) => (!latest || s.service_on > latest ? s.service_on : latest), null);
          const nextDue = lastDone && item.interval_months ? addMonths(lastDone, item.interval_months) : null;
          return { item, nextDue };
        })
        .filter((r): r is { item: MaintenanceItem; nextDue: string } => r.nextDue !== null && dueState(r.nextDue) !== "ok")
        .sort((a, b) => a.nextDue.localeCompare(b.nextDue))
    : [];

  return (
    <Card title="Home upkeep" more={{ href: "/maintenance", label: "Maintenance" }}>
      {failed ? (
        <Note>Couldn&apos;t load maintenance.</Note>
      ) : value === null ? (
        <Note>Loading…</Note>
      ) : value[0].length === 0 ? (
        <Note>
          Nothing tracked yet. <Link href="/maintenance">Add your furnace, gutters and more →</Link>
        </Note>
      ) : due.length === 0 ? (
        <Note>Nothing due in the next 30 days.</Note>
      ) : (
        due.slice(0, LIMIT).map(({ item, nextDue }) => (
          <Link key={item.id} href="/maintenance" className="week-row week-row--link week-row--single">
            <span className="week-items">
              <span className="week-text">{item.title}</span>
              <span className={dueState(nextDue) === "overdue" ? "week-gap" : "week-time"}>
                {dueState(nextDue) === "overdue" ? "Overdue since" : "Due"} {formatDate(nextDue)}
              </span>
            </span>
          </Link>
        ))
      )}
    </Card>
  );
};

// ── Goals ──
export const GoalsCard = () => {
  const { value: entries, failed } = useLoad<Entry[]>(() => api.lists.entries.getAll());
  const goals = (entries ?? []).filter((e) => e.kind === "goal" && !e.archived);
  return (
    <Card title="Goals" more={{ href: "/goals", label: "Goals" }}>
      {failed ? (
        <Note>Couldn&apos;t load your goals.</Note>
      ) : entries === null ? (
        <Note>Loading…</Note>
      ) : goals.length === 0 ? (
        <Note>
          No goals yet. <Link href="/goals">Add one →</Link>
        </Note>
      ) : (
        goals.slice(0, LIMIT).map((goal) => (
          <Link key={goal.id} href="/goals" className="week-row week-row--link week-row--single">
            <span className="week-text">{goal.title}</span>
          </Link>
        ))
      )}
    </Card>
  );
};

// ── Brain Dump: what's waiting to be sorted ──
export const BrainDumpCard = () => {
  const { value: items, failed } = useLoad<DumpItem[]>(() => api.lists.dump.getAll(), COUNTS_EVENT);
  const waiting = (items ?? [])
    .filter((i) => i.state === "open")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <Card title={waiting.length ? `Brain Dump · ${waiting.length} to sort` : "Brain Dump"} more={{ href: "/brain-dump", label: "Sort" }}>
      {failed ? (
        <Note>Couldn&apos;t load your Brain Dump.</Note>
      ) : items === null ? (
        <Note>Loading…</Note>
      ) : waiting.length === 0 ? (
        <Note>All sorted.</Note>
      ) : (
        waiting.slice(0, LIMIT).map((item) => (
          <Link key={item.id} href="/brain-dump" className="week-row week-row--link week-row--single">
            <span className="week-text">{item.text}</span>
          </Link>
        ))
      )}
    </Card>
  );
};
