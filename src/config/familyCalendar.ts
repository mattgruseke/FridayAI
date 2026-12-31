// Shared options and date logic for the family calendar page.

import { BUS } from "@/api/client";
import type {
  ChildcareBlock,
  ChildcareOverride,
  ChildcarePerson,
  ChildcareSchedule,
  Item,
  ItemStatus,
  Kid,
} from "@/api/client";
import { fromDateString, toDateString } from "./homeRecords";

// Indexed by weekday number, 0 = Sunday, which is how schedules store them.
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// The order weeks are shown in: Monday first, ending on the weekend.
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

// `ink` is the text color that reads on top of the swatch.
export const PERSON_COLORS = [
  { hex: "#C4A063", ink: "#201705" },
  { hex: "#3B6AA8", ink: "#FFFFFF" },
  { hex: "#4E8A64", ink: "#FFFFFF" },
  { hex: "#7D5BA6", ink: "#FFFFFF" },
  { hex: "#B5597A", ink: "#FFFFFF" },
  { hex: "#2F8291", ink: "#FFFFFF" },
  { hex: "#B9682F", ink: "#FFFFFF" },
  { hex: "#64748B", ink: "#FFFFFF" },
];

// Colors for outside calendars (Google etc.), blue first.
export const FEED_COLORS = PERSON_COLORS.slice(1).map((c) => c.hex);

export const inkFor = (hex: string) => PERSON_COLORS.find((c) => c.hex === hex)?.ink ?? "#FFFFFF";

// Offered when adding who looks after the kids, after the two parents' own names.
export const SUGGESTED_PEOPLE = ["Nanny", "Babysitter", "Grandma", "Grandpa"];
export const SUGGESTED_PLACES = ["School", "Preschool", "Daycare", "After-school care"];

export const DEFAULT_COVERAGE = { start: "07:00", end: "18:00", days: [1, 2, 3, 4, 5] };

// ─── Dates and times ───────────────────────────────────────────────────────

export const addDays = (date: string, days: number) => {
  const d = fromDateString(date);
  d.setDate(d.getDate() + days);
  return toDateString(d);
};

export const weekdayOf = (date: string) => fromDateString(date).getDay();

// The Monday on or before this date.
export const startOfWeek = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7));

// The days of this date's week, Monday first.
export const weekDates = (date: string, count = 7) => {
  const start = startOfWeek(date);
  return Array.from({ length: count }, (_, i) => addDays(start, i));
};

// The Saturdays of `count` weekends, starting with the one in this date's week.
export const weekendsFrom = (date: string, count: number) => {
  const saturday = addDays(startOfWeek(date), 5);
  return Array.from({ length: count }, (_, i) => addDays(saturday, i * 7));
};

// "This weekend", "Next weekend", "In 3 weeks", "Last weekend", "2 weeks ago"
export const weekendLabel = (saturday: string, now: string) => {
  const weeks = Math.round(
    (fromDateString(startOfWeek(saturday)).getTime() - fromDateString(startOfWeek(now)).getTime()) / (7 * 86400000)
  );
  if (weeks === 0) return "This weekend";
  if (weeks === 1) return "Next weekend";
  if (weeks === -1) return "Last weekend";
  return weeks > 0 ? `In ${weeks} weeks` : `${-weeks} weeks ago`;
};

export const startOfMonth = (date: string) => `${date.slice(0, 7)}-01`;

export const addMonthsToMonth = (monthStart: string, months: number) => {
  const d = fromDateString(monthStart);
  return toDateString(new Date(d.getFullYear(), d.getMonth() + months, 1));
};

export const datesInMonth = (monthStart: string) => {
  const nextMonth = addMonthsToMonth(monthStart, 1);
  const dates: string[] = [];
  for (let d = monthStart; d < nextMonth; d = addDays(d, 1)) dates.push(d);
  return dates;
};

// Whole weeks, Monday first, that cover the month.
export const monthGrid = (monthStart: string) => {
  const last = addDays(addMonthsToMonth(monthStart, 1), -1);
  const dates: string[] = [];
  for (let d = startOfWeek(monthStart); d <= addDays(startOfWeek(last), 6); d = addDays(d, 1)) dates.push(d);
  return dates;
};

export const formatMonth = (monthStart: string) =>
  fromDateString(monthStart).toLocaleDateString(undefined, { month: "long", year: "numeric" });

export const formatDay = (date: string) =>
  fromDateString(date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

export const isValidTime = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Postgres time columns come back as HH:MM:SS.
export const normalizeTime = (value: string) => value.slice(0, 5);

export const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

export const fromMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export const formatTime = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
};

// "Thu, Nov 5, 8:00 AM"
export const formatScheduled = (date: string, time: string | null) => {
  const day = fromDateString(date).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return time ? `${day}, ${formatTime(normalizeTime(time))}` : day;
};

// Booking a task marks it Scheduled, and taking the booking off undoes that. Moving
// an existing booking leaves the status alone, since it may have been set on purpose.
export const statusForSchedule = (item: Item, date: string | null): ItemStatus => {
  if (date && !item.scheduled_on) return "scheduled";
  if (!date && item.status === "scheduled") return "not_started";
  return item.status;
};

export const formatHours = (minutes: number) => {
  const hours = Math.round((minutes / 60) * 100) / 100;
  return `${hours} ${hours === 1 ? "hr" : "hrs"}`;
};

// "in 3 weeks", "tomorrow", "today"
export const formatCountdown = (date: string, now: string) => {
  const days = Math.round((fromDateString(date).getTime() - fromDateString(now).getTime()) / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days < 7) return `in ${days} days`;
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? "in 1 week" : `in ${weeks} weeks`;
};

// ─── US holidays ───────────────────────────────────────────────────────────

const nthWeekday = (year: number, month: number, weekday: number, n: number) => {
  const first = new Date(year, month, 1).getDay();
  return toDateString(new Date(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7));
};

const lastWeekday = (year: number, month: number, weekday: number) => {
  const last = new Date(year, month + 1, 0);
  return toDateString(new Date(year, month, last.getDate() - ((last.getDay() - weekday + 7) % 7)));
};

// The Gregorian computus.
const easter = (year: number) => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toDateString(new Date(year, month - 1, day));
};

const holidayCache = new Map<number, { date: string; title: string }[]>();

export const holidaysInYear = (year: number) => {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const fixed = (month: number, day: number) => toDateString(new Date(year, month, day));
  const holidays = [
    { date: fixed(0, 1), title: "New Year's Day" },
    { date: nthWeekday(year, 0, 1, 3), title: "Martin Luther King Jr. Day" },
    { date: fixed(1, 14), title: "Valentine's Day" },
    { date: nthWeekday(year, 1, 1, 3), title: "Presidents' Day" },
    { date: easter(year), title: "Easter" },
    { date: nthWeekday(year, 4, 0, 2), title: "Mother's Day" },
    { date: lastWeekday(year, 4, 1), title: "Memorial Day" },
    { date: nthWeekday(year, 5, 0, 3), title: "Father's Day" },
    { date: fixed(5, 19), title: "Juneteenth" },
    { date: fixed(6, 4), title: "Independence Day" },
    { date: nthWeekday(year, 8, 1, 1), title: "Labor Day" },
    { date: nthWeekday(year, 9, 1, 2), title: "Columbus Day" },
    { date: fixed(9, 31), title: "Halloween" },
    { date: fixed(10, 11), title: "Veterans Day" },
    { date: nthWeekday(year, 10, 4, 4), title: "Thanksgiving" },
    { date: fixed(11, 24), title: "Christmas Eve" },
    { date: fixed(11, 25), title: "Christmas Day" },
    { date: fixed(11, 31), title: "New Year's Eve" },
  ];
  holidayCache.set(year, holidays);
  return holidays;
};

export const holidaysOn = (date: string) =>
  holidaysInYear(Number(date.slice(0, 4)))
    .filter((h) => h.date === date)
    .map((h) => h.title);

// ─── Childcare ─────────────────────────────────────────────────────────────

// Why a list of blocks can't be saved, or null if it's fine. Two kids can be in
// different places at once, but one kid can't.
export const blocksProblem = (blocks: ChildcareBlock[]) => {
  const lastEnd = new Map<string, number>();
  for (const block of [...blocks].sort((a, b) => toMinutes(a.start) - toMinutes(b.start))) {
    if (!block.person_id) return "Pick who's covering each time block";
    if (!isValidTime(block.start) || !isValidTime(block.end)) return "Enter a start and end time for each block";
    if (toMinutes(block.start) >= toMinutes(block.end)) return "Each block has to end after it starts";
    const kid = block.kid_id ?? "";
    if (toMinutes(block.start) < (lastEnd.get(kid) ?? 0)) return "Time blocks can't overlap";
    lastEnd.set(kid, toMinutes(block.end));
  }
  return null;
};

export type Range = { start: number; end: number };

// What a day's childcare is judged against: the kids, and when a parent is free anyway.
// parentIds are the parents' own childcare entries.
export type CareContext = { kids: Kid[]; free: Range[]; parentIds: string[] };

export type DayPlan = CareContext & {
  blocks: ChildcareBlock[];
  // The hours that need someone, or null when the day doesn't count toward gaps.
  coverage: Range | null;
  override: ChildcareOverride | null;
};

export const scheduleOn = (date: string, schedules: ChildcareSchedule[]) =>
  schedules.reduce<ChildcareSchedule | null>(
    (latest, s) =>
      s.effective_from <= date && (!latest || s.effective_from > latest.effective_from) ? s : latest,
    null
  );

export const planFor = (
  date: string,
  schedules: ChildcareSchedule[],
  overrides: ChildcareOverride[],
  { kids, free, parentIds }: CareContext = { kids: [], free: [], parentIds: [] }
): DayPlan => {
  const weekday = weekdayOf(date);
  const schedule = scheduleOn(date, schedules);
  const override = overrides.find((o) => o.on_date === date) ?? null;
  const blocks: ChildcareBlock[] = override
    ? override.blocks
    : (schedule?.blocks.filter((b) => b.weekday === weekday) ?? []).map(({ weekday: _, ...block }) => block);
  return {
    kids,
    free,
    parentIds,
    blocks: [...blocks].sort((a, b) => toMinutes(a.start) - toMinutes(b.start)),
    coverage:
      schedule && schedule.coverage_days.includes(weekday)
        ? { start: toMinutes(schedule.coverage_start), end: toMinutes(schedule.coverage_end) }
        : null,
    override,
  };
};

export const blocksForKid = (blocks: ChildcareBlock[], kidId: string) =>
  blocks.filter((b) => !b.kid_id || b.kid_id === kidId);

export const joinNames = (names: string[]) =>
  names.length < 3 ? names.join(" & ") : `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;

// The day split by kid, with kids who have the same day together. Before any kids are
// named it's one group with no names. Kids since removed only show on days they were in.
export type KidGroup = { key: string; names: string[]; blocks: ChildcareBlock[] };

export const kidGroups = ({ kids, blocks }: Pick<DayPlan, "kids" | "blocks">): KidGroup[] => {
  const shown = kids.filter((k) => !k.archived || blocks.some((b) => b.kid_id === k.id));
  if (shown.length === 0) return [{ key: "all", names: [], blocks }];
  const groups = new Map<string, KidGroup>();
  for (const kid of shown) {
    const own = blocksForKid(blocks, kid.id);
    const same = JSON.stringify(own.map((b) => [b.person_id, b.start, b.end, b.at ?? null, b.takes ?? null, b.brings ?? null]));
    const group = groups.get(same);
    if (group) group.names.push(kid.name);
    else groups.set(same, { key: kid.id, names: [kid.name], blocks: own });
  }
  return [...groups.values()];
};

export type Gap = Range & { who: string };

// The stretches of a day's coverage hours when a kid has nobody booked and neither
// parent is free. A parent who picks them up has them from then until the next stop.
export const gapsIn = (plan: DayPlan): Gap[] => {
  const { coverage, free, parentIds } = plan;
  if (!coverage) return [];
  return kidGroups(plan).flatMap(({ names, blocks }) => {
    const covered = [
      ...blocks.map((b, i) => ({
        start: toMinutes(b.start),
        end:
          b.brings && parentIds.includes(b.brings)
            ? toMinutes(blocks[i + 1]?.start ?? "23:59")
            : toMinutes(b.end),
      })),
      ...free,
    ].sort((a, b) => a.start - b.start);
    const gaps: Gap[] = [];
    const who = joinNames(names);
    let cursor = coverage.start;
    for (const { start, end } of covered) {
      if (start >= coverage.end) break;
      if (start > cursor) gaps.push({ start: cursor, end: start, who });
      cursor = Math.max(cursor, end);
    }
    if (cursor < coverage.end) gaps.push({ start: cursor, end: coverage.end, who });
    return gaps;
  });
};

// "Nobody for Milo 3:00 PM–5:00 PM"
export const gapLabel = ({ start, end, who }: Gap) =>
  `${who ? `Nobody for ${who}` : "Gap"} ${formatTime(fromMinutes(start))}–${formatTime(fromMinutes(end))}`;

export const gapMinutes = (gaps: Gap[]) => gaps.reduce((sum, g) => sum + g.end - g.start, 0);

// ─── Where each kid is, and who gets them there ────────────────────────────

// People added before places were told apart go by their name.
export const isPlace = (person: Pick<ChildcarePerson, "name" | "kind">) =>
  person.kind ? person.kind === "place" : /school|day ?care|camp|kindergarten/i.test(person.name);

// Is this stop at your own house? Blocks saved before that was asked are worked out:
// a parent's always is, and so is a helper who comes over or brings them back.
export const isAtHome = (block: ChildcareBlock, person: ChildcarePerson | undefined, parentIds: string[]) => {
  if (block.at) return block.at === "home";
  if (person && isPlace(person)) return false;
  return !block.takes || block.takes === block.person_id || parentIds.includes(block.person_id);
};

// "Grandma's", or a name that already reads as a place, like "Mom's house"
export const theirPlace = (name: string) => (/['’]s\b/.test(name) ? name : `${name}'s`);

export const whereLabel = (block: ChildcareBlock, person: ChildcarePerson | undefined, parentIds: string[]) => {
  const name = person?.name ?? "Unknown";
  if (isAtHome(block, person, parentIds)) return `Home with ${name}`;
  return person && isPlace(person) ? name : theirPlace(name);
};

// One line of a day. A trip has the blocks it comes from, so changing who does it
// changes just those; `who` is null when nobody's down for it yet.
export type DayLine = {
  key: string;
  time: string;
  kids: string;
  text: string; // what happens, without who: "takes Milo to Preschool"
  // Where it starts comes from the stop before, so nobody has to enter it.
  trip: { who: string | null; route: string; from: { block: ChildcareBlock; side: "takes" | "brings" }[] } | null;
};

export const dayLines = (plan: Pick<DayPlan, "kids" | "blocks" | "parentIds">, people: ChildcarePerson[]): DayLine[] => {
  const personOf = (id: string) => people.find((p) => p.id === id);
  const shown = plan.kids.filter((k) => !k.archived || plan.blocks.some((b) => b.kid_id === k.id));
  const lines = new Map<string, { time: string; who: string | null; route: string | null; say: (kids: string) => string; kids: string[]; from: NonNullable<DayLine["trip"]>["from"] }>();

  for (const kid of shown.length > 0 ? shown : [{ id: "", name: "the kids" }]) {
    const blocks = kid.id ? blocksForKid(plan.blocks, kid.id) : plan.blocks;
    const add = (
      time: string,
      route: string | null,
      say: (kids: string) => string,
      who: string | null = null,
      source?: { block: ChildcareBlock; side: "takes" | "brings" }
    ) => {
      const key = `${time}|${who ?? ""}|${route ?? ""}|${say("")}`;
      const line = lines.get(key) ?? { time, who, route, say, kids: [], from: [] };
      line.kids.push(kid.name);
      if (source) line.from.push(source);
      lines.set(key, line);
    };

    blocks.forEach((block, i) => {
      const person = personOf(block.person_id);
      const home = isAtHome(block, person, plan.parentIds);
      const before = blocks[i - 1];
      const wasAway = !!before && before.end === block.start && !isAtHome(before, personOf(before.person_id), plan.parentIds);
      // Schedules from before kids were named never said who, so that isn't asked of them.
      const asks = !!block.kid_id;
      const until = formatTime(block.end);

      if (home && !wasAway) {
        add(block.start, null, (kids) => `${kids} home with ${person?.name ?? "someone"} until ${until}`);
      } else if (block.takes || asks) {
        const name = person?.name ?? "someone";
        const say = !home
          ? (kids: string) => `takes ${kids} to ${whereLabel(block, person, plan.parentIds)}`
          : block.takes === block.person_id
            ? (kids: string) => `brings ${kids} home, stays until ${until}`
            : (kids: string) => `brings ${kids} home to ${name}, there until ${until}`;
        const start = wasAway ? whereLabel(before, personOf(before.person_id), plan.parentIds) : "Home";
        add(block.start, `${start} → ${whereLabel(block, person, plan.parentIds)}`, say, block.takes ?? null, { block, side: "takes" });
      } else {
        add(block.start, null, (kids) => `${kids} at ${whereLabel(block, person, plan.parentIds)} until ${until}`);
      }

      const next = blocks[i + 1];
      if (!home && next?.start !== block.end && (block.brings || asks)) {
        add(block.end, `${whereLabel(block, person, plan.parentIds)} → Home`, (kids) => `brings ${kids} home`, block.brings ?? null, { block, side: "brings" });
      }
    });
  }

  return [...lines.entries()]
    .sort(([, a], [, b]) => toMinutes(a.time) - toMinutes(b.time))
    .map(([key, { time, who, route, say, kids, from }]) => ({
      key,
      time,
      kids: joinNames(kids),
      text: say(joinNames(kids)),
      trip: route ? { who, route, from } : null,
    }));
};

export const moverName = (who: string, people: ChildcarePerson[]) =>
  who === BUS ? "The bus" : (people.find((p) => p.id === who)?.name ?? "Someone");

// "Alex takes Milo to Grandma's", or "Who takes Milo to Preschool?"
export const lineText = ({ text, trip }: DayLine, people: ChildcarePerson[]) =>
  !trip ? text : trip.who ? `${moverName(trip.who, people)} ${text}` : `Who ${text}?`;

// Where each kid is at a time of day, and what happens next, going by the plan.
export const whereNow = (
  plan: DayPlan,
  people: ChildcarePerson[],
  minutes: number
): { key: string; names: string; where: string; next: DayLine | null }[] => {
  const lines = dayLines(plan, people);
  return kidGroups(plan)
    .filter((g) => g.names.length > 0 && g.blocks.length > 0)
    .map(({ key, names, blocks }) => {
      const block = blocks.find((b) => toMinutes(b.start) <= minutes && minutes < toMinutes(b.end));
      const person = block && people.find((p) => p.id === block.person_id);
      const label = block ? whereLabel(block, person, plan.parentIds) : "Home";
      const at = !block || isAtHome(block, person, plan.parentIds) ? label.replace(/^Home/, "home") : `at ${label}`;
      const next = lines.find(
        (l) => toMinutes(l.time) > minutes && l.trip?.from.some((f) => blocks.includes(f.block))
      );
      return { key, names: joinNames(names), where: at, next: next ?? null };
    });
};

// Minutes per person over a set of days. Watching two kids at once counts once.
export const minutesByPerson = (plans: DayPlan[]) => {
  const totals = new Map<string, number>();
  for (const { blocks } of plans) {
    const countedTo = new Map<string, number>();
    for (const block of blocks) {
      const end = toMinutes(block.end);
      const start = Math.max(toMinutes(block.start), countedTo.get(block.person_id) ?? 0);
      if (end <= start) continue;
      totals.set(block.person_id, (totals.get(block.person_id) ?? 0) + end - start);
      countedTo.set(block.person_id, end);
    }
  }
  return totals;
};

export const nextPersonColor = (people: ChildcarePerson[]) => {
  const used = people.filter((p) => !p.archived).map((p) => p.color);
  return (PERSON_COLORS.find((c) => !used.includes(c.hex)) ?? PERSON_COLORS[people.length % PERSON_COLORS.length]).hex;
};
