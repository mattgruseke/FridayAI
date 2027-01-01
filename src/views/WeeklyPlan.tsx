"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import api, { DINNER_PLANS } from "../api/client";
import type {
  CalendarEvent,
  ChildcareOverride,
  ChildcarePerson,
  ChildcareSchedule,
  DinnerPlan,
  GroceryWeekDraft,
  Item,
  Meal,
  ParentId,
  PlannerDish,
  PlanDay,
  PlanDayInput,
  PlannerDinner,
  PlannerLocation,
  PlannerSettings,
  PlannerSettingsInput,
  PlannerStandardDay,
  PlannerWork,
} from "../api/client";
import {
  addDays,
  dayLines,
  formatDay,
  formatTime,
  holidaysOn,
  inkFor,
  normalizeTime,
  planFor,
  startOfWeek,
  gapLabel,
  gapsIn,
  joinNames,
  kidGroups,
  lineText,
  toMinutes,
  weekDates,
  weekdayOf,
  WEEKDAYS,
} from "../config/familyCalendar";
import type { DayPlan } from "../config/familyCalendar";
import { formatDate, today } from "../config/homeRecords";
import {
  careContext,
  childcareUnplanned,
  cleanWork,
  dayIssues,
  defaultPlannerSettings,
  DINNER_PLAN_LABELS,
  emptyDinner,
  emptyWork,
  locationsFor,
  rangeLabel,
  sameWork,
  saveUsualWeek,
  usualWeekDraft,
  usualWeekOn,
  usualWeekProblem,
  usualWork,
  workLines,
  workOn,
  workProblem,
} from "../config/weeklyPlan";
import {
  buildGroceryList,
  grocerySummary,
  isDinnerMeal,
  mealTimes,
  sortMeals,
  suggestDinners,
} from "../config/meals";
import type { DinnerSuggestion } from "../config/meals";
import { memberFirstNames } from "../config/membership";
import { getErrorMessage } from "../lib/errors";
import UsualWeekFields, { WorkFields } from "../components/UsualWeekFields";
import GroceryPanel from "./GroceryPanel";
import { Field } from "./HomeRecordFields";
import type { ShowToast } from "./HomeRecordFields";

const shortDay = (date: string) => WEEKDAYS[weekdayOf(date)].slice(0, 3);

const blockLabel = (start: string, end: string) => rangeLabel(toMinutes(start), toMinutes(end));

// ─── The usual week ────────────────────────────────────────────────────────

const UsualWeekPanel = ({
  row,
  settings,
  startFrom,
  onSaved,
  onCancel,
  showToast,
}: {
  row: PlannerSettings | null;
  settings: PlannerSettingsInput;
  startFrom: string;
  onSaved: (saved: PlannerSettings) => void;
  onCancel: () => void;
  showToast: ShowToast;
}) => {
  const [draft, setDraft] = useState(() => usualWeekDraft(settings, startFrom));
  const [from, setFrom] = useState(startFrom);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const nextChange = settings.standard_days
    .flatMap((s) => (s.from && s.from > from ? [s.from] : []))
    .sort()[0];

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const problem = usualWeekProblem(draft);
    if (problem) {
      showToast(problem, "error");
      return;
    }
    const input = saveUsualWeek(settings, draft, from);
    setSaving(true);
    try {
      onSaved(row ? await api.planner.settings.update(row.id, input) : await api.planner.settings.create(input));
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setSaving(false);
    }
  };

  return (
    <form ref={ref} className="fc-editor" onSubmit={handleSubmit}>
      <div className="fc-title wp-editor-title">Your usual week</div>
      <p className="item-meta fc-help">
        Tap where each of you is on a normal week, and every week fills itself in. When a day is different, change just
        that day on the plan.
        {!row && (
          <>
            {" "}
            <Link href="/setup">Or answer a few questions, and set up the kids&apos; week too →</Link>
          </>
        )}
      </p>
      <UsualWeekFields draft={draft} onChange={setDraft} />
      <div className="fc-coverage">
        <Field label="Starting">
          <input className="input" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
      </div>
      <p className="item-meta">
        Days before this keep the week they had.
        {nextChange && ` You already have a change starting ${formatDate(nextChange)}, which takes over then.`}
      </p>
      <div className="record-actions">
        <button className="btn" type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save usual week"}
        </button>
        {row && (
          <button type="button" className="btn-link" onClick={onCancel}>
            cancel
          </button>
        )}
      </div>
    </form>
  );
};

// ─── Editing a day ─────────────────────────────────────────────────────────

const WorkEditor = ({
  name,
  work,
  usual,
  usualPlaces,
  locations,
  options,
  onChange,
}: {
  name: string;
  work: PlannerWork;
  usual: PlannerWork | undefined;
  usualPlaces: PlannerStandardDay[];
  locations: PlannerLocation[];
  options: PlannerLocation[];
  onChange: (work: PlannerWork) => void;
}) => {
  const current = locations.find((l) => l.id === work.location_id);
  const changed = usual && !sameWork(cleanWork(work, locations), usual);

  // Each place brings its own usual times, so switching from one office to another
  // doesn't keep the first one's train.
  const pickLocation = (location: PlannerLocation) => {
    const match = usualPlaces.find((s) => s.work.location_id === location.id);
    onChange({ ...emptyWork(), ...match?.work, location_id: location.id });
  };

  return (
    <div className="wp-editor-section">
      <div className="wp-editor-head">
        <div className="fc-subhead">{name}&apos;s work</div>
        {changed && (
          <button type="button" className="btn-link" onClick={() => onChange({ ...emptyWork(), ...usual })}>
            back to usual
          </button>
        )}
      </div>
      <div className="wp-options" role="group" aria-label={`${name}'s work location`}>
        {[...options, ...(current && !options.some((l) => l.id === current.id) ? [current] : [])]
          .map((location) => {
            const on = work.location_id === location.id;
            return (
              <button
                key={location.id}
                type="button"
                className="wp-option"
                style={on ? { background: location.color, borderColor: location.color, color: inkFor(location.color), fontWeight: 600 } : undefined}
                aria-pressed={on}
                onClick={() => {
                  if (!on) pickLocation(location);
                }}
              >
                {location.name}
              </button>
            );
          })}
      </div>
      {current?.address && (
        <a
          className="item-meta"
          href={`https://maps.apple.com/?q=${encodeURIComponent(current.address)}`}
          target="_blank"
          rel="noreferrer"
        >
          {current.address}
        </a>
      )}
      <WorkFields work={work} kind={current?.kind} onChange={onChange} />
    </div>
  );
};

const DinnerEditor = ({
  dinner,
  settings,
  meals,
  suggestions,
  onChange,
}: {
  dinner: PlannerDinner;
  settings: PlannerSettingsInput;
  meals: Meal[];
  suggestions: DinnerSuggestion[];
  onChange: (dinner: PlannerDinner) => void;
}) => {
  const picked = meals.find((m) => m.id === dinner.meal_id);
  const pick = (meal: Meal) => onChange({ ...dinner, plan: "cook", meal: meal.name, meal_id: meal.id });
  const showPicker = !picked && (dinner.plan === null || dinner.plan === "cook" || dinner.plan === "undecided");

  return (
  <div className="wp-editor-section">
    <div className="fc-subhead">Dinner</div>
    <div className="wp-options" role="group" aria-label="Dinner plan">
      {DINNER_PLANS.map((plan: DinnerPlan) => (
        <button
          key={plan}
          type="button"
          className={`wp-option${dinner.plan === plan ? " wp-option--on" : ""}`}
          aria-pressed={dinner.plan === plan}
          onClick={() => {
            const next = dinner.plan === plan ? null : plan;
            // Only cooking a meal brings in its groceries, so anything else unlinks it.
            onChange(
              next !== "cook" && dinner.meal_id
                ? { ...dinner, plan: next, meal: null, meal_id: null }
                : { ...dinner, plan: next }
            );
          }}
        >
          {DINNER_PLAN_LABELS[plan]}
        </button>
      ))}
    </div>

    {showPicker && suggestions.length > 0 && (
      <>
        <div className="record-label">Suggestions</div>
        <div className="wp-suggestions" role="group" aria-label="Suggested dinners">
          {suggestions.map(({ meal, reason }) => (
            <button key={meal.id} type="button" className="wp-suggestion" onClick={() => pick(meal)}>
              {meal.name}
              <span className="wp-suggestion-why">{reason}</span>
            </button>
          ))}
        </div>
      </>
    )}

    {showPicker && meals.length === 0 && (
      <p className="item-meta fc-help">
        No meals to suggest yet.{" "}
        <Link href="/food" target="_blank">
          Add some in Meals
        </Link>
      </p>
    )}

    <div className="wp-times">
      {picked ? (
        <div className="wp-meal-picked">
          <span className="wp-strong">{picked.name}</span>
          {mealTimes(picked) && <span className="item-meta">{mealTimes(picked)}</span>}
          <Link href={`/food/${picked.id}`} target="_blank">
            view meal
          </Link>
          <button
            type="button"
            className="btn-link"
            onClick={() => onChange({ ...dinner, meal: null, meal_id: null })}
          >
            change
          </button>
        </div>
      ) : (
        <>
          {showPicker && meals.length > 0 && (
            <Field label="Pick from your meals">
              <select
                className="input"
                value=""
                onChange={(e) => {
                  const meal = meals.find((m) => m.id === e.target.value);
                  if (meal) pick(meal);
                }}
              >
                <option value="">Choose a meal...</option>
                {meals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Or type what's for dinner">
            <input
              className="input"
              type="text"
              maxLength={200}
              value={dinner.meal ?? ""}
              placeholder="Thai from Rye Ridge, leftovers..."
              onChange={(e) => onChange({ ...dinner, meal: e.target.value || null })}
            />
          </Field>
        </>
      )}
      <Field label="Who's handling it">
        <select
          className="input"
          value={dinner.owner ?? ""}
          onChange={(e) => onChange({ ...dinner, owner: (e.target.value || null) as ParentId | null })}
        >
          <option value="">Nobody yet</option>
          {settings.parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
    </div>
    <div className="record-label">Home for dinner?</div>
    {settings.parents.map((parent) => (
      <div key={parent.id} className="wp-home-row" role="group" aria-label={`Is ${parent.name} home for dinner?`}>
        <span className="wp-home-name">{parent.name}</span>
        {[true, false].map((value) => {
          const on = dinner.home[parent.id] === value;
          return (
            <button
              key={String(value)}
              type="button"
              className={`wp-option${on ? " wp-option--on" : ""}`}
              aria-pressed={on}
              onClick={() => {
                const home = { ...dinner.home };
                if (on) delete home[parent.id];
                else home[parent.id] = value;
                onChange({ ...dinner, home });
              }}
            >
              {value ? "Home" : "Not home"}
            </button>
          );
        })}
      </div>
    ))}
  </div>
  );
};

const SUGGESTIONS_SHOWN = 4;

const DayEditor = ({
  date,
  target,
  row,
  settings,
  care,
  nameOf,
  meals,
  days,
  onSaved,
  onCleared,
  onCancel,
  onEditChildcare,
  showToast,
}: {
  date: string;
  target: DayTarget;
  row: PlanDay | undefined;
  settings: PlannerSettingsInput;
  care: DayPlan;
  nameOf: (personId: string) => string;
  meals: Meal[];
  days: PlanDay[];
  onSaved: (saved: PlanDay, goToNextDay: boolean) => void;
  onCleared: () => void;
  onCancel: () => void;
  onEditChildcare: (date: string) => void;
  showToast: ShowToast;
}) => {
  const [work, setWork] = useState<Record<ParentId, PlannerWork>>(() => {
    const planned = workOn(date, row, settings);
    return {
      parent_1: { ...emptyWork(), ...planned.parent_1 },
      parent_2: { ...emptyWork(), ...planned.parent_2 },
    };
  });
  const [dinner, setDinner] = useState<PlannerDinner>(() => ({ ...emptyDinner(), ...row?.dinner }));
  const [dishes, setDishes] = useState<PlannerDish[]>(row?.dishes ?? []);
  const [note, setNote] = useState(row?.note ?? "");
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const dinnerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (target.part === "dinner") dinnerRef.current?.scrollIntoView({ block: "center" });
    else ref.current?.scrollIntoView({ block: "nearest" });
  }, [target]);

  // Only what's different from the usual week is saved, so the rest keeps following it.
  const changedWork = () => {
    const changed: PlanDayInput["work"] = {};
    for (const { id } of settings.parents) {
      const entry = cleanWork(work[id], settings.locations);
      const usual = usualWork(id, date, settings);
      if (entry.location_id && !(usual && sameWork(entry, usual))) changed[id] = entry;
    }
    return changed;
  };

  const buildInput = (): PlanDayInput => ({
    plan_on: date,
    work: changedWork(),
    dinner,
    dishes,
    note: note || null,
  });

  const savedSnapshot = useRef(JSON.stringify(buildInput()));
  const isDirty = () => JSON.stringify(buildInput()) !== savedSnapshot.current;

  const save = async (goToNextDay: boolean) => {
    const input = buildInput();
    for (const parent of settings.parents) {
      const problem = workProblem(cleanWork(work[parent.id], settings.locations));
      if (problem) {
        showToast(`${parent.name}: ${problem}`, "error");
        return;
      }
    }
    setSaving(true);
    try {
      onSaved(row ? await api.planner.days.update(row.id, input) : await api.planner.days.create(input), goToNextDay);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!row || !window.confirm(`Clear what's planned for ${formatDay(date)}, including dinner and notes? Work goes back to the usual week.`)) return;
    try {
      await api.planner.days.delete(row.id);
      onCleared();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const gaps = gapsIn(care);
  const dinnerMeals = meals.filter(isDinnerMeal);
  const extras = meals.filter((m) => !isDinnerMeal(m));

  return (
    <form
      ref={ref}
      className="fc-editor"
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
    >
      <div className="fc-title wp-editor-title">{formatDay(date)}</div>

      {settings.parents.map((parent) => (
        <WorkEditor
          key={parent.id}
          name={parent.name}
          work={work[parent.id]}
          locations={settings.locations}
          usual={usualWork(parent.id, date, settings)}
          usualPlaces={usualWeekOn(parent.id, date, settings)}
          options={locationsFor(parent.id, date, settings)}
          onChange={(next) => setWork((prev) => ({ ...prev, [parent.id]: next }))}
        />
      ))}

      <div className="wp-editor-section">
        <div className="wp-editor-head">
          <div className="fc-subhead">Childcare</div>
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              if (!isDirty() || window.confirm("Leave without saving your changes to this day?")) {
                onEditChildcare(date);
              }
            }}
          >
            change in Childcare
          </button>
        </div>
        <div className="item-meta">
          {kidGroups(care)
            .filter((g) => g.blocks.length > 0)
            .map(
              (g) =>
                `${g.names.length > 0 ? `${joinNames(g.names)}: ` : ""}${g.blocks
                  .map((b) => `${nameOf(b.person_id)} ${blockLabel(b.start, b.end)}`)
                  .join(", ")}`
            )
            .join(" · ") || "Nobody scheduled"}
          {gaps.length > 0 && (
            <span className="fc-gap-text">
              {" "}
              · {gaps.map(gapLabel).join(", ")}
            </span>
          )}
        </div>
      </div>

      <div ref={dinnerRef}>
        <DinnerEditor
          dinner={dinner}
          settings={settings}
          meals={dinnerMeals}
          suggestions={suggestDinners({
            date,
            day: { work, dinner },
            settings,
            meals: dinnerMeals,
            days,
            excludeIds: weekDates(date).flatMap((d) => {
              const id = days.find((row) => row.plan_on === d)?.dinner?.meal_id;
              return id && d !== date ? [id] : [];
            }),
          }).slice(0, SUGGESTIONS_SHOWN)}
          onChange={setDinner}
        />
      </div>

      {(extras.length > 0 || dishes.length > 0) && (
        <div className="wp-editor-section">
          <div className="fc-subhead">Also making</div>
          {dishes.map((dish) => (
            <div key={dish.id} className="wp-meal-picked">
              <span className="wp-strong">{dish.name}</span>
              {dish.occasion && <span className="item-meta">{dish.occasion}</span>}
              <button
                type="button"
                className="btn-link btn-link--danger"
                aria-label={`Remove ${dish.name}`}
                onClick={() => setDishes((prev) => prev.filter((d) => d.id !== dish.id))}
              >
                remove
              </button>
            </div>
          ))}
          {extras.length > 0 && (
            <div className="wp-times">
              <Field label="Add a side or dessert">
                <select
                  className="input"
                  value=""
                  onChange={(e) => {
                    const meal = extras.find((m) => m.id === e.target.value);
                    if (meal) {
                      setDishes((prev) => [
                        ...prev,
                        { id: crypto.randomUUID(), meal_id: meal.id, name: meal.name, occasion: null },
                      ]);
                    }
                  }}
                >
                  <option value="">Choose one...</option>
                  {extras
                    .filter((m) => !dishes.some((d) => d.meal_id === m.id))
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
          )}
        </div>
      )}

      <Field label="Notes for this day">
        <input
          className="input"
          type="text"
          maxLength={2000}
          value={note}
          placeholder="Anything else to sort out..."
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>

      <div className="record-actions">
        <button className="btn" type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </button>
        {weekdayOf(date) !== 0 && (
          <button type="button" className="record-secondary" disabled={saving} onClick={() => save(true)}>
            Save, next day
          </button>
        )}
        <button type="button" className="btn-link" onClick={onCancel}>
          cancel
        </button>
        {row && (
          <button type="button" className="btn-link btn-link--danger record-delete" onClick={handleClear}>
            clear this day
          </button>
        )}
      </div>
    </form>
  );
};

// ─── Showing the week ──────────────────────────────────────────────────────

const NotPlanned = ({ past }: { past: boolean }) =>
  past ? <span className="wp-empty">—</span> : <span className="wp-missing">Not planned</span>;

const WorkCell = ({ work, location, quiet }: { work?: PlannerWork; location?: PlannerLocation; quiet: boolean }) => {
  // Nobody has to say they're off on a weekend.
  if (!work || !location) return <span className="wp-empty">{quiet ? "—" : "Tap to set"}</span>;
  return (
    <>
      <span className="wp-location" style={{ background: location.color, color: inkFor(location.color) }}>
        {location.name}
      </span>
      {workLines(work).map((line) => (
        <span key={line}>{line}</span>
      ))}
    </>
  );
};

const DinnerCell = ({
  dinner,
  settings,
  past,
  suggestion,
}: {
  dinner?: PlannerDinner;
  settings: PlannerSettingsInput;
  past: boolean;
  suggestion?: Meal;
}) => {
  if (!dinner?.plan) {
    return (
      <>
        <NotPlanned past={past} />
        {suggestion && <span className="wp-try">Try: {suggestion.name}</span>}
      </>
    );
  }
  const owner = settings.parents.find((p) => p.id === dinner.owner)?.name;
  const homeNames = (value: boolean) =>
    settings.parents.filter((p) => dinner.home[p.id] === value).map((p) => p.name).join(", ");
  return (
    <>
      <span className={dinner.plan === "undecided" ? "wp-missing" : "wp-strong"}>{DINNER_PLAN_LABELS[dinner.plan]}</span>
      {dinner.meal && <span>{dinner.meal}</span>}
      {owner && <span>{owner} handling</span>}
      {homeNames(true) && <span>Home: {homeNames(true)}</span>}
      {homeNames(false) && <span>Not home: {homeNames(false)}</span>}
    </>
  );
};

const CareCell = ({
  plan,
  unplanned,
  past,
  people,
}: {
  plan: DayPlan;
  unplanned: boolean;
  past: boolean;
  people: ChildcarePerson[];
}) => {
  const gaps = gapsIn(plan);
  if (plan.blocks.length === 0 && gaps.length === 0) {
    if (!unplanned) return <span className="wp-empty">{plan.kids.length > 0 ? "Home" : "Not needed"}</span>;
    // Not a problem until they've said there are kids.
    return plan.kids.length > 0 ? <NotPlanned past={past} /> : <span className="wp-empty">{past ? "—" : "Tap to set"}</span>;
  }
  return (
    <>
      {dayLines(plan, people).map((line) => (
        <span key={line.key} className={line.trip && !line.trip.who && !past ? "wp-missing" : undefined}>
          <span className="wp-strong">{formatTime(line.time)}</span> {lineText(line, people)}
        </span>
      ))}
      {gaps.map((gap) => (
        <span key={`${gap.who}-${gap.start}`} className={past ? "wp-empty" : "wp-missing"}>
          {gapLabel(gap)}
        </span>
      ))}
      {plan.override?.note && <span className="wp-note">{plan.override.note}</span>}
    </>
  );
};

// `part` is where in the day to start: dinner is a scroll down.
type DayTarget = { date: string; part?: "dinner" };
type Panel = "usual" | DayTarget | null;

const WeeklyPlan = ({
  showToast,
  onEditChildcare,
  initialWeek,
}: {
  showToast: ShowToast;
  onEditChildcare: (date: string) => void;
  initialWeek?: string;
}) => {
  const now = today();
  const [anchor, setAnchor] = useState(initialWeek ?? now);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [groceryWeeks, setGroceryWeeks] = useState<GroceryWeekDraft[]>([]);
  const [groceriesOpen, setGroceriesOpen] = useState(false);
  const [settingsRow, setSettingsRow] = useState<PlannerSettings | null>(null);
  const [days, setDays] = useState<PlanDay[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<Item[]>([]);
  const [people, setPeople] = useState<ChildcarePerson[]>([]);
  const [schedules, setSchedules] = useState<ChildcareSchedule[]>([]);
  const [overrides, setOverrides] = useState<ChildcareOverride[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [panel, setPanel] = useState<Panel>(null);
  // First names from Profile, used to fill in the parents on first setup.
  const [memberNames, setMemberNames] = useState<string[]>([]);

  useEffect(() => {
    Promise.all([
      api.planner.settings.getAll(),
      api.planner.days.getAll(),
      api.calendar.events.getAll(),
      api.items.getAll(),
      api.calendar.people.getAll(),
      api.calendar.schedules.getAll(),
      api.calendar.overrides.getAll(),
      api.meals.getAll(),
      api.groceries.getAll(),
      // Only needed for first setup's names, so a missing household isn't an error here.
      api.household.get().catch(() => null),
    ])
      .then(([loadedSettings, loadedDays, loadedEvents, items, loadedPeople, loadedSchedules, loadedOverrides, loadedMeals, loadedWeeks, household]) => {
        setMemberNames(memberFirstNames(household));
        setMeals(sortMeals(loadedMeals));
        setGroceryWeeks(loadedWeeks);
        setSettingsRow(loadedSettings[0] ?? null);
        setDays(loadedDays);
        setEvents(loadedEvents);
        setTasks(items);
        setPeople(loadedPeople);
        setSchedules(loadedSchedules);
        setOverrides(loadedOverrides);
        setStatus("ready");
        if (loadedSettings.length === 0) setPanel("usual");
      })
      .catch((err) => {
        // Nothing's shown or editable if this fails, so a partial load can't be saved over real data.
        setStatus("failed");
        showToast(getErrorMessage(err), "error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const settings: PlannerSettingsInput = settingsRow
    ? { ...settingsRow, standard_days: settingsRow.standard_days ?? [] }
    : defaultPlannerSettings(memberNames);
  const dates = useMemo(() => weekDates(anchor), [anchor]);

  const dayByDate = useMemo(() => new Map(days.map((d) => [d.plan_on, d])), [days]);
  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const nameOf = (id: string) => personById.get(id)?.name ?? "Unknown";
  const locationOf = (id: string | null | undefined) => settings.locations.find((l) => l.id === id);

  // Before anyone has a usual week, the first one covers this whole week. After that a
  // change starts today, or with the week you're looking at if that's later.
  const hasUsualWeek = settings.standard_days.some((s) => s.weekdays);
  const usualStart = !hasUsualWeek ? startOfWeek(now) : dates[0] > now ? dates[0] : now;

  const careOf = (date: string) =>
    planFor(date, schedules, overrides, careContext(date, dayByDate.get(date), settings));

  // Days that have already passed aren't worth nagging about.
  const issues = dates
    .filter((date) => date >= now)
    .map((date) => ({
      date,
      list: dayIssues({ date, day: dayByDate.get(date), settings, care: careOf(date), schedules, people }),
    }))
    .filter((entry) => entry.list.length > 0);
  const hasUpcomingDays = dates[dates.length - 1] >= now;

  const weekOf = dates[0];
  const groceryWeek = groceryWeeks.find((w) => w.week_of === weekOf);
  const groceries = buildGroceryList({ dates, days, meals, week: groceryWeek, now });
  const groceryIssue =
    groceries.status === "to_order"
      ? `Order groceries: ${grocerySummary(groceries)}`
      : groceries.status === "changed"
        ? `${groceries.addedSinceOrder.length} new since you ordered`
        : null;

  // One idea for each open dinner, without repeating a meal across the week.
  const tryByDate = useMemo(() => {
    const result = new Map<string, Meal>();
    const used = dates.flatMap((d) => {
      const id = dayByDate.get(d)?.dinner?.meal_id;
      return id ? [id] : [];
    });
    for (const date of dates) {
      const day = dayByDate.get(date);
      if (date < now || day?.dinner?.plan) continue;
      const [best] = suggestDinners({
        date,
        day: { work: workOn(date, day, settings), dinner: day?.dinner ?? emptyDinner() },
        settings,
        meals: meals.filter(isDinnerMeal), days, excludeIds: used });
      if (best) {
        result.set(date, best.meal);
        used.push(best.meal.id);
      }
    }
    return result;
    // settings is rebuilt each render, and settingsRow is what it comes from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dates, dayByDate, days, meals, now, settingsRow]);

  const openDate = typeof panel === "object" && panel !== null ? panel.date : null;

  const groceriesRef = useRef<HTMLDivElement>(null);
  const openGroceries = () => {
    setGroceriesOpen(true);
    requestAnimationFrame(() => groceriesRef.current?.scrollIntoView({ block: "nearest" }));
  };

  const handleDaySaved = (saved: PlanDay, goToNextDay: boolean) => {
    setDays((prev) =>
      prev.some((d) => d.id === saved.id) ? prev.map((d) => (d.id === saved.id ? saved : d)) : [...prev, saved]
    );
    setPanel(goToNextDay ? { date: addDays(saved.plan_on, 1) } : null);
    showToast("Day saved");
  };

  return (
    <>
      <div className="fc-toolbar">
        <div className="fc-nav">
          <button
            type="button"
            className="record-secondary fc-arrow"
            aria-label="Previous week"
            onClick={() => setAnchor((a) => addDays(a, -7))}
          >
            ‹
          </button>
          <button
            type="button"
            className="record-secondary fc-arrow"
            aria-label="Next week"
            onClick={() => setAnchor((a) => addDays(a, 7))}
          >
            ›
          </button>
          <button type="button" className="record-secondary" onClick={() => setAnchor(now)}>
            This week
          </button>
          <span className="fc-title">
            {formatDate(dates[0])} – {formatDate(dates[6])}
          </span>
        </div>
        <div className="fc-nav">
          <button
            type="button"
            className="record-secondary"
            disabled={status !== "ready"}
            onClick={() => setPanel("usual")}
          >
            Usual week
          </button>
        </div>
      </div>

      {status === "loading" && (
        <div className="list-item">
          <div className="item-meta">Loading...</div>
        </div>
      )}

      {status === "failed" && (
        <div className="list-item">
          <div className="item-content">
            <div className="item-title muted">Couldn&apos;t load the weekly plan</div>
            <div className="item-meta">Refresh the page to try again.</div>
          </div>
        </div>
      )}

      {status === "ready" && (
        <>
          {panel === "usual" && (
            <UsualWeekPanel
              row={settingsRow}
              settings={settings}
              startFrom={usualStart}
              onSaved={(saved) => {
                setSettingsRow(saved);
                setPanel(null);
                showToast("Usual week saved");
              }}
              onCancel={() => setPanel(null)}
              showToast={showToast}
            />
          )}

          {openDate && (
            <DayEditor
              key={openDate}
              date={openDate}
              target={panel as DayTarget}
              row={dayByDate.get(openDate)}
              settings={settings}
              care={careOf(openDate)}
              nameOf={nameOf}
              meals={meals}
              days={days}
              onSaved={handleDaySaved}
              onCleared={() => {
                setDays((prev) => prev.filter((d) => d.plan_on !== openDate));
                setPanel(null);
                showToast("Day cleared");
              }}
              onCancel={() => setPanel(null)}
              onEditChildcare={onEditChildcare}
              showToast={showToast}
            />
          )}

          {!hasUsualWeek && panel === null && (
            <div className="wp-issues wp-usual-prompt">
              <span>Set your usual week once, and every week fills itself in.</span>
              <button type="button" className="btn" onClick={() => setPanel("usual")}>
                Set usual week
              </button>
            </div>
          )}

          {hasUpcomingDays &&
            (issues.length > 0 || groceryIssue ? (
              <div className="wp-issues">
                <div className="fc-subhead">Still to sort out</div>
                <ul className="wp-issue-list">
                  {issues.map(({ date, list }) => (
                    <li key={date} className="wp-issue-row">
                      <button
                        type="button"
                        className="wp-issue-day"
                        aria-label={`Plan ${formatDay(date)}`}
                        onClick={() => setPanel({ date })}
                      >
                        {shortDay(date)} {Number(date.slice(8))}
                      </button>
                      <span className="wp-issue-items">
                        {list.map(({ text, part }) => (
                          <button
                            key={text}
                            type="button"
                            className="wp-issue-text"
                            onClick={() =>
                              part === "kids" ? onEditChildcare(date) : setPanel(part === "dinner" ? { date, part } : { date })
                            }
                          >
                            {text}
                          </button>
                        ))}
                      </span>
                    </li>
                  ))}
                  {groceryIssue && (
                    <li className="wp-issue-row">
                      <button
                        type="button"
                        className="wp-issue-day"
                        aria-label="Open this week's groceries"
                        onClick={openGroceries}
                      >
                        Shop
                      </button>
                      <button type="button" className="wp-issue-text" onClick={openGroceries}>
                        {groceryIssue}
                      </button>
                    </li>
                  )}
                </ul>
              </div>
            ) : (
              <div className="wp-issues wp-issues--clear">Nothing flagged. This week is planned.</div>
            ))}

          {hasUpcomingDays && (
            <div className="wp-groceries" ref={groceriesRef}>
              <div className="wp-groceries-head">
                <span className="fc-subhead">Groceries</span>
                {groceries.status === "empty" && <span className="item-meta">No meals picked yet</span>}
                {groceries.status === "to_order" && (
                  <span className="item-meta">
                    {grocerySummary(groceries)} · <span className="wp-grocery-state--due">Not ordered</span>
                  </span>
                )}
                {groceries.status === "ordered" && (
                  <span className="item-meta">
                    {grocerySummary(groceries)} · <span className="wp-grocery-state--ok">Ordered</span>
                  </span>
                )}
                {groceries.status === "changed" && (
                  <span className="item-meta">
                    <span className="wp-grocery-state--due">{groceries.addedSinceOrder.length} new since you ordered</span>
                  </span>
                )}
                <button type="button" className="btn-link" aria-expanded={groceriesOpen} onClick={() => setGroceriesOpen((o) => !o)}>
                  {groceriesOpen ? "hide list" : "review list"}
                </button>
                <Link href={`/groceries?week=${weekOf}`} className="btn-link">
                  open full list
                </Link>
              </div>
              {groceriesOpen && (
                <GroceryPanel
                  key={weekOf}
                  weekOf={weekOf}
                  week={groceryWeek}
                  list={groceries}
                  weeks={groceryWeeks}
                  onChange={(next) =>
                    setGroceryWeeks((prev) =>
                      prev.some((w) => w.week_of === next.week_of)
                        ? prev.map((w) => (w.week_of === next.week_of ? next : w))
                        : [...prev, next]
                    )
                  }
                  showToast={showToast}
                />
              )}
            </div>
          )}

          <div className="wp-grid">
            <div className="wp-col wp-labels">
              <div className="wp-label" />
              {settings.parents.map((p) => (
                <div key={p.id} className="wp-label">
                  {p.name}
                </div>
              ))}
              <div className="wp-label">Childcare</div>
              <div className="wp-label">Dinner</div>
              <div className="wp-label">On the calendar</div>
            </div>
            {dates.map((date) => {
              const past = date < now;
              const day = dayByDate.get(date);
              const care = careOf(date);
              const work = workOn(date, day, settings);
              const weekend = [0, 6].includes(weekdayOf(date));
              const dayEvents = events
                .filter((e) => e.event_on === date)
                .sort((a, b) => (a.start_time ?? "").localeCompare(b.start_time ?? ""));
              const dayTasks = tasks.filter((t) => t.scheduled_on === date && !t.done);
              const cellProps = {
                type: "button" as const,
                className: "wp-cell",
                onClick: () => setPanel({ date }),
              };
              return (
                <div key={date} className="wp-col">
                  <div className={`wp-head${date === now ? " wp-head--today" : ""}`}>
                    <span>{shortDay(date)}</span>
                    <span className="wp-head-date">{Number(date.slice(8))}</span>
                  </div>
                  {settings.parents.map(({ id, name }) => (
                    <button key={id} {...cellProps} aria-label={`Plan ${name}'s work on ${formatDay(date)}`}>
                      <span className="wp-cell-label">{name}</span>
                      <WorkCell work={work[id]} location={locationOf(work[id]?.location_id)} quiet={past || weekend} />
                    </button>
                  ))}
                  <button {...cellProps} aria-label={`Childcare on ${formatDay(date)}`}>
                    <span className="wp-cell-label">Childcare</span>
                    <CareCell
                      plan={care}
                      unplanned={childcareUnplanned(date, care, schedules)}
                      past={past}
                      people={people}
                    />
                  </button>
                  <button {...cellProps} aria-label={`Plan dinner on ${formatDay(date)}`}>
                    <span className="wp-cell-label">Dinner</span>
                    <DinnerCell dinner={day?.dinner} settings={settings} past={past} suggestion={tryByDate.get(date)} />
                  </button>
                  <div className="wp-cell wp-cell--calendar">
                    <span className="wp-cell-label">On the calendar</span>
                    {holidaysOn(date).map((title) => (
                      <span key={title} className="wp-empty">
                        {title}
                      </span>
                    ))}
                    {dayEvents.map((event) => (
                      <span key={event.id}>
                        <span className="wp-strong">{event.title}</span>
                        {event.start_time && ` ${formatTime(normalizeTime(event.start_time))}`}
                      </span>
                    ))}
                    {dayTasks.map((task) => (
                      <span key={task.id}>
                        Task: {task.title}
                        {task.scheduled_time && ` ${formatTime(normalizeTime(task.scheduled_time))}`}
                      </span>
                    ))}
                    {day?.dishes?.map((dish) => (
                      <span key={dish.id}>
                        Make: <span className="wp-strong">{dish.name}</span>
                        {dish.occasion && ` for ${dish.occasion}`}
                      </span>
                    ))}
                    {day?.note && <span className="wp-note">{day.note}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
};

export default WeeklyPlan;
