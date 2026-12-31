"use client";

import { useRef, useState } from "react";
import api, { BUS } from "../api/client";
import type { ChildcarePerson, PlannerParent } from "../api/client";
import {
  isPlace,
  nextPersonColor,
  SUGGESTED_PEOPLE,
  SUGGESTED_PLACES,
  theirPlace,
  WEEK_ORDER,
  WEEKDAYS,
} from "../config/familyCalendar";
import {
  HOME,
  isParentToken,
  needsPickup,
  needsTrip,
  newGroup,
  personForParent,
  personOptions,
  sameWho,
  weekdaysLabel,
  whoOn,
  WORKDAYS,
} from "../config/kidRoutine";
import type { KidDay, KidStop, PersonOption, RoutineGroup, Who } from "../config/kidRoutine";
import { getErrorMessage } from "../lib/errors";
import type { ShowToast } from "../views/HomeRecordFields";
import "./KidDayFields.css";

const ADD = "add";

type Shared = {
  people: ChildcarePerson[];
  parents: PlannerParent[];
  onPersonAdded: (person: ChildcarePerson) => void;
  showToast: ShowToast;
};

// Adds someone who helps, or a place they go. A name that's already there is used as it
// is, so nobody ends up listed twice.
export const AddPerson = ({
  people,
  onPersonAdded,
  onDone,
  showToast,
}: Omit<Shared, "parents"> & { onDone: (person: ChildcarePerson | null) => void }) => {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"person" | "place">("person");
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a fast second tap.
  const busy = useRef(false);

  const add = async (raw: string, as: "person" | "place") => {
    const wanted = raw.trim();
    if (!wanted || busy.current) return;
    const existing = people.find((p) => !p.archived && p.name.trim().toLowerCase() === wanted.toLowerCase());
    if (existing) {
      onDone(existing);
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      const person = await api.calendar.people.create({
        name: wanted,
        color: nextPersonColor(people),
        archived: false,
        kind: as,
      });
      onPersonAdded(person);
      setName("");
      onDone(person);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const unused = (names: string[]) =>
    names.filter((n) => !people.some((p) => !p.archived && p.name.trim().toLowerCase() === n.toLowerCase()));

  return (
    <div className="kd-add">
      <div className="wp-options" role="group" aria-label="Quick add">
        {unused(SUGGESTED_PEOPLE).map((n) => (
          <button key={n} type="button" className="wp-option" disabled={saving} onClick={() => add(n, "person")}>
            {n}
          </button>
        ))}
        {unused(SUGGESTED_PLACES).map((n) => (
          <button key={n} type="button" className="wp-option" disabled={saving} onClick={() => add(n, "place")}>
            {n}
          </button>
        ))}
      </div>
      <div className="kd-add-row">
        <input
          className="input"
          type="text"
          maxLength={80}
          value={name}
          placeholder="Or type a name"
          aria-label="New person or place"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            // This sits inside bigger forms, which Enter would otherwise submit.
            if (e.key !== "Enter") return;
            e.preventDefault();
            add(name, kind);
          }}
        />
        <select
          className="input"
          aria-label="Person or place"
          value={kind}
          onChange={(e) => setKind(e.target.value as "person" | "place")}
        >
          <option value="person">Person</option>
          <option value="place">Place</option>
        </select>
        <button type="button" className="btn" disabled={saving || !name.trim()} onClick={() => add(name, kind)}>
          Add
        </button>
        <button type="button" className="btn-link" onClick={() => onDone(null)}>
          cancel
        </button>
      </div>
    </div>
  );
};

// Everyone who could do a trip, for a dropdown.
export const MoverOptions = ({ options }: { options: PersonOption[] }) => (
  <>
    {options
      .filter((o) => o.parent || !o.place || !isPlace(o.place))
      .map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    <option value={BUS}>Bus</option>
  </>
);

// Who does a trip. In a usual week it can be someone different on some days.
const WhoField = ({
  label,
  who,
  weekdays,
  options,
  onChange,
}: {
  label: string;
  who: Who;
  weekdays?: number[];
  options: PersonOption[];
  onChange: (who: Who) => void;
}) => {
  const [open, setOpen] = useState(false);
  const canVary = !!weekdays && weekdays.length > 1;
  const varies = canVary && (open || weekdays.some((d) => d in who.on));

  if (varies) {
    return (
      <div className="kd-field kd-field--who">
        <span className="kd-who-head">
          <span className="record-label">{label}</span>
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setOpen(false);
              onChange({ usual: who.usual, on: {} });
            }}
          >
            same every day
          </button>
        </span>
        <span className="kd-who-days">
          {WEEK_ORDER.filter((d) => weekdays.includes(d)).map((d) => (
            <label key={d} className="kd-who-day">
              <span className="record-label">{WEEKDAYS[d].slice(0, 3)}</span>
              <select
                className="input"
                aria-label={`${label}, ${WEEKDAYS[d]}`}
                value={whoOn(who, d) ?? ""}
                onChange={(e) => onChange({ ...who, on: { ...who.on, [d]: e.target.value || null } })}
              >
                <option value="">?</option>
                <MoverOptions options={options} />
              </select>
            </label>
          ))}
        </span>
      </div>
    );
  }
  return (
    <div className="kd-field">
      <span className="kd-who-head">
        <span className="record-label">{label}</span>
        {canVary && (
          <button type="button" className="btn-link" onClick={() => setOpen(true)}>
            varies by day
          </button>
        )}
      </span>
      <select
        className="input"
        aria-label={label}
        value={who.usual ?? ""}
        onChange={(e) => onChange({ usual: e.target.value || null, on: {} })}
      >
        <option value="">Choose...</option>
        <MoverOptions options={options} />
      </select>
    </div>
  );
};

// A dropdown value for a stop: whose place it is, or who's with them at yours.
const AT_HOME = "at-home:";
const stopValue = ({ person_id, at }: KidStop) =>
  at === "home" && person_id && person_id !== HOME ? `${AT_HOME}${person_id}` : person_id;

// One day for one kid: each step is a time, where they are, and who gets them there.
export const KidDayFields = ({
  kidName,
  day,
  onChange,
  weekdays,
  people,
  parents,
  onPersonAdded,
  showToast,
}: Shared & { kidName: string; day: KidDay; onChange: (day: KidDay) => void; weekdays?: number[] }) => {
  // The step waiting on a newly added person.
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const { stops, end, brings } = day;
  const movers = (who: Who) => [who.usual, ...Object.values(who.on)];
  const options = personOptions(parents, people, [
    ...movers(brings),
    ...stops.flatMap((s) => [s.person_id, ...movers(s.takes)]),
  ]);
  const helpers = options.filter((o) => !o.parent && !(o.place && isPlace(o.place)));
  const places = options.filter((o) => o.place && isPlace(o.place));

  const update = (key: string, change: Partial<KidStop>) =>
    onChange({ ...day, stops: stops.map((s) => (s.key === key ? { ...s, ...change } : s)) });

  // "Leaves Preschool at": each trip starts from the stop before it.
  const leaving = (stop: KidStop) => {
    const option = options.find((o) => o.id === stop.person_id);
    if (stop.at === "home") return "Leaves home at";
    if (!option) return "Leaves at";
    return `Leaves ${option.place && isPlace(option.place) ? option.name : theirPlace(option.name)} at`;
  };

  const pickWhere = (stop: KidStop, value: string) => {
    if (value === ADD) {
      setAddingTo(stop.key);
      return;
    }
    const home = value.startsWith(AT_HOME) || value === HOME;
    const person_id = value.replace(AT_HOME, "");
    // A nanny who has them at home usually went to get them, so start with that.
    const helper = home && person_id !== HOME && !parents.some((p) => personForParent(p, people)?.id === person_id) && !isParentToken(person_id);
    const unset = stop.takes.usual === null && Object.keys(stop.takes.on).length === 0;
    update(stop.key, {
      person_id,
      at: home ? "home" : "away",
      ...(helper && unset ? { takes: sameWho(person_id) } : {}),
    });
  };

  const addStop = () => {
    // It starts when the day was going to end, and the day runs a bit longer.
    const [hour, minute] = end.split(":").map(Number);
    const later = hour + 2 < 24 ? `${String(hour + 2).padStart(2, "0")}:${String(minute).padStart(2, "0")}` : "23:59";
    onChange({
      ...day,
      stops: [...stops, { key: crypto.randomUUID(), person_id: "", at: "away", start: end, takes: brings }],
      end: later,
      brings: sameWho(null),
    });
  };

  return (
    <div className="kd-day">
      {stops.map((stop, i) => (
        <div key={stop.key} className="kd-stop-wrap">
          <div className="kd-stop">
            <label className="kd-field kd-field--time">
              <span className="record-label">
                {i > 0 ? leaving(stops[i - 1]) : stop.at === "home" ? "From" : "Leaves home by"}
              </span>
              <input
                className="input"
                type="time"
                required
                value={stop.start}
                onChange={(e) => update(stop.key, { start: e.target.value })}
              />
            </label>
            <label className="kd-field">
              <span className="record-label">{stop.at === "home" ? `${kidName} is` : `${kidName} goes to`}</span>
              <select className="input" value={stopValue(stop)} onChange={(e) => pickWhere(stop, e.target.value)}>
                <option value="">Choose...</option>
                {places.length > 0 && (
                  <optgroup label="At">
                    {places.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {helpers.length > 0 && (
                  <optgroup label="At their house">
                    {helpers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {theirPlace(o.name)}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="At your house">
                  {[...helpers, ...options.filter((o) => o.parent)].map((o) => (
                    <option key={o.id} value={`${AT_HOME}${o.id}`}>
                      Home with {o.name}
                    </option>
                  ))}
                  {i > 0 && <option value={HOME}>Home, whoever&apos;s there</option>}
                </optgroup>
                <option value={ADD}>+ Add a person or place</option>
              </select>
            </label>
            {needsTrip(stops, i) ? (
              <WhoField
                label={stop.at === "home" ? `Who brings ${kidName} home` : `Who takes ${kidName} there`}
                who={stop.takes}
                weekdays={weekdays}
                options={options}
                onChange={(takes) => update(stop.key, { takes })}
              />
            ) : (
              <span className="item-meta kd-no-trip">No trip: already home</span>
            )}
            {stops.length > 1 && (
              <button
                type="button"
                className="btn-link btn-link--danger kd-remove"
                aria-label={`Remove step ${i + 1}`}
                onClick={() => onChange({ ...day, stops: stops.filter((s) => s.key !== stop.key) })}
              >
                remove
              </button>
            )}
          </div>
          {addingTo === stop.key && (
            <AddPerson
              people={people}
              onPersonAdded={onPersonAdded}
              showToast={showToast}
              onDone={(person) => {
                // A nanny usually comes to you; anyone else is usually their place. Either
                // can be switched in the list.
                if (person) pickWhere(stop, /nanny|sitter|au pair/i.test(person.name) ? `${AT_HOME}${person.id}` : person.id);
                setAddingTo(null);
              }}
            />
          )}
        </div>
      ))}
      <button type="button" className="btn-link fc-add-block" onClick={addStop}>
        + then goes somewhere else
      </button>
      <div className="kd-stop kd-stop--end">
        <label className="kd-field kd-field--time">
          <span className="record-label">{needsPickup(stops) ? leaving(stops[stops.length - 1]) : "Until"}</span>
          <input
            className="input"
            type="time"
            required
            value={end}
            onChange={(e) => onChange({ ...day, end: e.target.value })}
          />
        </label>
        {needsPickup(stops) ? (
          <WhoField
            label={`Who brings ${kidName} home`}
            who={brings}
            weekdays={weekdays}
            options={options}
            onChange={(next) => onChange({ ...day, brings: next })}
          />
        ) : (
          <span className="item-meta kd-no-trip">
            Then {parents.length > 1 ? "one of you" : parents[0]?.name} has {kidName}
          </span>
        )}
      </div>
    </div>
  );
};

// A kid's whole week: usually one day repeated, with room for days that differ.
export const KidRoutineFields = ({
  kidName,
  groups,
  onChange,
  copyFrom = [],
  ...shared
}: Shared & {
  kidName: string;
  groups: RoutineGroup[];
  onChange: (groups: RoutineGroup[]) => void;
  copyFrom?: { name: string; groups: RoutineGroup[] }[];
}) => {
  // One day belongs to one routine, so tapping it here takes it off the others.
  const tapDay = (key: string, weekday: number) =>
    onChange(
      groups.map((g) => {
        const has = g.weekdays.includes(weekday);
        const without = g.weekdays.filter((d) => d !== weekday);
        return g.key === key && !has ? { ...g, weekdays: [...without, weekday] } : { ...g, weekdays: without };
      })
    );
  const openDays = WORKDAYS.filter((d) => !groups.some((g) => g.weekdays.includes(d)));

  if (groups.length === 0) {
    return (
      <div className="kd-start">
        <button type="button" className="record-secondary" onClick={() => onChange([newGroup(WORKDAYS)])}>
          + Set {kidName}&apos;s day
        </button>
        {copyFrom.map((other) => (
          <button
            key={other.name}
            type="button"
            className="record-secondary"
            onClick={() => onChange(other.groups.map((g) => newGroup(g.weekdays, g.day)))}
          >
            Same as {other.name}
          </button>
        ))}
      </div>
    );
  }

  return (
    <>
      {groups.map((group, index) => (
        <div key={group.key} className="kd-group">
          <div className="kd-days" role="group" aria-label={`Days for ${kidName}'s routine ${index + 1}`}>
            {WEEK_ORDER.map((d) => {
              const on = group.weekdays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  className={`wp-option${on ? " wp-option--on" : ""}`}
                  aria-pressed={on}
                  aria-label={WEEKDAYS[d]}
                  onClick={() => tapDay(group.key, d)}
                >
                  {WEEKDAYS[d].slice(0, 3)}
                </button>
              );
            })}
            <button
              type="button"
              className="btn-link btn-link--danger"
              aria-label={`Remove ${kidName}'s ${weekdaysLabel(group.weekdays) || "unused"} routine`}
              onClick={() => onChange(groups.filter((g) => g.key !== group.key))}
            >
              remove
            </button>
          </div>
          <KidDayFields
            {...shared}
            kidName={kidName}
            day={group.day}
            weekdays={group.weekdays}
            onChange={(day) => onChange(groups.map((g) => (g.key === group.key ? { ...g, day } : g)))}
          />
        </div>
      ))}
      <button
        type="button"
        className="btn-link fc-add-block"
        onClick={() => onChange([...groups, newGroup(openDays, groups[0].day)])}
      >
        + different places or times on some days
      </button>
    </>
  );
};
