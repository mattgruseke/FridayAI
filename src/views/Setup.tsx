"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import api, { PARENT_IDS } from "../api/client";
import type {
  ChildcarePerson,
  ChildcareSchedule,
  ChildcareScheduleInput,
  Household,
  MaintenanceItem,
  ParentId,
  PlannerSettings,
  PlannerSettingsInput,
  ServiceProvider,
} from "../api/client";
import HouseFields, { emptyHouse, filledProviders, houseProblem } from "../components/HouseFields";
import type { HouseDraft } from "../components/HouseFields";
import { KidRoutineFields } from "../components/KidDayFields";
import UsualWeekFields from "../components/UsualWeekFields";
import {
  addDays,
  dayLines,
  DEFAULT_COVERAGE,
  formatDay,
  formatTime,
  gapLabel,
  gapsIn,
  inkFor,
  joinNames,
  lineText,
  normalizeTime,
  planFor,
  scheduleOn,
  startOfWeek,
} from "../config/familyCalendar";
import { formatDate, today } from "../config/homeRecords";
import { parentPersonIds, parentToken, personForParent, routineProblem, toRoutine } from "../config/kidRoutine";
import { firstName } from "../config/membership";
import {
  careContext,
  defaultPlannerSettings,
  saveUsualWeek,
  usualWeekDraft,
  usualWeekProblem,
  workLines,
  workOn,
} from "../config/weeklyPlan";
import type { UsualWeekDraft } from "../config/weeklyPlan";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../hooks/useToast";
import { getErrorMessage } from "../lib/errors";
import { draftBlocks, saveKidsWeek, saveSettings, withRemovedKids } from "../lib/kidsWeek";
import type { KidDraft } from "../lib/kidsWeek";
import { rememberSetup } from "../lib/setupMemory";
import { Field } from "./HomeRecordFields";
import "./FamilyCalendar.css";
import "./Setup.css";

// The short setup: who's at home, each parent's usual week, the kids, each kid's day,
// and the house. New accounts are taken here once (SetupCard); everyone else can come back to
// change their answers. It fills in the same usual weeks as Weekly plan and Childcare,
// and the same records as Maintenance and Service providers.

type StepId = "home" | "week" | "kids" | "kids-week" | "house" | "review";

const STEPS: Record<StepId, { label: string; title: string; help: string }> = {
  home: {
    label: "You",
    title: "Who's at home?",
    help: "A few quick questions, and your weeks fill themselves in. You can change any of it later.",
  },
  week: {
    label: "Work",
    title: "A normal work week",
    help: "Tap where you are on each day. For anywhere you travel to, add when you leave and when you're home.",
  },
  kids: { label: "Kids", title: "Any kids at home?", help: "First names are fine." },
  "kids-week": {
    label: "Their day",
    title: "The kids' normal day",
    help: "Where each kid goes, and who takes them and brings them home. If it's someone different on some days, tap varies by day.",
  },
  house: {
    label: "House",
    title: "Your house",
    help: "Tap what you have, and its upkeep goes on a schedule so nobody has to remember it.",
  },
  review: {
    label: "Your week",
    title: "Your week, filled in",
    help: "This repeats every week. When a day is different, change just that day on the Calendar.",
  },
};

type Loaded = {
  row: PlannerSettings | null;
  household: Household | null;
  people: ChildcarePerson[];
  schedules: ChildcareSchedule[];
  maintenance: MaintenanceItem[];
  providers: ServiceProvider[];
  hasTasks: boolean;
};

const YesNo = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | null;
  onChange: (value: boolean) => void;
}) => (
  <div className="setup-choice" role="group" aria-label={label}>
    {[true, false].map((choice) => (
      <button
        key={String(choice)}
        type="button"
        className={`wp-option${value === choice ? " wp-option--on" : ""}`}
        aria-pressed={value === choice}
        onClick={() => onChange(choice)}
      >
        {choice ? "Yes" : "No"}
      </button>
    ))}
  </div>
);

// Seven days from the start date, as Weekly plan and Childcare will show them.
const WeekPreview = ({
  settings,
  people,
  schedules,
  from,
}: {
  settings: PlannerSettingsInput;
  people: ChildcarePerson[];
  schedules: ChildcareSchedule[];
  from: string;
}) => {
  // A parent who isn't a childcare person until this is saved still needs a name here.
  const parents = settings.parents.map((p) => ({
    ...p,
    person_id: personForParent(p, people)?.id ?? parentToken(p.id),
  }));
  const everyone: ChildcarePerson[] = [
    ...people,
    ...parents
      .filter((p) => p.person_id === parentToken(p.id))
      .map((p) => ({ id: p.person_id, name: p.name, color: "#64748B", archived: false, created_at: "" })),
  ];
  const shown = { ...settings, parents };

  return (
    <div className="setup-preview">
      {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((date) => {
        const work = workOn(date, undefined, shown);
        const care = planFor(date, schedules, [], careContext(date, undefined, shown));
        const lines = dayLines(care, everyone);
        // Nobody's been asked to cover the kids until there's a day for them.
        const gaps = care.blocks.length > 0 ? gapsIn(care) : [];
        const working = parents.flatMap((p) => {
          const location = settings.locations.find((l) => l.id === work[p.id]?.location_id);
          return location ? [{ parent: p, location, times: workLines(work[p.id]!) }] : [];
        });
        return (
          <div key={date} className="setup-day">
            <span className="setup-day-name">{formatDay(date)}</span>
            <div className="setup-day-lines">
              {working.map(({ parent, location, times }) => (
                <span key={parent.id}>
                  <span className="wp-strong">{parent.name}</span>{" "}
                  <span className="wp-location" style={{ background: location.color, color: inkFor(location.color) }}>
                    {location.name}
                  </span>{" "}
                  {times.join(" · ")}
                </span>
              ))}
              {lines.map((line) => (
                <span key={line.key} className={line.trip && !line.trip.who ? "wp-missing" : undefined}>
                  <span className="wp-strong">{formatTime(line.time)}</span> {lineText(line, everyone)}
                </span>
              ))}
              {gaps.map((gap) => (
                <span key={`${gap.who}-${gap.start}`} className="wp-missing">
                  {gapLabel(gap)}
                </span>
              ))}
              {working.length + lines.length + gaps.length === 0 && <span className="wp-empty">Nothing planned</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const SetupSteps = ({
  row,
  household,
  people: loadedPeople,
  schedules,
  maintenance: loadedMaintenance,
  providers: loadedProviders,
  hasTasks,
}: Loaded) => {
  const { user, fullName, refreshProfile } = useAuth();
  const router = useRouter();
  const { showToast, toastElement } = useToast();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Where things stood when this opened. Every save is worked out from here, so changing
  // the start date at the end doesn't leave an earlier version behind.
  const [start] = useState(() => {
    const members = household?.members ?? [];
    const names = members.map((m) => firstName(m.full_name) ?? "");
    const base: PlannerSettingsInput = row
      ? { ...row, standard_days: row.standard_days ?? [] }
      : { ...defaultPlannerSettings(), parents: [] };
    const parents = PARENT_IDS.map(
      (id, i) => base.parents.find((p) => p.id === id) ?? { id, name: names[i] ?? "" }
    );
    const myName = firstName(fullName)?.toLowerCase();
    const me: ParentId =
      parents.find((p) => myName && p.name.trim().toLowerCase() === myName)?.id ??
      (members.findIndex((m) => m.user_id === user?.id) === 1 ? "parent_2" : "parent_1");

    const now = today();
    // The first week covers this whole week. After that, changes start today, or once
    // everything already saved is in effect: a week that begins next Monday has to be
    // what's shown here, not the blank before it.
    const begins = [
      ...PARENT_IDS.map((id) => base.standard_days.flatMap((s) => (s.parent_id === id && s.from ? [s.from] : []))),
      schedules.map((s) => s.effective_from),
    ].flatMap((dates) => [...dates].sort().slice(0, 1));
    const from = begins.length > 0 ? [now, ...begins].sort().at(-1)! : startOfWeek(now);
    const schedule = scheduleOn(from, schedules) ?? schedules.at(-1) ?? null;
    const kids = (base.kids ?? []).filter((k) => !k.archived);
    const drafts: KidDraft[] = kids.map((kid) => ({
      kid,
      groups: toRoutine(schedule?.blocks ?? [], kid.id, loadedPeople, parentPersonIds(parents, loadedPeople)),
    }));
    return {
      base,
      me,
      from,
      schedule,
      drafts,
      week: usualWeekDraft({ ...base, parents }, from),
      partnerJoined: members.length > 1,
      hasPartner: members.length > 1 ? true : row ? row.parents.length > 1 : null,
      hasKids: base.kids == null ? null : kids.length > 0,
    };
  });
  const isNew = !row;

  const [stepId, setStepId] = useState<StepId>("home");
  const [name, setName] = useState(fullName);
  const [hasPartner, setHasPartner] = useState<boolean | null>(start.hasPartner);
  // Always holds both parents, so answering "No" by mistake doesn't lose a week.
  const [week, setWeek] = useState<UsualWeekDraft>(start.week);
  const [hasKids, setHasKids] = useState<boolean | null>(start.hasKids);
  const [drafts, setDrafts] = useState<KidDraft[]>(start.drafts);
  const [newKid, setNewKid] = useState("");
  const [house, setHouse] = useState<HouseDraft>(emptyHouse);
  const [maintenance, setMaintenance] = useState(loadedMaintenance);
  const [providers, setProviders] = useState(loadedProviders);
  // One real task, so they see their own answer turn up instead of a made-up example.
  const [task, setTask] = useState("");
  const taskAdded = useRef(false);
  const [people, setPeople] = useState(loadedPeople);
  const [from, setFrom] = useState(start.from);
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a fast second tap.
  const busy = useRef(false);
  const rowId = useRef(row?.id);

  const partnerId = PARENT_IDS.find((id) => id !== start.me)!;
  const nameOf = (id: ParentId) => week.parents.find((p) => p.id === id)?.name ?? "";
  const withNames = (draft: UsualWeekDraft, names: Partial<Record<ParentId, string>>): UsualWeekDraft => ({
    ...draft,
    parents: draft.parents.map((p) => ({ ...p, name: names[p.id] ?? p.name })),
  });
  const activeWeek = (draft: UsualWeekDraft): UsualWeekDraft => ({
    ...draft,
    parents: draft.parents.filter((p) => hasPartner || p.id === start.me),
  });
  const shownWeek = activeWeek(week);
  const parents = shownWeek.parents;

  const stepsFor = (kids: KidDraft[], anyKids: boolean | null): StepId[] => [
    "home",
    "week",
    "kids",
    ...(anyKids && kids.length > 0 ? (["kids-week"] as const) : []),
    "house",
    "review",
  ];
  const steps = stepsFor(drafts, hasKids);
  const index = steps.indexOf(stepId);
  const step = STEPS[stepId];

  useEffect(() => {
    if (user) rememberSetup("seen", user.id);
  }, [user]);

  const goTo = (next: StepId) => {
    setStepId(next);
    // Start each screen at the top, where a screen reader hears its question.
    setTimeout(() => {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView({ block: "center" });
    });
  };

  // A name typed but not added yet still counts.
  const allKids = (): KidDraft[] => {
    const typed = newKid.trim();
    if (!hasKids || !typed) return drafts;
    const kid = { id: crypto.randomUUID(), name: typed };
    // The first kid named takes on whatever an older, shared schedule had.
    const groups = toRoutine(start.schedule?.blocks ?? [], kid.id, people, parentPersonIds(week.parents, people));
    return [...drafts, { kid, groups }];
  };
  const addKid = () => {
    setDrafts(allKids());
    setNewKid("");
  };

  const problemOn = (id: StepId, kids: KidDraft[]): string | null => {
    if (id === "home") {
      if (!name.trim()) return "Enter your name";
      if (hasPartner === null) return "Tap Yes or No for a partner";
      return hasPartner && !nameOf(partnerId).trim() ? "Enter your partner's first name" : null;
    }
    if (id === "week") return usualWeekProblem(shownWeek);
    if (id === "kids") return hasKids && kids.length === 0 ? "Add a kid's name, or tap No" : null;
    if (id === "kids-week") {
      for (const { kid, groups } of kids) {
        const problem = routineProblem(groups);
        if (problem) return `${kid.name}: ${problem}`;
      }
    }
    if (id === "house") return houseProblem(house);
    return null;
  };

  // My name on the plan follows Profile, unless it was already changed to something else.
  const namedWeek = () => {
    const current = nameOf(start.me);
    const follows = isNew || !current || current === firstName(fullName);
    return follows && name.trim() !== fullName ? withNames(week, { [start.me]: firstName(name) ?? "" }) : week;
  };

  // A week that's saved and wasn't touched here stays out of it, so moving the start date
  // can't put it over a later change.
  const untouched = (draft: UsualWeekDraft, id: ParentId) =>
    start.base.standard_days.some((s) => s.parent_id === id && s.weekdays) &&
    JSON.stringify(draft.places[id]) === JSON.stringify(start.week.places[id]);

  const settingsFor = (draft: UsualWeekDraft, kids: KidDraft[]): PlannerSettingsInput => ({
    ...saveUsualWeek(
      start.base,
      { ...draft, parents: activeWeek(draft).parents.filter((p) => !untouched(draft, p.id)) },
      from
    ),
    parents: activeWeek(draft).parents,
    kids: hasKids === null ? start.base.kids : withRemovedKids(start.base.kids, hasKids ? kids.map((d) => d.kid) : []),
  });

  const coverage: Omit<ChildcareScheduleInput, "blocks"> = {
    effective_from: from,
    coverage_start: start.schedule ? normalizeTime(start.schedule.coverage_start) : DEFAULT_COVERAGE.start,
    coverage_end: start.schedule ? normalizeTime(start.schedule.coverage_end) : DEFAULT_COVERAGE.end,
    coverage_days: start.schedule?.coverage_days.length ? start.schedule.coverage_days : DEFAULT_COVERAGE.days,
  };
  // Kids who weren't asked about, or whose days are as they were, keep their schedule.
  const kidsChanged = (kids: KidDraft[]) => {
    if (hasKids === null) return false;
    if (JSON.stringify(draftBlocks(hasKids ? kids : [])) !== JSON.stringify(draftBlocks(start.drafts))) return true;
    return !hasKids && !!start.schedule && start.schedule.coverage_days.length > 0;
  };

  const personAdded = (person: ChildcarePerson) =>
    setPeople((prev) => (prev.some((p) => p.id === person.id) ? prev : [...prev, person]));

  // Each one leaves the form once it's saved, so trying again after a failure, or coming
  // back to this screen, can't add it twice.
  const saveHouse = async () => {
    for (const { title, interval_months, lastDone } of house.upkeep) {
      const item = await api.home.maintenance.create({ title, interval_months, notes: null });
      setMaintenance((prev) => [...prev, item]);
      setHouse((prev) => ({ ...prev, upkeep: prev.upkeep.filter((u) => u.title !== title) }));
      if (!lastDone) continue;
      try {
        await api.home.services.create({
          item_id: item.id,
          service_on: lastDone,
          provider: null,
          cost: null,
          notes: null,
          receipts: [],
        });
      } catch {
        throw new Error(`${title} is saved, but not when it was last done. Add that in Maintenance.`);
      }
    }
    for (const { key, category, name: who, phone } of filledProviders(house)) {
      const provider = await api.home.providers.create({
        name: who.trim(),
        category,
        company: null,
        phone: phone.trim() || null,
        email: null,
        website: null,
        notes: null,
      });
      setProviders((prev) => [...prev, provider]);
      setHouse((prev) => ({ ...prev, providers: prev.providers.filter((p) => p.key !== key) }));
    }
  };

  // True if it saved. The kids' schedule waits for the end, once there's a start date.
  const save = async (draft: UsualWeekDraft, kids: KidDraft[], withSchedule: boolean) => {
    if (busy.current) return false;
    busy.current = true;
    setSaving(true);
    try {
      if (name.trim() !== fullName) {
        await api.profile.update({ full_name: name.trim() });
        // Clears the "welcome" notification, which asks for a name.
        await api.notifications.completeByType("welcome").catch(() => {});
        await refreshProfile();
      }
      await saveHouse();
      if (task.trim()) {
        await api.items.create(task.trim());
        taskAdded.current = true;
        setTask("");
      }
      const settings = settingsFor(draft, kids);
      if (withSchedule && kidsChanged(kids)) {
        await saveKidsWeek({
          settings,
          settingsId: rowId.current,
          drafts: hasKids ? kids : [],
          coverage,
          people,
          schedules,
          onPersonAdded: personAdded,
        });
      } else {
        rowId.current = (await saveSettings(settings, rowId.current)).id;
      }
      return true;
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const handleContinue = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const kids = allKids();
    const last = stepId === "review";
    // Someone who jumped between screens could have left one unfinished.
    for (const id of last ? steps : [stepId]) {
      const problem = problemOn(id, kids);
      if (!problem) continue;
      if (id !== stepId) goTo(id);
      showToast(problem, "error");
      return;
    }
    const draft = stepId === "home" ? namedWeek() : week;
    setWeek(draft);
    setDrafts(kids);
    setNewKid("");
    // A new account saves as it goes, so stopping halfway keeps what's been answered.
    if ((isNew || last) && !(await save(draft, kids, last))) return;
    if (last) {
      // The Dashboard is where a first task shows up, next to the week.
      router.push(taskAdded.current ? "/" : `/calendar?view=plan&week=${startOfWeek(from)}`);
      return;
    }
    const next = stepsFor(kids, hasKids);
    goTo(next[next.indexOf(stepId) + 1]);
  };

  // Leaves this screen's answers as they were when setup opened.
  const skip = () => {
    if (stepId === "week") {
      setWeek(withNames(start.week, { parent_1: nameOf("parent_1"), parent_2: nameOf("parent_2") }));
    } else if (stepId === "kids") {
      setHasKids(start.hasKids);
      setDrafts(start.drafts);
      setNewKid("");
      goTo(stepsFor(start.drafts, start.hasKids)[3]);
      return;
    } else if (stepId === "kids-week") {
      setDrafts((prev) =>
        prev.map((d) => ({ ...d, groups: start.drafts.find((s) => s.kid.id === d.kid.id)?.groups ?? [] }))
      );
    } else if (stepId === "house") {
      setHouse(emptyHouse());
    }
    goTo(steps[index + 1]);
  };

  const finishLater = async () => {
    const kids = allKids();
    const complete = stepsFor(kids, hasKids).every((id) => !problemOn(id, kids));
    // Anything half-answered on this screen is dropped; earlier screens are saved.
    if (complete && !(await save(stepId === "home" ? namedWeek() : week, kids, true))) return;
    router.push("/");
  };

  const previewFrom = from || start.from;
  const previewSettings = stepId === "review" ? settingsFor(week, drafts) : null;
  const previewSchedules = kidsChanged(drafts)
    ? [
        ...schedules.filter((s) => s.effective_from !== previewFrom),
        {
          ...coverage,
          id: "preview",
          effective_from: previewFrom,
          coverage_days: hasKids ? coverage.coverage_days : [],
          blocks: draftBlocks(hasKids ? drafts : []),
          created_at: "",
        },
      ]
    : schedules;
  const upkeep = [...maintenance, ...house.upkeep].map((job) => job.title);
  // Changes already saved for a later date still take over when they start.
  const nextChange = [
    ...start.base.standard_days.flatMap((s) => (s.from ? [s.from] : [])),
    ...schedules.map((s) => s.effective_from),
  ]
    .filter((date) => date > previewFrom)
    .sort()[0];

  return (
    <form onSubmit={handleContinue}>
      <ol className="setup-steps" aria-label="Setup steps">
        {steps.map((id, i) => (
          <li key={id}>
            <button
              type="button"
              className={`setup-step${i === index ? " setup-step--on" : i < index ? " setup-step--done" : ""}`}
              aria-current={i === index ? "step" : undefined}
              // The first time through goes in order; after that, jump to what's changing.
              disabled={saving || (isNew && i > index)}
              onClick={() => goTo(id)}
            >
              {STEPS[id].label}
            </button>
          </li>
        ))}
      </ol>

      <div className="setup-body">
        <h1 ref={headingRef} tabIndex={-1} className="setup-title">
          {step.title}
        </h1>
        <p className="item-meta setup-help">{step.help}</p>

        {stepId === "home" && (
          <>
            <Field label="Your name">
              <input
                className="input setup-name"
                type="text"
                maxLength={80}
                autoComplete="name"
                placeholder="First and last"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            {!start.partnerJoined && (
              <div className="setup-question">
                <span className="record-label">Do you run the house with a partner?</span>
                <YesNo label="Do you run the house with a partner?" value={hasPartner} onChange={setHasPartner} />
              </div>
            )}
            {hasPartner && (
              <Field label="Your partner's first name">
                <input
                  className="input setup-name"
                  type="text"
                  maxLength={80}
                  autoComplete="off"
                  value={nameOf(partnerId)}
                  onChange={(e) => setWeek(withNames(week, { [partnerId]: e.target.value }))}
                />
              </Field>
            )}
            {hasPartner && !start.partnerJoined && (
              <p className="item-meta">This doesn&apos;t send them anything. You can invite them from Profile when you&apos;re ready.</p>
            )}
          </>
        )}

        {stepId === "week" && (
          <UsualWeekFields
            draft={shownWeek}
            onChange={(next) =>
              setWeek({ ...next, parents: week.parents.map((p) => next.parents.find((n) => n.id === p.id) ?? p) })
            }
          />
        )}

        {stepId === "kids" && (
          <>
            <YesNo label="Any kids at home?" value={hasKids} onChange={setHasKids} />
            {hasKids && (
              <>
                {drafts.map(({ kid }) => (
                  <div key={kid.id} className="kd-kid-head">
                    <input
                      className="input"
                      type="text"
                      required
                      maxLength={80}
                      aria-label="Kid's name"
                      value={kid.name}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((d) => (d.kid.id === kid.id ? { ...d, kid: { ...kid, name: e.target.value } } : d))
                        )
                      }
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
                ))}
                <div className="fc-person-add">
                  <input
                    className="input"
                    type="text"
                    maxLength={80}
                    autoComplete="off"
                    value={newKid}
                    placeholder={drafts.length > 0 ? "Another kid's name" : "Your kid's name"}
                    aria-label="New kid's name"
                    onChange={(e) => setNewKid(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || !newKid.trim()) return;
                      e.preventDefault();
                      addKid();
                    }}
                  />
                  <button type="button" className="record-secondary" disabled={!newKid.trim()} onClick={addKid}>
                    Add
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {stepId === "kids-week" &&
          drafts.map(({ kid, groups }) => (
            <div key={kid.id} className="kd-kid">
              <span className="fc-subhead">{kid.name}</span>
              <KidRoutineFields
                kidName={kid.name}
                groups={groups}
                onChange={(next) =>
                  setDrafts((prev) => prev.map((d) => (d.kid.id === kid.id ? { ...d, groups: next } : d)))
                }
                copyFrom={drafts
                  .filter((d) => d.kid.id !== kid.id && d.groups.length > 0)
                  .map((d) => ({ name: d.kid.name, groups: d.groups }))}
                people={people}
                parents={parents}
                onPersonAdded={personAdded}
                showToast={showToast}
              />
            </div>
          ))}

        {stepId === "house" && (
          <HouseFields draft={house} onChange={setHouse} maintenance={maintenance} providers={providers} />
        )}

        {previewSettings && (
          <>
            <div className="fc-coverage">
              <Field label="Starting">
                <input className="input" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
            </div>
            {nextChange && (
              <p className="item-meta">
                You already have a change starting {formatDate(nextChange)}, which takes over then.
              </p>
            )}
            <WeekPreview settings={previewSettings} people={people} schedules={previewSchedules} from={previewFrom} />
            {upkeep.length > 0 && (
              <p className="item-meta setup-house">
                For the house, Maintenance is tracking {joinNames(upkeep)}.
              </p>
            )}
            {!hasTasks && (
              <Field label="Last one: what's one thing you've been meaning to get done? (optional)">
                <input
                  className="input setup-task"
                  type="text"
                  maxLength={200}
                  autoComplete="off"
                  placeholder="Book the dentist, fix the gate..."
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                />
                <span className="item-meta">It becomes your first task, on your Dashboard.</span>
              </Field>
            )}
          </>
        )}

        <div className="record-actions setup-actions">
          <button className="btn" type="submit" disabled={saving || (stepId === "kids" && hasKids === null)}>
            {saving ? "Saving..." : stepId === "review" ? "Save my week" : "Continue"}
          </button>
          {index > 0 && (
            <button type="button" className="record-secondary" disabled={saving} onClick={() => goTo(steps[index - 1])}>
              Back
            </button>
          )}
          {index > 0 && stepId !== "review" && (
            <button type="button" className="btn-link" disabled={saving} onClick={skip}>
              Skip this
            </button>
          )}
          <button
            type="button"
            className="btn-link record-delete"
            disabled={saving}
            onClick={() => (isNew ? finishLater() : router.push("/"))}
          >
            {isNew ? "Finish later" : "Cancel"}
          </button>
        </div>
      </div>
      {toastElement}
    </form>
  );
};

const Setup = () => {
  const [loaded, setLoaded] = useState<Loaded | "loading" | "failed">("loading");

  useEffect(() => {
    Promise.all([
      api.planner.settings.getAll(),
      api.household.get(),
      api.calendar.people.getAll(),
      api.calendar.schedules.getAll(),
      api.home.maintenance.getAll(),
      api.home.providers.getAll(),
      api.items.getAll({ upcoming: true }),
    ])
      .then(([rows, household, people, schedules, maintenance, providers, tasks]) =>
        setLoaded({ row: rows[0] ?? null, household, people, schedules, maintenance, providers, hasTasks: tasks.length > 0 })
      )
      // Nothing's editable if this fails, so a partial load can't be saved over real data.
      .catch(() => setLoaded("failed"));
  }, []);

  return (
    <div className="container">
      <div className="main">
        <div className="section">
          {typeof loaded === "object" ? (
            <SetupSteps {...loaded} />
          ) : (
            <div className="setup-body">
              <p className="item-meta">
                {loaded === "loading" ? "Loading..." : "Couldn't load your household. Refresh the page to try again."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Setup;
