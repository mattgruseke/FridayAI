"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  dayLines,
  formatTime,
  gapLabel,
  gapsIn,
  holidaysOn,
  lineText,
  planFor,
  startOfWeek,
} from "../config/familyCalendar";
import { fromDateString, today } from "../config/homeRecords";
import { careContext, childcareUnplanned, DINNER_PLAN_LABELS } from "../config/weeklyPlan";
import KidsNow from "./KidsNow";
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

type Source = keyof Data;
const SOURCES = Object.keys(EMPTY) as Source[];

export type WeekData = {
  start: string;
  dates: string[];
  data: Data;
  loaded: boolean;
  // "ok" once a source has loaded, even if a later refresh fails: the older data stays up.
  status: Partial<Record<Source, "ok" | "failed">>;
  // Outside calendars that couldn't be read last time.
  failedFeeds: string[];
};

const STALE_AFTER = 5 * 60 * 1000;

export function useWeekData(enabled: boolean): WeekData {
  const [start, setStart] = useState(today);
  // One more day than the cards show, for when they start at tomorrow.
  const dates = useMemo(() => Array.from({ length: DAYS + 1 }, (_, i) => addDays(start, i)), [start]);
  const [data, setData] = useState<Data>(EMPTY);
  const [status, setStatus] = useState<WeekData["status"]>({});
  const [failedFeeds, setFailedFeeds] = useState<string[]>([]);
  const last = useRef({ at: 0, day: "", failed: false, busy: false });

  useEffect(() => {
    if (!enabled) return;

    const load = async () => {
      const day = today();
      last.current = { at: Date.now(), day, failed: false, busy: true };
      setStart(day);
      // Each source on its own, so one that fails or is slow (say an outside calendar)
      // doesn't hold up the rest.
      const get = async <K extends Source>(source: K, promise: Promise<Data[K]>) => {
        try {
          const value = await promise;
          setData((prev) => ({ ...prev, [source]: value }));
          setStatus((prev) => ({ ...prev, [source]: "ok" }));
        } catch {
          last.current.failed = true;
          setStatus((prev) => ({ ...prev, [source]: prev[source] ?? "failed" }));
        }
      };
      const getFeedEvents = async () => {
        try {
          const { events, failed } = await api.calendar.feedEvents(day, addDays(day, DAYS));
          const ids = failed.map((f) => f.feed_id);
          if (ids.length > 0) last.current.failed = true;
          setFailedFeeds(ids);
          // A calendar that couldn't be read keeps what it had.
          setData((prev) => ({
            ...prev,
            feedEvents: [...events, ...prev.feedEvents.filter((e) => ids.includes(e.feed_id))],
          }));
          setStatus((prev) => ({ ...prev, feedEvents: "ok" }));
        } catch {
          last.current.failed = true;
          setStatus((prev) => ({ ...prev, feedEvents: prev.feedEvents ?? "failed" }));
        }
      };
      await Promise.all([
        get("events", api.calendar.events.getAll()),
        get("tasks", api.items.getAll({ upcoming: true })),
        get("feeds", api.calendar.feeds.getAll()),
        getFeedEvents(),
        get("people", api.calendar.people.getAll()),
        get("schedules", api.calendar.schedules.getAll()),
        get("overrides", api.calendar.overrides.getAll()),
        get("planDays", api.planner.days.getAll()),
        get("settings", api.planner.settings.getAll().then((rows) => rows[0] ?? null)),
      ]);
      last.current.busy = false;
    };

    // Coming back to the app: reload after a while away, after a failure, or on a new day.
    const refresh = () => {
      const { at, day, failed, busy } = last.current;
      if (busy || document.visibilityState !== "visible") return;
      if (failed || day !== today() || Date.now() - at > STALE_AFTER) load();
    };
    // Left open past midnight.
    const timer = setInterval(() => {
      if (last.current.day !== today()) refresh();
    }, 60000);

    if (last.current.at === 0) load();
    else refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled]);

  return { start, dates, data, loaded: SOURCES.every((s) => status[s]), status, failedFeeds };
}

// The seven days a card shows: from tomorrow when the Today card has today covered.
const cardDates = (dates: string[], skipToday: boolean) => (skipToday ? dates.slice(1) : dates.slice(0, DAYS));

// Everything on the calendar on a date: all-day first, then by time.
export const linesOn = (date: string, data: Data): Line[] => {
  const feedColor = new Map(data.feeds.map((f) => [f.id, f.color]));
  const lines: Line[] = [
    ...holidaysOn(date).map((title) => ({ key: `h-${title}`, time: null, title })),
    ...data.events
      .filter((e) => e.event_on === date)
      .map((e) => ({ key: `e-${e.id}`, time: e.start_time?.slice(0, 5) ?? null, title: e.title })),
    ...data.feedEvents
      .filter((e) => e.date === date && feedColor.has(e.feed_id))
      .map((e) => ({ key: `f-${e.id}`, time: e.start_time, title: e.title, color: feedColor.get(e.feed_id) })),
    ...data.tasks
      .filter((t) => !t.done && calendarDate(t) === date)
      .map((t) => ({ key: `t-${t.id}`, time: t.scheduled_time?.slice(0, 5) ?? null, title: t.title })),
  ];
  return lines.sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
};

// The kids' day on a date, around the parents' own.
export const careOn = (date: string, data: Data) =>
  planFor(
    date,
    data.schedules,
    data.overrides,
    careContext(date, data.planDays.find((d) => d.plan_on === date), data.settings)
  );

type CardProps = { week: WeekData; skipToday?: boolean };

const Loading = ({ title }: { title: string }) => (
  <section className="week-card">
    <div className="week-head">
      <h2 className="week-title">{title}</h2>
    </div>
    <p className="week-loading">Loading…</p>
  </section>
);

// ── What's on ──
export const ComingUpCard = ({ week, skipToday = false }: CardProps) => {
  const { start, data, loaded } = week;
  const dates = cardDates(week.dates, skipToday);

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
        const lines = linesOn(date, data);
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
export const ChildcareCard = ({ week, skipToday = false }: CardProps) => {
  const { start, data, loaded } = week;
  const dates = cardDates(week.dates, skipToday);

  if (!loaded) return <Loading title="Who has the kids" />;

  const head = (
    <div className="week-head">
      <h2 className="week-title">Who has the kids</h2>
      <Link href="/calendar?view=childcare" className="week-more">
        Childcare →
      </Link>
    </div>
  );

  if (data.schedules.length === 0 && data.overrides.length === 0) {
    return (
      <section className="week-card">
        {head}
        <p className="week-loading">
          Nothing set up yet. <Link href="/calendar?view=childcare">Say where each kid goes and who takes them →</Link>
          <br />
          No kids at home? Hide this with Customize.
        </p>
      </section>
    );
  }

  return (
    <section className="week-card">
      {head}
      {!skipToday && <KidsNow plan={careOn(start, data)} people={data.people} />}
      {dates.map((date) => {
        const care = careOn(date, data);
        const gaps = gapsIn(care);
        const unplanned = childcareUnplanned(date, care, data.schedules);
        return (
          <div key={date} className={`week-row${date === start ? " week-row--today" : ""}`}>
            <span className="week-day">{dayLabel(date, start)}</span>
            <span className="week-items">
              {care.blocks.length === 0 && gaps.length === 0 && (
                <span className="week-empty">{unplanned ? "Not set" : care.kids.length > 0 ? "Home" : "—"}</span>
              )}
              {dayLines(care, data.people).map((line) => (
                <span key={line.key} className={`week-handoff${line.trip && !line.trip.who ? " week-gap" : ""}`}>
                  <span className="week-time">{formatTime(line.time)}</span> {lineText(line, data.people)}
                </span>
              ))}
              {gaps.map((gap) => (
                <span key={`gap-${gap.who}-${gap.start}`} className="week-item week-gap">
                  {gapLabel(gap)}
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
export const DinnersCard = ({ week, skipToday = false }: CardProps) => {
  const { start, data, loaded } = week;
  const dates = cardDates(week.dates, skipToday);
  const dayByDate = useMemo(() => new Map(data.planDays.map((d) => [d.plan_on, d])), [data.planDays]);
  const parentName = (id: string | null) => data.settings?.parents.find((p) => p.id === id)?.name ?? null;

  if (!loaded) return <Loading title="Dinners" />;

  return (
    <section className="week-card">
      <div className="week-head">
        <h2 className="week-title">Dinners</h2>
        <Link href={`/calendar?view=plan&week=${startOfWeek(dates[0])}`} className="week-more">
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
