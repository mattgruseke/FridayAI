"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import api from "../api/client";
import type {
  CalendarEvent,
  CalendarFeed,
  ChildcareOverride,
  ChildcarePerson,
  ChildcareSchedule,
  FeedEvent,
  Item,
  PlanDay,
  PlannerSettings,
} from "../api/client";
import {
  addDays,
  formatTime,
  gapsIn,
  holidaysOn,
  planFor,
  startOfWeek,
  toMinutes,
} from "../config/familyCalendar";
import { fromDateString, today } from "../config/homeRecords";
import { childcareUnplanned, DINNER_PLAN_LABELS, rangeLabel } from "../config/weeklyPlan";
import "./WeekCards.css";

// The next seven days on the Dashboard, three ways: what's on the calendar, who has the
// kids, and what's for dinner. Each is its own widget (one row per day, so the week
// reads at a glance: "who's watching Miles on Thursday?"), linking to where it's
// planned. useWeekData loads what all three need, once.

const DAYS = 7;
const MAX_PER_DAY = 3;

type Line = { key: string; time: string | null; title: string; color?: string };

// A task belongs on the calendar on its scheduled day, or on its due day if it repeats.
const calendarDate = (task: Item) => task.scheduled_on ?? (task.repeat_unit ? (task.due_on ?? null) : null);

const dayLabel = (date: string, start: string) => {
  if (date === start) return "Today";
  if (date === addDays(start, 1)) return "Tomorrow";
  return fromDateString(date).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
};

type Data = {
  events: CalendarEvent[];
  tasks: Item[];
  feeds: CalendarFeed[];
  feedEvents: FeedEvent[];
  people: ChildcarePerson[];
  schedules: ChildcareSchedule[];
  overrides: ChildcareOverride[];
  planDays: PlanDay[];
  settings: PlannerSettings | null;
};

const EMPTY: Data = {
  events: [],
  tasks: [],
  feeds: [],
  feedEvents: [],
  people: [],
  schedules: [],
  overrides: [],
  planDays: [],
  settings: null,
};

export type WeekData = {
  start: string;
  dates: string[];
  data: Data;
  loaded: boolean;
};

export function useWeekData(enabled: boolean): WeekData {
  const start = useMemo(() => today(), []);
  const dates = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(start, i)), [start]);
  const end = dates[dates.length - 1];
  const [data, setData] = useState<Data>(EMPTY);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!enabled || loaded) return;
    // Each source on its own, so one that fails (say an outside calendar) doesn't
    // blank the rest.
    const merge = (part: Partial<Data>) => setData((prev) => ({ ...prev, ...part }));
    const quiet = <T,>(promise: Promise<T>, fallback: T) => promise.catch(() => fallback);
    Promise.all([
      quiet(api.calendar.events.getAll(), []).then((events) => merge({ events })),
      quiet(api.items.getAll({ upcoming: true }), []).then((tasks) => merge({ tasks })),
      quiet(api.calendar.feeds.getAll(), []).then((feeds) => merge({ feeds })),
      quiet(api.calendar.feedEvents(start, end), { events: [], failed: [] }).then((r) => merge({ feedEvents: r.events })),
      quiet(api.calendar.people.getAll(), []).then((people) => merge({ people })),
      quiet(api.calendar.schedules.getAll(), []).then((schedules) => merge({ schedules })),
      quiet(api.calendar.overrides.getAll(), []).then((overrides) => merge({ overrides })),
      quiet(api.planner.days.getAll(), []).then((planDays) => merge({ planDays })),
      quiet(api.planner.settings.getAll(), []).then((rows) => merge({ settings: rows[0] ?? null })),
    ]).finally(() => setLoaded(true));
  }, [enabled, loaded, start, end]);

  return { start, dates, data, loaded };
}

const Loading = ({ title }: { title: string }) => (
  <section className="week-card">
    <div className="week-head">
      <h2 className="week-title">{title}</h2>
    </div>
    <p className="week-loading">Loading…</p>
  </section>
);

// ── What's on ──
export const ComingUpCard = ({ week }: { week: WeekData }) => {
  const { start, dates, data, loaded } = week;
  const end = dates[dates.length - 1];
  const linesByDate = useMemo(() => {
    const map = new Map<string, Line[]>();
    const add = (date: string, line: Line) => {
      if (date < start || date > end) return;
      map.set(date, [...(map.get(date) ?? []), line]);
    };
    for (const date of dates) holidaysOn(date).forEach((title) => add(date, { key: `h-${title}`, time: null, title }));
    for (const e of data.events) add(e.event_on, { key: `e-${e.id}`, time: e.start_time?.slice(0, 5) ?? null, title: e.title });
    const feedColor = new Map(data.feeds.map((f) => [f.id, f.color]));
    for (const e of data.feedEvents) {
      if (feedColor.has(e.feed_id)) {
        add(e.date, { key: `f-${e.id}`, time: e.start_time, title: e.title, color: feedColor.get(e.feed_id) });
      }
    }
    for (const t of data.tasks) {
      const date = calendarDate(t);
      if (date && !t.done) add(date, { key: `t-${t.id}`, time: t.scheduled_time?.slice(0, 5) ?? null, title: t.title });
    }
    // All-day first, then by time.
    map.forEach((lines) => lines.sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "")));
    return map;
  }, [data, dates, start, end]);

  if (!loaded) return <Loading title="Coming up" />;

  return (
    <section className="week-card">
      <div className="week-head">
        <h2 className="week-title">Coming up</h2>
        <Link href="/calendar?view=events" className="week-more">
          Calendar →
        </Link>
      </div>
      {dates.map((date) => {
        const lines = linesByDate.get(date) ?? [];
        return (
          <div key={date} className={`week-row${date === start ? " week-row--today" : ""}`}>
            <span className="week-day">{dayLabel(date, start)}</span>
            <span className="week-items">
              {lines.length === 0 && <span className="week-empty">Free</span>}
              {lines.slice(0, MAX_PER_DAY).map((line) => (
                <span key={line.key} className="week-item">
                  {line.color && <span className="week-dot" style={{ background: line.color }} />}
                  {line.time && <span className="week-time">{formatTime(line.time)}</span>}
                  <span className="week-text">{line.title}</span>
                </span>
              ))}
              {lines.length > MAX_PER_DAY && <span className="week-empty">+{lines.length - MAX_PER_DAY} more</span>}
            </span>
          </div>
        );
      })}
    </section>
  );
};

// ── Who has the kids ──
export const ChildcareCard = ({ week }: { week: WeekData }) => {
  const { start, dates, data, loaded } = week;
  const personById = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data.people]);

  if (!loaded) return <Loading title="Who has the kids" />;

  const head = (
    <div className="week-head">
      <h2 className="week-title">Who has the kids</h2>
      <Link href="/calendar?view=childcare" className="week-more">
        Childcare →
      </Link>
    </div>
  );

  if (data.people.length === 0 && data.schedules.length === 0) {
    return (
      <section className="week-card">
        {head}
        <p className="week-loading">
          No childcare set up yet. <Link href="/calendar?view=childcare">Add who looks after the kids →</Link>
          <br />
          No kids at home? Hide this with Customize.
        </p>
      </section>
    );
  }

  return (
    <section className="week-card">
      {head}
      {dates.map((date) => {
        const care = planFor(date, data.schedules, data.overrides);
        const gaps = gapsIn(care);
        const unplanned = childcareUnplanned(date, care, data.schedules);
        return (
          <div key={date} className={`week-row${date === start ? " week-row--today" : ""}`}>
            <span className="week-day">{dayLabel(date, start)}</span>
            <span className="week-items">
              {care.blocks.length === 0 && gaps.length === 0 && (
                <span className="week-empty">{unplanned ? "Not set" : "—"}</span>
              )}
              {care.blocks.map((block, i) => {
                const person = personById.get(block.person_id);
                return (
                  <span key={i} className="week-item">
                    <span className="week-dot" style={{ background: person?.color ?? "var(--muted)" }} />
                    <span className="week-text">{person?.name ?? "Someone"}</span>
                    <span className="week-time">{rangeLabel(toMinutes(block.start), toMinutes(block.end))}</span>
                  </span>
                );
              })}
              {gaps.map((gap) => (
                <span key={`gap-${gap.start}`} className="week-item week-gap">
                  Nobody {rangeLabel(gap.start, gap.end)}
                </span>
              ))}
            </span>
          </div>
        );
      })}
    </section>
  );
};

// ── Dinner ──
export const DinnersCard = ({ week }: { week: WeekData }) => {
  const { start, dates, data, loaded } = week;
  const dayByDate = useMemo(() => new Map(data.planDays.map((d) => [d.plan_on, d])), [data.planDays]);
  const parentName = (id: string | null) => data.settings?.parents.find((p) => p.id === id)?.name ?? null;

  if (!loaded) return <Loading title="Dinners" />;

  return (
    <section className="week-card">
      <div className="week-head">
        <h2 className="week-title">Dinners</h2>
        <Link href={`/calendar?view=plan&week=${startOfWeek(start)}`} className="week-more">
          Weekly plan →
        </Link>
      </div>
      {dates.map((date) => {
        const dinner = dayByDate.get(date)?.dinner;
        const plan = dinner?.plan && dinner.plan !== "undecided" ? DINNER_PLAN_LABELS[dinner.plan] : null;
        const who = parentName(dinner?.owner ?? null);
        const parts = [plan, dinner?.meal, who].filter(Boolean);
        return (
          <Link
            key={date}
            href={`/calendar?view=plan&week=${startOfWeek(date)}`}
            className={`week-row week-row--link${date === start ? " week-row--today" : ""}`}
          >
            <span className="week-day">{dayLabel(date, start)}</span>
            <span className="week-items">
              {parts.length === 0 ? (
                <span className="week-empty">Not decided</span>
              ) : (
                <span className="week-text">{parts.join(" · ")}</span>
              )}
            </span>
          </Link>
        );
      })}
    </section>
  );
};
