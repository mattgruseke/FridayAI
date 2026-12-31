"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import api from "../api/client";
import type {
  ChildcareBlock,
  ChildcareOverride,
  ChildcarePerson,
  ChildcareSchedule,
  ChildcareScheduleInput,
  Kid,
  PlanDay,
  PlannerParent,
  PlannerSettings,
  PlannerSettingsInput,
} from "../api/client";
import { AddPerson, KidDayFields, KidRoutineFields, MoverOptions } from "../components/KidDayFields";
import KidsNow from "../components/KidsNow";
import {
  addDays,
  addMonthsToMonth,
  blocksForKid,
  dayLines,
  datesInMonth,
  DEFAULT_COVERAGE,
  formatDay,
  formatHours,
  formatMonth,
  formatTime,
  fromMinutes,
  gapLabel,
  gapMinutes,
  gapsIn,
  inkFor,
  joinNames,
  kidGroups,
  minutesByPerson,
  monthGrid,
  moverName,
  nextPersonColor,
  normalizeTime,
  PERSON_COLORS,
  planFor,
  scheduleOn,
  startOfMonth,
  startOfWeek,
  toMinutes,
  WEEK_ORDER,
  weekdayOf,
  WEEKDAYS,
  whereLabel,
} from "../config/familyCalendar";
import type { DayLine, DayPlan, KidGroup } from "../config/familyCalendar";
import { formatDate, today } from "../config/homeRecords";
import {
  emptyKidDay,
  fromKidDay,
  fromRoutine,
  kidDayProblem,
  parentPersonIds,
  parentToken,
  personOptions,
  personForParent,
  routineProblem,
  toKidDay,
  toRoutine,
  weekdaysLabel,
} from "../config/kidRoutine";
import type { KidDay, RoutineGroup } from "../config/kidRoutine";
import { memberFirstNames } from "../config/membership";
import { careContext, defaultPlannerSettings } from "../config/weeklyPlan";
import { getErrorMessage } from "../lib/errors";
import { Field } from "./HomeRecordFields";
import type { ShowToast } from "./HomeRecordFields";

const MINUTES_PER_HOUR = 60;

const clockLabel = (minutes: number) => {
  const hour = Math.floor(minutes / MINUTES_PER_HOUR);
  return `${hour % 12 || 12}${hour < 12 ? "a" : "p"}`;
};

const rangeLabel = (start: number, end: number) =>
  `${formatTime(fromMinutes(start))}–${formatTime(fromMinutes(end))}`;

// ─── The kids' routines ────────────────────────────────────────────────────

type KidDraft = { kid: Kid; groups: RoutineGroup[] };

// Swaps any parent who isn't a childcare person yet for a real entry, and links each
// parent to theirs.
const saveParents = async (
  parents: PlannerParent[],
  people: ChildcarePerson[],
  used: (string | null | undefined)[],
  onPersonAdded: (person: ChildcarePerson) => void
) => {
  const ids = new Map<string, string>();
  const linked: PlannerParent[] = [];
  let known = people;
  for (const parent of parents) {
    let person = personForParent(parent, known);
    if (!person && used.includes(parentToken(parent.id))) {
      person = await api.calendar.people.create({
        name: parent.name,
        color: nextPersonColor(known),
        archived: false,
        kind: "person",
      });
      known = [...known, person];
      onPersonAdded(person);
    }
    if (person) ids.set(parentToken(parent.id), person.id);
    linked.push(person ? { ...parent, person_id: person.id } : parent);
  }
  const real = <B extends ChildcareBlock>(block: B): B => ({
    ...block,
    person_id: ids.get(block.person_id) ?? block.person_id,
    ...(block.takes ? { takes: ids.get(block.takes) ?? block.takes } : {}),
    ...(block.brings ? { brings: ids.get(block.brings) ?? block.brings } : {}),
  });
  return { parents: linked, real };
};

const RoutinePanel = ({
  schedule,
  schedules,
  people,
  settings,
  startFrom,
  onPersonAdded,
  onSaved,
  onCancel,
  showToast,
}: {
  schedule: ChildcareSchedule | null;
  schedules: ChildcareSchedule[];
  people: ChildcarePerson[];
  settings: PlannerSettings | PlannerSettingsInput;
  startFrom: string;
  onPersonAdded: (person: ChildcarePerson) => void;
  onSaved: (schedule: ChildcareSchedule | null, settings: PlannerSettings) => void;
  onCancel: () => void;
  showToast: ShowToast;
}) => {
  const [drafts, setDrafts] = useState<KidDraft[]>(() =>
    (settings.kids ?? [])
      .filter((k) => !k.archived)
      .map((kid) => ({ kid, groups: toRoutine(schedule?.blocks ?? [], kid.id, people, parentPersonIds(settings.parents, people)) }))
  );
  const [coverageStart, setCoverageStart] = useState(
    schedule ? normalizeTime(schedule.coverage_start) : DEFAULT_COVERAGE.start
  );
  const [coverageEnd, setCoverageEnd] = useState(
    schedule ? normalizeTime(schedule.coverage_end) : DEFAULT_COVERAGE.end
  );
  const [coverageDays, setCoverageDays] = useState(schedule?.coverage_days ?? DEFAULT_COVERAGE.days);
  const [effectiveFrom, setEffectiveFrom] = useState(startFrom);
  const [newKid, setNewKid] = useState("");
  const [saving, setSaving] = useState(false);

  const addKid = () => {
    const name = newKid.trim();
    if (!name) return;
    const kid = { id: crypto.randomUUID(), name };
    // The first kid named takes on whatever the shared schedule had.
    setDrafts((prev) => [...prev, { kid, groups: toRoutine(schedule?.blocks ?? [], kid.id, people, parentPersonIds(settings.parents, people)) }]);
    setNewKid("");
  };

  const updateDraft = (id: string, change: Partial<KidDraft>) =>
    setDrafts((prev) => prev.map((d) => (d.kid.id === id ? { ...d, ...change } : d)));

  const nextChange = schedules
    .map((s) => s.effective_from)
    .filter((d) => d > effectiveFrom)
    .sort()[0];

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (newKid.trim()) {
      showToast(`Tap Add to add ${newKid.trim()} first`, "error");
      return;
    }
    for (const { kid, groups } of drafts) {
      const problem = routineProblem(groups);
      if (problem) {
        showToast(`${kid.name}: ${problem}`, "error");
        return;
      }
    }
    if (coverageStart >= coverageEnd) {
      showToast("The hours they need someone have to end after they start", "error");
      return;
    }
    setSaving(true);
    try {
      const blocks = drafts.flatMap(({ kid, groups }) => fromRoutine(groups, kid.id));
      const { parents, real } = await saveParents(
        settings.parents,
        people,
        blocks.flatMap((b) => [b.person_id, b.takes, b.brings]),
        onPersonAdded
      );
      // Kids taken off the list keep their name for the days they were on.
      const removed = (settings.kids ?? [])
        .filter((k) => !drafts.some((d) => d.kid.id === k.id))
        .map((k) => ({ ...k, archived: true }));
      const settingsInput: PlannerSettingsInput = {
        parents,
        locations: settings.locations,
        standard_days: settings.standard_days ?? [],
        kids: [...drafts.map((d) => d.kid), ...removed],
      };
      const savedSettings =
        "id" in settings
          ? await api.planner.settings.update(settings.id, settingsInput)
          : await api.planner.settings.create(settingsInput);

      // With nothing planned before or now, there's no schedule to save.
      if (blocks.length === 0 && schedules.length === 0) {
        onSaved(null, savedSettings);
        return;
      }
      const input: ChildcareScheduleInput = {
        effective_from: effectiveFrom,
        coverage_start: coverageStart,
        coverage_end: coverageEnd,
        coverage_days: drafts.length > 0 ? coverageDays : [],
        blocks: blocks.map(real),
      };
      const sameDate = schedules.find((s) => s.effective_from === effectiveFrom);
      onSaved(
        sameDate
          ? await api.calendar.schedules.update(sameDate.id, input)
          : await api.calendar.schedules.create(input),
        savedSettings
      );
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setSaving(false);
    }
  };

  return (
    <form className="fc-editor" onSubmit={handleSubmit}>
      <div className="fc-title wp-editor-title">Kids&apos; usual week</div>
      <p className="item-meta fc-help">
        For each kid: where they are through the day, and who gets them there. If it&apos;s a different person on some days,
        tap varies by day. For a one-off, switch the name right on the schedule.
      </p>

      {drafts.map(({ kid, groups }) => (
        <div key={kid.id} className="kd-kid">
          <div className="kd-kid-head">
            <input
              className="input"
              type="text"
              required
              maxLength={80}
              aria-label="Kid's name"
              value={kid.name}
              onChange={(e) => updateDraft(kid.id, { kid: { ...kid, name: e.target.value } })}
            />
            <button
              type="button"
              className="btn-link btn-link--danger"
              aria-label={`Remove ${kid.name}`}
              onClick={() => setDrafts((prev) => prev.filter((d) => d.kid.id !== kid.id))}
            >
              remove
            </button>
          </div>
          <KidRoutineFields
            kidName={kid.name || "them"}
            groups={groups}
            onChange={(next) => updateDraft(kid.id, { groups: next })}
            copyFrom={drafts
              .filter((d) => d.kid.id !== kid.id && d.groups.length > 0)
              .map((d) => ({ name: d.kid.name, groups: d.groups }))}
            people={people}
            parents={settings.parents}
            onPersonAdded={onPersonAdded}
            showToast={showToast}
          />
        </div>
      ))}

      <div className="fc-person-add">
        <input
          className="input"
          type="text"
          maxLength={80}
          value={newKid}
          placeholder={drafts.length > 0 ? "Another kid's name" : "Your kid's name"}
          aria-label="New kid's name"
          onChange={(e) => setNewKid(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            addKid();
          }}
        />
        <button type="button" className="record-secondary" disabled={!newKid.trim()} onClick={addKid}>
          Add
        </button>
      </div>

      <details className="uw-details">
        <summary>
          Hours they need someone
          <span className="item-meta">
            {" "}
            · {weekdaysLabel(coverageDays)} {formatTime(coverageStart || "00:00")}–{formatTime(coverageEnd || "00:00")}
          </span>
        </summary>
        <p className="item-meta">
          If nobody has them in these hours and neither of you is off or home from work, it shows as a gap.
        </p>
        <div className="fc-coverage">
          <Field label="From">
            <input className="input" type="time" required value={coverageStart} onChange={(e) => setCoverageStart(e.target.value)} />
          </Field>
          <Field label="To">
            <input className="input" type="time" required value={coverageEnd} onChange={(e) => setCoverageEnd(e.target.value)} />
          </Field>
        </div>
        <div className="fc-coverage-days" role="group" aria-label="Days they need someone">
          {WEEK_ORDER.map((weekday) => (
            <label key={weekday} className="fc-check">
              <input
                type="checkbox"
                checked={coverageDays.includes(weekday)}
                onChange={(e) =>
                  setCoverageDays((prev) =>
                    e.target.checked ? [...prev, weekday].sort() : prev.filter((d) => d !== weekday)
                  )
                }
              />
              {WEEKDAYS[weekday].slice(0, 3)}
            </label>
          ))}
        </div>
      </details>

      <div className="fc-coverage">
        <Field label="Starting">
          <input className="input" type="date" required value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
        </Field>
      </div>
      <p className="item-meta">
        Days before this keep the schedule they had.
        {nextChange && ` You already have a change starting ${formatDate(nextChange)}, which takes over then.`}
      </p>

      <div className="record-actions">
        <button className="btn" type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save kids' week"}
        </button>
        <button type="button" className="btn-link" onClick={onCancel}>
          cancel
        </button>
      </div>
    </form>
  );
};

// ─── Changing one day ──────────────────────────────────────────────────────

const DayEditor = ({
  date,
  plan,
  people,
  settings,
  onPersonAdded,
  onSaved,
  onCleared,
  onCancel,
  showToast,
}: {
  date: string;
  plan: DayPlan;
  people: ChildcarePerson[];
  settings: PlannerSettingsInput;
  onPersonAdded: (person: ChildcarePerson) => void;
  onSaved: (saved: ChildcareOverride) => void;
  onCleared: () => void;
  onCancel: () => void;
  showToast: ShowToast;
}) => {
  const kids = plan.kids.filter((k) => !k.archived || plan.blocks.some((b) => b.kid_id === k.id));
  const [days, setDays] = useState<{ kid: Kid; day: KidDay | null }[]>(() =>
    kids.map((kid) => {
      const blocks = blocksForKid(plan.blocks, kid.id);
      return { kid, day: blocks.length > 0 ? toKidDay(blocks, people, parentPersonIds(settings.parents, people)) : null };
    })
  );
  const [note, setNote] = useState(plan.override?.note ?? "");
  const [saving, setSaving] = useState(false);

  const setDay = (id: string, day: KidDay | null) =>
    setDays((prev) => prev.map((d) => (d.kid.id === id ? { ...d, day } : d)));

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    for (const { kid, day } of days) {
      const problem = day && kidDayProblem(day);
      if (problem) {
        showToast(`${kid.name}: ${problem}`, "error");
        return;
      }
    }
    setSaving(true);
    try {
      const blocks = days.flatMap(({ kid, day }) => (day ? fromKidDay(day, kid.id) : []));
      const { real } = await saveParents(
        settings.parents,
        people,
        blocks.flatMap((b) => [b.person_id, b.takes, b.brings]),
        onPersonAdded
      );
      const input = { on_date: date, blocks: blocks.map(real), note: note || null };
      onSaved(
        plan.override
          ? await api.calendar.overrides.update(plan.override.id, input)
          : await api.calendar.overrides.create(input)
      );
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!plan.override) return;
    try {
      await api.calendar.overrides.delete(plan.override.id);
      onCleared();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  return (
    <form className="fc-editor" onSubmit={handleSubmit}>
      <div className="fc-title wp-editor-title">{formatDay(date)}</div>
      <p className="item-meta fc-help">Changes here only affect this day.</p>
      {days.map(({ kid, day }) => (
        <div key={kid.id} className="kd-kid">
          <div className="kd-kid-head">
            <span className="fc-subhead">{kid.name}</span>
            {day && (
              <button type="button" className="btn-link" onClick={() => setDay(kid.id, null)}>
                home all day
              </button>
            )}
          </div>
          {day ? (
            <KidDayFields
              kidName={kid.name}
              day={day}
              onChange={(next) => setDay(kid.id, next)}
              people={people}
              parents={settings.parents}
              onPersonAdded={onPersonAdded}
              showToast={showToast}
            />
          ) : (
            <div className="kd-start">
              <span className="item-meta">Home, with nobody booked.</span>
              <button type="button" className="btn-link" onClick={() => setDay(kid.id, emptyKidDay())}>
                + plan {kid.name}&apos;s day
              </button>
            </div>
          )}
        </div>
      ))}
      <Field label="Note">
        <input
          className="input"
          type="text"
          maxLength={500}
          value={note}
          placeholder="Nanny out sick, Grandma visiting..."
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <div className="record-actions">
        <button className="btn" type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save this day"}
        </button>
        <button type="button" className="btn-link" onClick={onCancel}>
          cancel
        </button>
        {plan.override && (
          <button type="button" className="btn-link record-delete" onClick={handleClear}>
            back to usual
          </button>
        )}
      </div>
    </form>
  );
};

const PeoplePanel = ({
  people,
  onChanged,
  onClose,
  showToast,
}: {
  people: ChildcarePerson[];
  onChanged: (person: ChildcarePerson) => void;
  onClose: () => void;
  showToast: ShowToast;
}) => {
  const active = people.filter((p) => !p.archived);
  const repeated = active.find((p, i) => active.findIndex((o) => o.name.toLowerCase() === p.name.toLowerCase()) < i);

  const update = async (person: ChildcarePerson, change: Partial<ChildcarePerson>) => {
    try {
      const { name: n, color, archived, kind } = { ...person, ...change };
      onChanged(await api.calendar.people.update(person.id, { name: n, color, archived, ...(kind ? { kind } : {}) }));
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  return (
    <div className="fc-editor">
      <div className="fc-subhead">People and places</div>
      {active.map((person) => (
        <div key={person.id} className="fc-person-row">
          <input
            key={person.name}
            className="input"
            type="text"
            maxLength={80}
            aria-label={`Rename ${person.name}`}
            defaultValue={person.name}
            onBlur={(e) => {
              const value = e.target.value.trim();
              if (value && value !== person.name) update(person, { name: value });
              else e.target.value = person.name;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          <div className="fc-swatches" role="group" aria-label={`Color for ${person.name}`}>
            {PERSON_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                className={`fc-swatch${person.color === c.hex ? " fc-swatch--on" : ""}`}
                style={{ background: c.hex }}
                aria-label={`Color ${c.hex}`}
                aria-pressed={person.color === c.hex}
                onClick={() => update(person, { color: c.hex })}
              />
            ))}
          </div>
          <button
            type="button"
            className="btn-link btn-link--danger"
            aria-label={`Remove ${person.name}`}
            onClick={() => update(person, { archived: true })}
          >
            remove
          </button>
        </div>
      ))}
      {repeated && (
        <p className="item-meta">{repeated.name} is listed twice. Remove the one you don&apos;t use.</p>
      )}
      <AddPerson people={people} onPersonAdded={onChanged} onDone={() => {}} showToast={showToast} />
      <p className="item-meta fc-help">Removing someone keeps them on past days, but they won&apos;t be offered for new ones.</p>
      <div className="record-actions">
        <button type="button" className="record-secondary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
};

// ─── Displaying the schedule ───────────────────────────────────────────────

type Mode = "week" | "month";
type Panel = "people" | "routine" | { date: string } | null;

// initialDate opens straight into editing that day.
const Childcare = ({ showToast, initialDate }: { showToast: ShowToast; initialDate?: string }) => {
  const now = today();
  const [people, setPeople] = useState<ChildcarePerson[]>([]);
  const [schedules, setSchedules] = useState<ChildcareSchedule[]>([]);
  const [overrides, setOverrides] = useState<ChildcareOverride[]>([]);
  const [planDays, setPlanDays] = useState<PlanDay[]>([]);
  const [settingsRow, setSettingsRow] = useState<PlannerSettings | null>(null);
  const [memberNames, setMemberNames] = useState<string[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [mode, setMode] = useState<Mode>("week");
  // The trip being switched to someone else, while it saves.
  const [switching, setSwitching] = useState<string | null>(null);
  const [anchor, setAnchor] = useState(initialDate ?? now);
  const [panel, setPanel] = useState<Panel>(initialDate ? { date: initialDate } : null);

  useEffect(() => {
    Promise.all([
      api.calendar.people.getAll(),
      api.calendar.schedules.getAll(),
      api.calendar.overrides.getAll(),
      api.planner.settings.getAll(),
      api.planner.days.getAll(),
      // Only for the parents' names before the plan is set up.
      api.household.get().catch(() => null),
    ])
      .then(([loadedPeople, loadedSchedules, loadedOverrides, loadedSettings, loadedDays, household]) => {
        setPeople(loadedPeople);
        setSchedules(loadedSchedules);
        setOverrides(loadedOverrides);
        setSettingsRow(loadedSettings[0] ?? null);
        setPlanDays(loadedDays);
        setMemberNames(memberFirstNames(household));
        setStatus("ready");
        // One day can only be changed once there's a kid to change it for.
        if (!loadedSettings[0]?.kids?.some((k) => !k.archived)) setPanel("routine");
      })
      .catch((err) => {
        // Nothing's editable if this fails, so a partial load can't be saved over real data.
        setStatus("failed");
        showToast(getErrorMessage(err), "error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const settings = useMemo(
    () => settingsRow ?? defaultPlannerSettings(memberNames),
    [settingsRow, memberNames]
  );
  const kids = (settings.kids ?? []).filter((k) => !k.archived);

  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const periodDates = useMemo(() => {
    if (mode === "month") return datesInMonth(startOfMonth(anchor));
    const start = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [mode, anchor]);

  const buildPlan = useCallback(
    (date: string) =>
      planFor(date, schedules, overrides, careContext(date, planDays.find((d) => d.plan_on === date), settings)),
    [schedules, overrides, planDays, settings]
  );
  const plans = useMemo(() => new Map(periodDates.map((date) => [date, buildPlan(date)])), [periodDates, buildPlan]);

  const planOf = (date: string) => plans.get(date) ?? buildPlan(date);

  const totals = useMemo(() => {
    const dayPlans = [...plans.values()];
    return {
      people: [...minutesByPerson(dayPlans).entries()].sort((a, b) => b[1] - a[1]),
      trips: [
        ...dayPlans
          .flatMap((plan) => dayLines(plan, people))
          .reduce((counts, { trip }) => {
            if (trip?.who) counts.set(trip.who, (counts.get(trip.who) ?? 0) + 1);
            return counts;
          }, new Map<string, number>()),
      ].sort((a, b) => b[1] - a[1]),
      gaps: dayPlans.reduce((sum, plan) => sum + gapMinutes(gapsIn(plan)), 0),
    };
  }, [plans, people]);

  // The hours shown across the week, wide enough for everything in it.
  const axis = useMemo(() => {
    const dayPlans = [...plans.values()];
    const starts = dayPlans.flatMap((p) => [...p.blocks.map((b) => toMinutes(b.start)), ...(p.coverage ? [p.coverage.start] : [])]);
    const ends = dayPlans.flatMap((p) => [...p.blocks.map((b) => toMinutes(b.end)), ...(p.coverage ? [p.coverage.end] : [])]);
    const start = starts.length ? Math.floor(Math.min(...starts) / 60) * 60 : 7 * 60;
    const end = ends.length ? Math.ceil(Math.max(...ends) / 60) * 60 : 18 * 60;
    return { start, end, span: Math.max(end - start, 60) };
  }, [plans]);

  const periodLabel =
    mode === "month"
      ? formatMonth(startOfMonth(anchor))
      : `${formatDate(periodDates[0])} – ${formatDate(periodDates[6])}`;

  const move = (direction: number) =>
    setAnchor((a) => (mode === "month" ? addMonthsToMonth(startOfMonth(a), direction) : addDays(a, direction * 7)));

  const nameOf = (id: string) => personById.get(id)?.name ?? "Unknown";
  const colorOf = (id: string) => personById.get(id)?.color ?? "#64748B";

  // Switches who does one trip, on that day only.
  const switchMover = async (plan: DayPlan, date: string, line: DayLine, who: string | null) => {
    if (!line.trip) return;
    const { from } = line.trip;
    setSwitching(line.key + date);
    try {
      const { real } = await saveParents(settings.parents, people, [who], personChanged);
      const blocks = plan.blocks.map((block) => {
        const sides = from.filter((f) => f.block === block).map((f) => f.side);
        return sides.length > 0 ? real({ ...block, ...Object.fromEntries(sides.map((s) => [s, who])) }) : block;
      });
      const input = { on_date: date, blocks, note: plan.override?.note ?? null };
      const saved = plan.override
        ? await api.calendar.overrides.update(plan.override.id, input)
        : await api.calendar.overrides.create(input);
      setOverrides((prev) =>
        prev.some((o) => o.id === saved.id) ? prev.map((o) => (o.id === saved.id ? saved : o)) : [...prev, saved]
      );
      showToast(`Changed for ${formatDay(date)} only`);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSwitching(null);
    }
  };

  const openDay = (date: string) => setPanel(kids.length > 0 ? { date } : "routine");

  const segmentsFor = (plan: DayPlan, group: KidGroup) =>
    [
      ...group.blocks.map((b) => ({
        kind: "block" as const,
        start: toMinutes(b.start),
        end: toMinutes(b.end),
        person: b.person_id,
        label: whereLabel(b, personById.get(b.person_id), plan.parentIds),
      })),
      ...gapsIn(plan).filter((g) => g.who === joinNames(group.names)).map((g) => ({ kind: "gap" as const, start: g.start, end: g.end, person: "", label: "Gap" })),
    ].sort((a, b) => a.start - b.start);

  const hasSchedule = schedules.length > 0;
  // The first schedule covers this whole week. After that a change starts today, or
  // with the week you're looking at if that's later.
  const viewedWeek = startOfWeek(anchor);
  const routineStart = !hasSchedule ? startOfWeek(now) : viewedWeek > now ? viewedWeek : now;

  const personChanged = (person: ChildcarePerson) =>
    setPeople((prev) =>
      prev.some((p) => p.id === person.id) ? prev.map((p) => (p.id === person.id ? person : p)) : [...prev, person]
    );

  return (
    <>
      <div className="fc-toolbar">
        <div className="fc-nav">
          <button type="button" className="record-secondary fc-arrow" aria-label={`Previous ${mode}`} onClick={() => move(-1)}>
            ‹
          </button>
          <button type="button" className="record-secondary fc-arrow" aria-label={`Next ${mode}`} onClick={() => move(1)}>
            ›
          </button>
          <button type="button" className="record-secondary" onClick={() => setAnchor(now)}>
            Today
          </button>
          <span className="fc-title">{periodLabel}</span>
        </div>
        <div className="fc-nav">
          <div className="view-toggle" role="group" aria-label="Childcare range">
            {(["week", "month"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={mode === m ? "view-toggle--active" : undefined}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {m}
              </button>
            ))}
          </div>
          <button type="button" className="record-secondary" disabled={status !== "ready"} onClick={() => setPanel("people")}>
            People
          </button>
          <button
            type="button"
            className="record-secondary"
            disabled={status !== "ready"}
            onClick={() => setPanel("routine")}
          >
            Kids&apos; usual week
          </button>
        </div>
      </div>

      {status === "ready" && panel === "people" && (
        <PeoplePanel people={people} onChanged={personChanged} onClose={() => setPanel(null)} showToast={showToast} />
      )}

      {status === "ready" && panel === "routine" && (
        <RoutinePanel
          schedule={scheduleOn(routineStart, schedules) ?? schedules.at(-1) ?? null}
          schedules={schedules}
          people={people}
          settings={settings}
          startFrom={routineStart}
          onPersonAdded={personChanged}
          onSaved={(schedule, savedSettings) => {
            setSettingsRow(savedSettings);
            if (schedule) {
              setSchedules((prev) =>
                prev.some((s) => s.id === schedule.id)
                  ? prev.map((s) => (s.id === schedule.id ? schedule : s))
                  : [...prev, schedule]
              );
            }
            setPanel(null);
            showToast("Kids' week saved");
          }}
          onCancel={() => setPanel(null)}
          showToast={showToast}
        />
      )}

      {status === "ready" && typeof panel === "object" && panel !== null && (
        <DayEditor
          key={panel.date}
          date={panel.date}
          plan={planOf(panel.date)}
          people={people}
          settings={settings}
          onPersonAdded={personChanged}
          onSaved={(saved) => {
            setOverrides((prev) =>
              prev.some((o) => o.id === saved.id) ? prev.map((o) => (o.id === saved.id ? saved : o)) : [...prev, saved]
            );
            setPanel(null);
            showToast("Day saved");
          }}
          onCleared={() => {
            setOverrides((prev) => prev.filter((o) => o.on_date !== panel.date));
            setPanel(null);
            showToast("Back to the usual week");
          }}
          onCancel={() => setPanel(null)}
          showToast={showToast}
        />
      )}

      {status === "failed" ? (
        <div className="list-item">
          <div className="item-content">
            <div className="item-title muted">Couldn&apos;t load the kids&apos; schedule</div>
            <div className="item-meta">Refresh the page to try again.</div>
          </div>
        </div>
      ) : status === "loading" ? (
        <div className="list-item">
          <div className="item-meta">Loading...</div>
        </div>
      ) : (
        <>
          {!hasSchedule && overrides.length === 0 && panel === null && (
            <div className="list-item">
              <div className="item-content">
                <div className="item-title muted">No kids' schedule yet</div>
                <div className="item-meta">
                  Tap Kids&apos; usual week to say where each kid goes and who takes them.
                </div>
              </div>
            </div>
          )}

          {anchor === now && panel === null && (
            <div className="fc-now">
              <KidsNow plan={planOf(now)} people={people} />
            </div>
          )}

          <div className="fc-totals" aria-label="Hours and trips for this period">
            {totals.people.map(([id, minutes]) => (
              <div key={id} className="fc-total">
                <span className="fc-swatch fc-swatch--small" style={{ background: colorOf(id) }} aria-hidden="true" />
                <span className="fc-total-name">{nameOf(id)}</span>
                <span className="fc-total-value">{formatHours(minutes)}</span>
              </div>
            ))}
            {totals.trips.length > 0 && (
              <div className="fc-total">
                <span className="fc-total-name">
                  Trips: {totals.trips.map(([who, count]) => `${moverName(who, people)} ${count}`).join(" · ")}
                </span>
              </div>
            )}
            {totals.gaps > 0 && (
              <div className="fc-total fc-total--gap">
                <span className="fc-total-name">Gaps</span>
                <span className="fc-total-value">{formatHours(totals.gaps)}</span>
              </div>
            )}
          </div>

          {mode === "week" ? (
            <div className="fc-week">
              <div className="fc-week-axis" aria-hidden="true">
                {Array.from({ length: Math.floor(axis.span / 60) + 1 }, (_, i) => axis.start + i * 60)
                  .filter((_, i, all) => all.length <= 8 || i % 2 === 0)
                  .map((m) => (
                    <span key={m} style={{ left: `${((m - axis.start) / axis.span) * 100}%` }}>
                      {clockLabel(m)}
                    </span>
                  ))}
              </div>
              {periodDates.map((date) => {
                const plan = planOf(date);
                const gaps = gapsIn(plan);
                const groups = kidGroups(plan);
                const lines = dayLines(plan, people);
                return (
                  <div key={date} className={`fc-week-day${date === now ? " fc-week-day--today" : ""}`}>
                    <button
                      type="button"
                      className="fc-week-label"
                      aria-label={`Edit ${formatDay(date)}`}
                      onClick={() => openDay(date)}
                    >
                      <span className="fc-week-name">{WEEKDAYS[weekdayOf(date)].slice(0, 3)}</span>
                      <span className="fc-week-date">{Number(date.slice(8))}</span>
                    </button>
                    <div className="fc-week-main">
                      {groups.map((group) => (
                      <div key={group.key}>
                      {group.names.length > 0 && <div className="fc-kid-name">{joinNames(group.names)}</div>}
                      <div className="fc-bar">
                        {segmentsFor(plan, group).map((seg) => {
                          const left = ((seg.start - axis.start) / axis.span) * 100;
                          const width = ((seg.end - seg.start) / axis.span) * 100;
                          const label = `${seg.label}, ${rangeLabel(seg.start, seg.end)}`;
                          return (
                            <div
                              key={`${seg.kind}-${seg.start}`}
                              className={`fc-seg${seg.kind === "gap" ? " fc-seg--gap" : ""}`}
                              style={{
                                left: `${left}%`,
                                width: `${width}%`,
                                ...(seg.kind === "block"
                                  ? { background: colorOf(seg.person), color: inkFor(colorOf(seg.person)) }
                                  : {}),
                              }}
                              title={label}
                            >
                              <span className="fc-seg-text">{seg.label}</span>
                            </div>
                          );
                        })}
                      </div>
                      </div>
                      ))}
                      {lines.map((line) => (
                        <div key={line.key} className="fc-trip">
                          <span className="fc-trip-time">{formatTime(line.time)}</span>
                          {line.trip && (
                            <select
                              className={`fc-trip-who${line.trip.who ? "" : " fc-trip-who--open"}`}
                              aria-label={`Who ${line.text} on ${formatDay(date)}`}
                              value={line.trip.who ?? ""}
                              disabled={switching !== null}
                              onChange={(e) => switchMover(plan, date, line, e.target.value || null)}
                            >
                              <option value="">Who?</option>
                              <MoverOptions options={personOptions(settings.parents, people, [line.trip.who])} />
                            </select>
                          )}
                          <span>{line.trip ? `${line.kids}: ${line.trip.route}` : line.text}</span>
                        </div>
                      ))}
                      <div className="item-meta fc-day-summary">
                        {gaps.length > 0 && (
                          <span className="fc-gap-text">
                            {gaps.map(gapLabel).join(", ")}
                          </span>
                        )}
                        {plan.override && (
                          <span className="fc-changed">
                            {gaps.length > 0 && " · "}Changed{plan.override.note ? `: ${plan.override.note}` : " this day"}
                          </span>
                        )}
                        {lines.length === 0 && gaps.length === 0 && !plan.override && (
                          <span className="muted">Nothing scheduled</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="fc-grid-wrap">
              <div className="fc-grid fc-grid--head" aria-hidden="true">
                {WEEK_ORDER.map((weekday) => (
                  <div key={weekday} className="fc-weekday">
                    {WEEKDAYS[weekday].slice(0, 3)}
                  </div>
                ))}
              </div>
              <div className="fc-grid">
                {monthGrid(startOfMonth(anchor)).map((date) => {
                  const outside = date.slice(0, 7) !== anchor.slice(0, 7);
                  const plan = planOf(date);
                  const gap = gapMinutes(gapsIn(plan));
                  const rows = kidGroups(plan)
                    .map((group) => ({ key: group.key, segments: segmentsFor(plan, group) }))
                    .filter((row) => row.segments.length > 0);
                  return (
                    <button
                      key={date}
                      type="button"
                      className={`fc-day fc-day--care${outside ? " fc-day--outside" : ""}${date === now ? " fc-day--today" : ""}`}
                      aria-label={`Edit ${formatDay(date)}`}
                      onClick={() => openDay(date)}
                    >
                      <span className="fc-day-number">{Number(date.slice(8))}</span>
                      {rows.map(({ key, segments }) => (
                        <span key={key} className="fc-mini-bar" aria-hidden="true">
                          {segments.map((seg) => (
                            <span
                              key={`${seg.kind}-${seg.start}`}
                              className={seg.kind === "gap" ? "fc-seg--gap" : undefined}
                              style={{
                                flexGrow: seg.end - seg.start,
                                ...(seg.kind === "block" ? { background: colorOf(seg.person) } : {}),
                              }}
                              title={seg.label}
                            />
                          ))}
                        </span>
                      ))}
                      {gap > 0 && <span className="fc-gap-text fc-gap-small">Gap {formatHours(gap)}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
};

export default Childcare;
