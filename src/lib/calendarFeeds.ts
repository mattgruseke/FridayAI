// Outside calendars (Google, Apple, Outlook) shown read-only on /calendar. Each feed
// is a private .ics link the calendar app gives out; the server fetches it, expands
// repeating events, and hands back the ones in the range asked for. Nothing from the
// feed is stored: it's read fresh (cached a few minutes), so edits in Google show up.

import ICAL from "ical.js";
import { recordStore, text } from "@/lib/recordStore";
import type { ParseResult } from "@/lib/recordStore";
import type { CalendarFeed, CalendarFeedInput, FeedEvent } from "@/api/client";
import { FEED_COLORS } from "@/config/familyCalendar";

export const feedStore = recordStore<CalendarFeed, CalendarFeedInput>("calendar", "calendar_feeds");

// Only calendar services: the server fetches these links, so it mustn't be pointed at
// anything else.
const ALLOWED_HOSTS = [/^calendar\.google\.com$/, /^([a-z0-9-]+\.)*icloud\.com$/, /^outlook\.(office365|live)\.com$/];

export const normalizeFeedUrl = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const raw = value.trim().replace(/^webcals?:\/\//i, "https://");
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (!ALLOWED_HOSTS.some((host) => host.test(url.hostname))) return null;
    return url.toString().slice(0, 2000);
  } catch {
    return null;
  }
};

export const parseFeed = async (body: Record<string, unknown>): Promise<ParseResult<CalendarFeedInput>> => {
  const name = text(body.name, 80);
  if (!name) return { ok: false, error: "Give the calendar a name" };
  const url = normalizeFeedUrl(body.url);
  if (!url) {
    return { ok: false, error: "Paste the calendar's secret iCal address (from Google, Apple or Outlook calendar settings)" };
  }
  const color = FEED_COLORS.includes(body.color as string) ? (body.color as string) : FEED_COLORS[0];
  return { ok: true, data: { name, url, color } };
};

// The link is a password to that calendar; the page only needs to know which one it is.
export const maskFeed = (feed: CalendarFeed): CalendarFeed => {
  try {
    return { ...feed, url: new URL(feed.url).hostname };
  } catch {
    return { ...feed, url: "" };
  }
};

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_OCCURRENCES = 3000; // per repeating event, so a daily event from 2009 can't stall us
const MAX_DAYS_SPANNED = 31;

const fetchIcs = async (url: string): Promise<string> => {
  const res = await fetch(url, { next: { revalidate: 300 }, redirect: "error" });
  if (!res.ok) throw new Error(`The calendar link answered ${res.status}`);
  const body = await res.text();
  if (body.length > MAX_BYTES) throw new Error("That calendar is too big to show");
  if (!body.includes("BEGIN:VCALENDAR")) throw new Error("That link isn't a calendar");
  return body;
};

const pad = (n: number) => String(n).padStart(2, "0");
const dateOf = (t: ICAL.Time) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;
const nextDay = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

// A moment, as a date and HH:MM on the viewer's clock.
const localParts = (jsDate: Date, timeZone: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(jsDate)
      .map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
};

const isCancelled = (component: ICAL.Component) =>
  String(component.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED";

// Events from one .ics file that touch [from, to] (YYYY-MM-DD, inclusive), on the
// viewer's clock (timeZone, e.g. "America/New_York").
export const eventsFromIcs = (
  ics: string,
  feedId: string,
  from: string,
  to: string,
  timeZone: string
): FeedEvent[] => {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  for (const zone of calendar.getAllSubcomponents("vtimezone")) {
    const tzid = String(zone.getFirstPropertyValue("tzid") ?? "");
    if (tzid && !ICAL.TimezoneService.has(tzid)) ICAL.TimezoneService.register(zone);
  }

  // Changed single occurrences of a repeating event come as their own VEVENT with a
  // RECURRENCE-ID; tie them to the event they change.
  const masters = new Map<string, ICAL.Event>();
  const loose: ICAL.Event[] = [];
  const exceptions: ICAL.Event[] = [];
  for (const component of calendar.getAllSubcomponents("vevent")) {
    const event = new ICAL.Event(component);
    if (event.isRecurrenceException()) exceptions.push(event);
    else if (event.uid && !masters.has(event.uid)) masters.set(event.uid, event);
    else loose.push(event);
  }
  for (const exception of exceptions) {
    const master = masters.get(exception.uid);
    if (master) master.relateException(exception);
    else loose.push(exception);
  }

  const out: FeedEvent[] = [];
  const rangeEnd = ICAL.Time.fromDateString(nextDay(to));
  // Start a day early so time-zone shifts can't drop an event that lands on `from`.
  const rangeStart = ICAL.Time.fromDateString(from);
  rangeStart.adjust(-1, 0, 0, 0);

  const add = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null, key: string) => {
    if (isCancelled(item.component)) return;
    const base = {
      feed_id: feedId,
      title: item.summary || "(No title)",
      location: item.location || null,
    };
    if (start.isDate) {
      // All day: show on every day it covers (the end date is the day after).
      let day = dateOf(start);
      const last = end ? dateOf(end) : nextDay(day);
      for (let i = 0; i < MAX_DAYS_SPANNED && (i === 0 || day < last); i++) {
        if (day >= from && day <= to) {
          out.push({ ...base, id: `${feedId}:${key}:${day}`, date: day, start_time: null, end_time: null });
        }
        day = nextDay(day);
      }
      return;
    }
    const s = localParts(start.toJSDate(), timeZone);
    const e = end ? localParts(end.toJSDate(), timeZone) : null;
    if (s.date < from || s.date > to) return;
    out.push({
      ...base,
      id: `${feedId}:${key}`,
      date: s.date,
      start_time: s.time,
      end_time: e && e.date === s.date ? e.time : null,
    });
  };

  for (const event of [...masters.values(), ...loose]) {
    if (!event.startDate) continue;
    if (!event.isRecurring()) {
      if (event.startDate.compare(rangeEnd) < 0 && (event.endDate ?? event.startDate).compare(rangeStart) >= 0) {
        add(event, event.startDate, event.endDate, `${event.uid}:${event.startDate.toString()}`);
      }
      continue;
    }
    const iterator = event.iterator();
    for (let i = 0, next = iterator.next(); next && i < MAX_OCCURRENCES; i++, next = iterator.next()) {
      if (next.compare(rangeEnd) >= 0) break;
      const details = event.getOccurrenceDetails(next);
      if (details.endDate.compare(rangeStart) < 0) continue;
      add(details.item, details.startDate, details.endDate, `${event.uid}:${next.toString()}`);
    }
  }

  return out;
};

export const feedEvents = async (feed: CalendarFeed, from: string, to: string, timeZone: string) =>
  eventsFromIcs(await fetchIcs(feed.url), feed.id, from, to, timeZone);
