// A kid's day while it's being edited: a list of stops, each starting when they head
// out the door, then when the day ends and who picks them up. Saved as childcare blocks.

import type { ChildcareBlock, ChildcarePerson, ParentId, PlannerParent } from "@/api/client";
import { DEFAULT_COVERAGE, isAtHome, isValidTime, toMinutes, WEEK_ORDER, WEEKDAYS } from "./familyCalendar";
import { isParentPerson } from "./weeklyPlan";

// At home with nobody booked, like after school until a parent's back.
export const HOME = "home";

// Who does a trip: usually one person, with any weekdays when it's someone else.
export type Who = { usual: string | null; on: Record<number, string | null> };
export type KidStop = { key: string; person_id: string; at: "home" | "away"; start: string; takes: Who };
export type KidDay = { stops: KidStop[]; end: string; brings: Who };
// The weekdays that share the same places and times.
export type RoutineGroup = { key: string; weekdays: number[]; day: KidDay };

export const sameWho = (usual: string | null): Who => ({ usual, on: {} });
export const whoOn = ({ usual, on }: Who, weekday?: number) =>
  weekday !== undefined && weekday in on ? on[weekday] : usual;

const newKey = () => crypto.randomUUID();

export const emptyKidDay = (): KidDay => ({
  stops: [{ key: newKey(), person_id: "", at: "away", start: "08:00", takes: sameWho(null) }],
  end: "17:00",
  brings: sameWho(null),
});

export const newGroup = (weekdays: number[], day: KidDay = emptyKidDay()): RoutineGroup => ({
  key: newKey(),
  weekdays,
  day: { ...day, stops: day.stops.map((s) => ({ ...s, key: newKey() })) },
});

export const toKidDay = (blocks: ChildcareBlock[], people: ChildcarePerson[], parentIds: string[]): KidDay => {
  const sorted = [...blocks].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  const stops: KidStop[] = [];
  sorted.forEach((block, i) => {
    const before = sorted[i - 1];
    if (before && toMinutes(block.start) > toMinutes(before.end)) {
      stops.push({ key: newKey(), person_id: HOME, at: "home", start: before.end, takes: sameWho(before.brings ?? null) });
    }
    const person = people.find((p) => p.id === block.person_id);
    stops.push({
      key: newKey(),
      person_id: block.person_id,
      at: isAtHome(block, person, parentIds) ? "home" : "away",
      start: block.start,
      takes: sameWho(block.takes ?? null),
    });
  });
  const last = sorted.at(-1);
  return { stops, end: last?.end ?? "17:00", brings: sameWho(last?.brings ?? null) };
};

// Nobody has to take them anywhere if they were already home.
export const needsTrip = (stops: KidStop[], i: number) => stops[i].at === "away" || stops[i - 1]?.at === "away";
export const needsPickup = (stops: KidStop[]) => stops.at(-1)?.at === "away";

// The day as blocks. Whoever brings them home to nobody in particular is saved on the
// stop they're leaving.
export const fromKidDay = ({ stops, end, brings }: KidDay, kid_id: string, weekday?: number): ChildcareBlock[] =>
  stops.flatMap((stop, i) => {
    if (stop.person_id === HOME) return [];
    const next = stops[i + 1];
    const takes = needsTrip(stops, i) ? whoOn(stop.takes, weekday) : null;
    const pickup =
      stop.at === "home" ? null : !next ? whoOn(brings, weekday) : next.person_id === HOME ? whoOn(next.takes, weekday) : null;
    return [
      {
        kid_id,
        person_id: stop.person_id,
        at: stop.at,
        start: stop.start,
        end: next?.start ?? end,
        ...(takes ? { takes } : {}),
        ...(pickup ? { brings: pickup } : {}),
      },
    ];
  });

// Why a day can't be saved, or null if it's fine.
export const kidDayProblem = ({ stops, end }: KidDay) => {
  if (stops.length === 0) return null;
  if (stops.some((s) => !s.person_id)) return "Pick where they are";
  const times = [...stops.map((s) => s.start), end];
  if (times.some((t) => !isValidTime(t))) return "Enter a time for each step";
  if (times.some((t, i) => i > 0 && toMinutes(t) <= toMinutes(times[i - 1]))) return "Times have to run in order";
  return null;
};

type WeekBlock = ChildcareBlock & { weekday: number };

// Folds the same trip across several days into its usual person and the exceptions.
const mergeWho = (days: [number, string | null][]): Who => {
  const counts = new Map<string | null, number>();
  for (const [, who] of days) counts.set(who, (counts.get(who) ?? 0) + 1);
  const usual = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { usual, on: Object.fromEntries(days.filter(([, who]) => who !== usual)) };
};

// A kid's week, with the days that have the same places and times together. Who does
// each trip can still differ by day.
export const toRoutine = (
  blocks: WeekBlock[],
  kidId: string,
  people: ChildcarePerson[],
  parentIds: string[]
): RoutineGroup[] => {
  const groups = new Map<string, { weekday: number; day: KidDay }[]>();
  for (const weekday of WEEK_ORDER) {
    const own = blocks.filter((b) => b.weekday === weekday && (!b.kid_id || b.kid_id === kidId));
    if (own.length === 0) continue;
    const day = toKidDay(own, people, parentIds);
    const same = JSON.stringify([day.end, ...day.stops.map((s) => [s.person_id, s.at, s.start])]);
    groups.set(same, [...(groups.get(same) ?? []), { weekday, day }]);
  }
  return [...groups.values()].map((days) =>
    newGroup(
      days.map((d) => d.weekday),
      {
        ...days[0].day,
        stops: days[0].day.stops.map((stop, i) => ({
          ...stop,
          takes: mergeWho(days.map((d) => [d.weekday, d.day.stops[i].takes.usual])),
        })),
        brings: mergeWho(days.map((d) => [d.weekday, d.day.brings.usual])),
      }
    )
  );
};

export const fromRoutine = (groups: RoutineGroup[], kidId: string): WeekBlock[] =>
  groups.flatMap(({ weekdays, day }) =>
    weekdays.flatMap((weekday) => fromKidDay(day, kidId, weekday).map((block) => ({ ...block, weekday })))
  );

export const routineProblem = (groups: RoutineGroup[]) => {
  for (const { weekdays, day } of groups) {
    const problem = weekdays.length > 0 ? kidDayProblem(day) : null;
    if (problem) return problem;
  }
  return null;
};

// "Mon–Fri", "Tue, Thu"
export const weekdaysLabel = (weekdays: number[]) => {
  const days = WEEK_ORDER.filter((d) => weekdays.includes(d));
  const short = (d: number) => WEEKDAYS[d].slice(0, 3);
  const first = WEEK_ORDER.indexOf(days[0]);
  const inARow = days.length > 2 && days.every((d, i) => WEEK_ORDER[first + i] === d);
  return inARow ? `${short(days[0])}–${short(days[days.length - 1])}` : days.map(short).join(", ");
};

export const WORKDAYS = DEFAULT_COVERAGE.days;

// ─── Parents as childcare people ───────────────────────────────────────────

// A parent with no childcare entry yet can still be picked: "parent:parent_1". Saving
// swaps it for a real entry.
const PARENT_PREFIX = "parent:";
export const parentToken = (id: ParentId) => `${PARENT_PREFIX}${id}`;
export const isParentToken = (id: string | null) => !!id?.startsWith(PARENT_PREFIX);

export const personForParent = (parent: PlannerParent, people: ChildcarePerson[]) =>
  people.find((p) => p.id === parent.person_id && !p.archived) ??
  people.find((p) => !p.archived && isParentPerson(p, parent));

export const parentPersonIds = (parents: PlannerParent[], people: ChildcarePerson[]) =>
  people.filter((p) => parents.some((parent) => isParentPerson(p, parent))).map((p) => p.id);

export type PersonOption = { id: string; name: string; parent: boolean; place: ChildcarePerson | null };

// Everyone to pick from: parents first, then helpers and places, each name once. An
// entry already in use stays listed even if it's a duplicate or was removed.
export const personOptions = (
  parents: PlannerParent[],
  people: ChildcarePerson[],
  inUse: (string | null)[]
): PersonOption[] => {
  const options: PersonOption[] = parents.map((parent) => {
    const person = personForParent(parent, people);
    return { id: person?.id ?? parentToken(parent.id), name: parent.name, parent: true, place: null };
  });
  const listed = (name: string) => options.some((o) => o.name.trim().toLowerCase() === name.trim().toLowerCase());
  const sorted = [...people].sort((a, b) => Number(inUse.includes(b.id)) - Number(inUse.includes(a.id)));
  for (const person of sorted) {
    if (options.some((o) => o.id === person.id)) continue;
    if (!inUse.includes(person.id) && (person.archived || listed(person.name))) continue;
    options.push({ id: person.id, name: person.name, parent: false, place: person });
  }
  return options;
};
