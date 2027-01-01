// Options and rules for the weekly plan: what a day needs, and what to flag.

import type {
  ChildcarePerson,
  ChildcareSchedule,
  DinnerPlan,
  ParentId,
  PlanDay,
  PlannerDinner,
  PlannerLocation,
  PlannerParent,
  PlannerSettingsInput,
  PlannerWork,
} from "@/api/client";
import {
  dayLines,
  DEFAULT_COVERAGE,
  formatTime,
  fromMinutes,
  gapLabel,
  gapsIn,
  joinNames,
  kidGroups,
  lineText,
  PERSON_COLORS,
  scheduleOn,
  toMinutes,
  weekdayOf,
} from "./familyCalendar";
import type { CareContext, DayPlan } from "./familyCalendar";

// Where a new household starts. Parents get the partners' first names from Profile
// (in the order they joined), or "Me" and "Partner" until there are names. Both stay
// editable in the Weekly plan settings.
export const defaultPlannerSettings = (names: string[] = []): PlannerSettingsInput => ({
  parents: [
    { id: "parent_1", name: names[0] || "Me" },
    { id: "parent_2", name: names[1] || "Partner" },
  ],
  locations: [
    { id: "office", name: "Office", kind: "commute", color: "#3B6AA8", archived: false },
    { id: "work-from-home", name: "Work from home", kind: "home", color: "#4E8A64", archived: false },
    { id: "off", name: "Off", kind: "off", color: "#64748B", archived: false },
  ],
  standard_days: [],
});

export const DEFAULT_PLANNER_SETTINGS = defaultPlannerSettings();

export const DINNER_PLAN_LABELS: Record<DinnerPlan, string> = {
  cook: "Cook",
  leftovers: "Leftovers",
  pickup: "Pick up",
  delivery: "Delivery",
  eat_out: "Eat out",
  undecided: "Undecided",
};

// Dinners that fall to someone. Leftovers and eating out don't need a named owner.
const NEEDS_OWNER: DinnerPlan[] = ["cook", "pickup", "delivery"];
// Dinners that someone has to be around to handle.
const OWNER_MUST_BE_HOME: DinnerPlan[] = ["cook"];

export const emptyDinner = (): PlannerDinner => ({ plan: null, meal: null, meal_id: null, owner: null, home: {} });

export const emptyWork = (): PlannerWork => ({
  location_id: null,
  commute: null,
  leave_at: null,
  start: null,
  end: null,
  home_at: null,
});

export const rangeLabel = (start: number, end: number) =>
  `${formatTime(fromMinutes(start))}–${formatTime(fromMinutes(end))}`;

// Drops the times a location doesn't use, so switching from an office to working
// from home doesn't leave a stale commute behind.
export const cleanWork = (work: PlannerWork, locations: PlannerLocation[]): PlannerWork => {
  const kind = locations.find((l) => l.id === work.location_id)?.kind;
  const location_id = work.location_id ?? null;
  if (!kind || kind === "off") return { ...emptyWork(), location_id };
  const hours = { start: work.start || null, end: work.end || null };
  return kind === "home"
    ? { ...emptyWork(), location_id, ...hours }
    : {
        location_id,
        commute: work.commute?.trim() || null,
        leave_at: work.leave_at || null,
        ...hours,
        home_at: work.home_at || null,
      };
};

// Why a day's work times can't be saved, or null if they're fine.
export const workProblem = ({ leave_at, start, end, home_at }: PlannerWork) => {
  const times = [leave_at, start, end, home_at].filter((t): t is string => Boolean(t));
  return times.some((t, i) => i > 0 && toMinutes(t) < toMinutes(times[i - 1]))
    ? "Times have to run in order: leave, start work, finish work, back home"
    : null;
};

// ─── The usual week ────────────────────────────────────────────────────────

// A parent's usual week in effect on a date, one entry per place, or [] if there's none yet.
export const usualWeekOn = (parent: ParentId, date: string, settings: PlannerSettingsInput) => {
  const started = settings.standard_days.filter(
    (s) => s.parent_id === parent && s.weekdays && s.from && s.from <= date
  );
  const latest = started.reduce((max, s) => (s.from! > max ? s.from! : max), "");
  return started.filter((s) => s.from === latest);
};

export const usualWork = (parent: ParentId, date: string, settings: PlannerSettingsInput) =>
  usualWeekOn(parent, date, settings).find((s) => s.weekdays?.includes(weekdayOf(date)))?.work;

// Everyone's work on a date: what was set for that day, or else their usual week.
export const workOn = (date: string, day: PlanDay | undefined, settings: PlannerSettingsInput): PlanDay["work"] => {
  const work: PlanDay["work"] = {};
  for (const { id } of settings.parents) {
    const saved = day?.work?.[id];
    const entry = saved?.location_id ? saved : usualWork(id, date, settings);
    if (entry) work[id] = entry;
  }
  return work;
};

export const sameWork = (a: PlannerWork, b: PlannerWork) =>
  (Object.keys(emptyWork()) as (keyof PlannerWork)[]).every((key) => (a[key] || null) === (b[key] || null));

// The usual week while it's being edited: each parent's places, and the days they're there.
export type UsualPlace = { weekdays: number[]; work: PlannerWork };
export type UsualWeekDraft = {
  parents: PlannerSettingsInput["parents"];
  locations: PlannerLocation[];
  places: Record<ParentId, UsualPlace[]>;
};

const placesOn = (parent: ParentId, date: string, settings: PlannerSettingsInput): UsualPlace[] => {
  const usual = usualWeekOn(parent, date, settings);
  if (usual.length > 0) return usual.map((s) => ({ weekdays: s.weekdays ?? [], work: { ...emptyWork(), ...s.work } }));

  // Nothing yet: start from the standard days saved before usual weeks existed, with
  // the main one on every weekday. Failing that, the first parent gets the work places
  // with no days picked. usualWeekDraft gives the other an office of their own.
  const active = settings.locations.filter((l) => !l.archived);
  const older = settings.standard_days
    .filter((s) => s.parent_id === parent && !s.weekdays && active.some((l) => l.id === s.work.location_id))
    .sort((a, b) => Number(b.is_default) - Number(a.is_default));
  if (older.length > 0) {
    return older
      .filter((s, i) => older.findIndex((o) => o.work.location_id === s.work.location_id) === i)
      .map((s) => ({ weekdays: s.is_default ? [1, 2, 3, 4, 5] : [], work: { ...emptyWork(), ...s.work } }));
  }
  if (parent !== "parent_1") return [];
  return active
    .filter((l) => l.kind === "commute")
    .map((l) => ({ weekdays: [], work: { ...emptyWork(), location_id: l.id } }));
};

// Somewhere new to work, in a color nothing else is using.
export const newLocation = (name: string, locations: PlannerLocation[]): PlannerLocation => {
  const used = locations.filter((l) => !l.archived).map((l) => l.color);
  return {
    id: crypto.randomUUID(),
    name,
    kind: "commute",
    address: null,
    color: (PERSON_COLORS.find((c) => !used.includes(c.hex)) ?? PERSON_COLORS[0]).hex,
    archived: false,
  };
};

// Where a parent can be picked on a single day: the places in their usual week, plus
// home and off. Before they have a usual week, everywhere.
export const locationsFor = (parent: ParentId, date: string, settings: PlannerSettingsInput) => {
  const usual = usualWeekOn(parent, date, settings);
  const active = settings.locations.filter((l) => !l.archived);
  if (usual.length === 0) return active;
  const order = (l: PlannerLocation) => (l.kind === "commute" ? 0 : l.kind === "home" ? 1 : 2);
  return active
    .filter((l) => l.kind !== "commute" || usual.some((s) => s.work.location_id === l.id))
    .sort((a, b) => order(a) - order(b));
};

export const usualWeekDraft = (settings: PlannerSettingsInput, date: string): UsualWeekDraft => {
  // Working from home and days off are always offered, even if they were removed before.
  const locations = [...settings.locations];
  for (const fallback of DEFAULT_PLANNER_SETTINGS.locations.filter((l) => l.kind !== "commute")) {
    if (locations.some((l) => l.kind === fallback.kind && !l.archived)) continue;
    const index = locations.findIndex((l) => l.id === fallback.id);
    if (index < 0) locations.push(fallback);
    else locations[index] = { ...locations[index], archived: false };
  }
  // Everyone starts with an office. Each parent's is their own, so renaming one to
  // "Downtown" doesn't rename the other's.
  const places = { parent_1: placesOn("parent_1", date, settings), parent_2: placesOn("parent_2", date, settings) };
  for (const { id } of settings.parents) {
    if (places[id].length > 0) continue;
    const office = newLocation("Office", locations);
    locations.push(office);
    places[id] = [{ weekdays: [], work: { ...emptyWork(), location_id: office.id } }];
  }
  return { parents: settings.parents, locations, places };
};

// Why a usual week can't be saved, or null if it's fine.
export const usualWeekProblem = ({ parents, locations, places }: UsualWeekDraft) => {
  for (const parent of parents) {
    for (const { work } of places[parent.id]) {
      const problem = workProblem(cleanWork(work, locations));
      const name = locations.find((l) => l.id === work.location_id)?.name;
      if (problem) return `${parent.name}, ${name}: ${problem}`;
    }
  }
  return null;
};

// The settings to save so this usual week starts on `from`. A parent whose week didn't
// change keeps the version they have.
export const saveUsualWeek = (
  settings: PlannerSettingsInput,
  { parents, locations, places }: UsualWeekDraft,
  from: string
): PlannerSettingsInput => {
  const summary = (list: UsualPlace[]) =>
    JSON.stringify(
      list
        .map(({ weekdays, work }) => [work.location_id, [...weekdays].sort(), Object.values(cleanWork(work, locations))])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    );

  let standard_days = settings.standard_days;
  for (const { id: parent_id } of parents) {
    const next = places[parent_id].filter(({ weekdays, work }) => {
      const kind = locations.find((l) => l.id === work.location_id)?.kind;
      return kind && (weekdays.length > 0 || (kind === "commute" && (work.leave_at || work.start || work.home_at)));
    });
    const current = usualWeekOn(parent_id, from, settings);
    if (next.length === 0 && current.length === 0) continue;
    if (current.length > 0 && summary(next) === summary(current.map((s) => ({ weekdays: s.weekdays ?? [], work: s.work })))) {
      continue;
    }
    // An emptied week still needs an entry, or the version before it would carry on.
    const off = locations.find((l) => l.kind === "off" && !l.archived);
    const entries = next.length > 0 || !off ? next : [{ weekdays: [], work: { ...emptyWork(), location_id: off.id } }];
    standard_days = [
      ...standard_days.filter((s) => s.parent_id !== parent_id || (s.weekdays && s.from !== from)),
      ...entries.map(({ weekdays, work }) => ({
        id: crypto.randomUUID(),
        parent_id,
        is_default: false,
        weekdays: [...weekdays].sort(),
        from,
        work: cleanWork(work, locations),
      })),
    ];
  }
  // A new place nobody ended up using isn't worth keeping.
  const kept = locations.filter(
    (l) => settings.locations.some((s) => s.id === l.id) || l.kind !== "commute" || standard_days.some((s) => s.work.location_id === l.id)
  );
  return { parents, locations: kept, standard_days, ...(settings.kids === undefined ? {} : { kids: settings.kids }) };
};

// The lines shown under a location: "7:22 train", "Leave 6:30 AM", "Work 8:00 AM–5:00 PM", "Home 6:30 PM"
export const workLines = ({ commute, leave_at, start, end, home_at }: PlannerWork) => {
  const lines: string[] = [];
  if (commute) lines.push(commute);
  if (leave_at) lines.push(`Leave ${formatTime(leave_at)}`);
  if (start && end) lines.push(`Work ${rangeLabel(toMinutes(start), toMinutes(end))}`);
  else if (start) lines.push(`Work from ${formatTime(start)}`);
  else if (end) lines.push(`Work until ${formatTime(end)}`);
  if (home_at) lines.push(`Home ${formatTime(home_at)}`);
  return lines;
};

// When a parent is home on a date, for the Dashboard's Today card: "Home 6:30 PM", with
// "Stamford, leaves 7:10 AM" beside it. Null when they haven't set a usual week yet.
export const homeAnswer = (
  parent: ParentId,
  date: string,
  day: PlanDay | undefined,
  settings: PlannerSettingsInput
): { main: string; detail: string | null } | null => {
  const work = workOn(date, day, settings)[parent];
  const location = settings.locations.find((l) => l.id === work?.location_id);
  if (!work || !location) {
    const hasUsualWeek = settings.standard_days.some((s) => s.parent_id === parent && s.weekdays);
    return hasUsualWeek ? { main: "No work planned", detail: null } : null;
  }
  if (location.kind === "off") return { main: "Off today", detail: null };
  const { leave_at, start, end, home_at } = work;
  if (location.kind === "home") {
    const hours =
      start && end
        ? rangeLabel(toMinutes(start), toMinutes(end))
        : start
          ? `from ${formatTime(start)}`
          : end
            ? `until ${formatTime(end)}`
            : null;
    return { main: "Working from home", detail: hours };
  }
  const leaves = leave_at ? `leaves ${formatTime(leave_at)}` : start ? `starts ${formatTime(start)}` : null;
  if (home_at) return { main: `Home ${formatTime(home_at)}`, detail: [location.name, leaves].filter(Boolean).join(", ") };
  return { main: end ? `${location.name}, until ${formatTime(end)}` : location.name, detail: leaves };
};

// Days with no place picked aren't flagged: the plan just offers to set them.
const workIssues = (
  name: string,
  work: PlannerWork | undefined,
  location: PlannerLocation | undefined
): string[] =>
  work && location?.kind === "commute" && !((work.leave_at || work.start) && work.home_at)
    ? [`${name}'s times for ${location.name} aren't set`]
    : [];

// ─── Childcare and the parents' own day ────────────────────────────────────

// When a parent is around for the kids without anyone booking it: a day off, before
// they leave for work, and once they're back. Working from home doesn't count.
export const careContext = (
  date: string,
  day: PlanDay | undefined,
  settings: PlannerSettingsInput | null
): CareContext => {
  if (!settings) return { kids: [], free: [], parentIds: [] };
  const endOfDay = 24 * 60;
  const free = Object.values(workOn(date, day, settings)).flatMap((work) => {
    const kind = settings.locations.find((l) => l.id === work.location_id)?.kind;
    if (kind === "off") return [{ start: 0, end: endOfDay }];
    if (kind !== "commute") return [];
    const leaves = work.leave_at ?? work.start;
    return [
      ...(leaves ? [{ start: 0, end: toMinutes(leaves) }] : []),
      ...(work.home_at ? [{ start: toMinutes(work.home_at), end: endOfDay }] : []),
    ];
  });
  return {
    kids: settings.kids ?? [],
    free,
    parentIds: settings.parents.flatMap((p) => (p.person_id ? [p.person_id] : [])),
  };
};

// Is this childcare person the parent? By the link between them, or by name for
// entries made before there was one.
export const isParentPerson = (person: ChildcarePerson | undefined, parent: PlannerParent) =>
  !!person &&
  (person.id === parent.person_id || person.name.trim().toLowerCase() === parent.name.trim().toLowerCase());

// No childcare schedule covers this weekday, so nobody's been asked to cover it.
export const childcareUnplanned = (date: string, care: DayPlan, schedules: ChildcareSchedule[]) =>
  !care.override && !scheduleOn(date, schedules) && DEFAULT_COVERAGE.days.includes(weekdayOf(date));

// A parent picking up on the way home can do it up to this long before they're back.
const PICKUP_ON_WAY_HOME = 60;

const childcareIssues = (
  date: string,
  workDay: PlanDay["work"],
  care: DayPlan,
  schedules: ChildcareSchedule[],
  people: ChildcarePerson[],
  settings: PlannerSettingsInput
): string[] => {
  const issues: string[] = [];
  // Only worth raising once they've said there are kids.
  if (childcareUnplanned(date, care, schedules) && settings.kids?.some((k) => !k.archived)) {
    issues.push("The kids' day isn't planned");
  }
  for (const gap of gapsIn(care)) issues.push(gapLabel(gap));

  const personOf = (id: string | null | undefined) => people.find((p) => p.id === id);

  // Kids don't get themselves to school and back.
  for (const line of dayLines(care, people)) {
    if (line.trip && !line.trip.who) issues.push(`${lineText(line, people)} (${formatTime(line.time)})`);
  }

  // A parent who's needed with the kids while they're at work.
  for (const parent of settings.parents) {
    const work = workDay[parent.id];
    const location = settings.locations.find((l) => l.id === work?.location_id);
    const leaves = work?.leave_at ?? work?.start;
    const back = work?.home_at ?? work?.end;
    if (location?.kind !== "commute" || !leaves || !back) continue;
    const [awayFrom, awayTo] = [toMinutes(leaves), toMinutes(back)];
    for (const { names, blocks } of kidGroups(care)) {
      const kids = joinNames(names) || "the kids";
      for (const block of blocks) {
        const [start, end] = [toMinutes(block.start), toMinutes(block.end)];
        if (isParentPerson(personOf(block.person_id), parent) && start < awayTo && end > awayFrom) {
          issues.push(`${parent.name} has ${kids} ${rangeLabel(start, end)} but is in ${location.name}`);
        }
        if (isParentPerson(personOf(block.takes), parent) && start > awayFrom && start < awayTo) {
          issues.push(
            `${parent.name} leaves for ${location.name} at ${formatTime(leaves)} but is taking ${kids} at ${formatTime(block.start)}`
          );
        }
        if (isParentPerson(personOf(block.brings), parent) && end > awayFrom && end < awayTo - PICKUP_ON_WAY_HOME) {
          issues.push(
            `${parent.name} isn't home until ${formatTime(back)} but is picking up ${kids} at ${formatTime(block.end)}`
          );
        }
      }
    }
  }
  return [...new Set(issues)];
};

const dinnerIssues = (
  day: PlanDay | undefined,
  parents: PlannerParent[],
  parentName: (id: ParentId) => string
): string[] => {
  const dinner = day?.dinner;
  if (!dinner?.plan) return ["Dinner isn't planned"];
  if (dinner.plan === "undecided") return ["Dinner is undecided"];

  const issues: string[] = [];
  if (!dinner.owner && NEEDS_OWNER.includes(dinner.plan)) issues.push("Nobody's handling dinner");
  if (dinner.owner && dinner.home[dinner.owner] === false && OWNER_MUST_BE_HOME.includes(dinner.plan)) {
    issues.push(`${parentName(dinner.owner)} is cooking but won't be home`);
  }
  if (parents.some(({ id }) => dinner.home[id] === undefined)) issues.push("Who's home for dinner isn't answered");
  else if (parents.every(({ id }) => dinner.home[id] === false)) {
    issues.push(parents.length > 1 ? "Neither parent is home for dinner" : `${parents[0].name} isn't home for dinner`);
  }
  return issues;
};

// Something to sort out, and which part of the day fixes it.
export type DayIssue = { text: string; part: "work" | "kids" | "dinner" };

// Everything about a day that's missing or doesn't add up.
export const dayIssues = ({
  date,
  day,
  settings,
  care,
  schedules,
  people,
}: {
  date: string;
  day: PlanDay | undefined;
  settings: PlannerSettingsInput;
  care: DayPlan;
  schedules: ChildcareSchedule[];
  people: ChildcarePerson[];
}): DayIssue[] => {
  const as = (part: DayIssue["part"], list: string[]) => list.map((text) => ({ text, part }));
  const parentName = (id: ParentId) => settings.parents.find((p) => p.id === id)?.name ?? "Parent";
  const locationOf = (id: string | null | undefined) => settings.locations.find((l) => l.id === id);
  const work = workOn(date, day, settings);
  return [
    ...as("work", settings.parents.flatMap(({ id, name }) => workIssues(name, work[id], locationOf(work[id]?.location_id)))),
    ...as("kids", childcareIssues(date, work, care, schedules, people, settings)),
    ...as("dinner", dinnerIssues(day, settings.parents, parentName)),
  ];
};
