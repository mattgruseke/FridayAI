"use client";

import { useEffect, useRef, useState } from "react";
import type { LocationKind, ParentId, PlannerLocation, PlannerWork } from "../api/client";
import { formatTime, inkFor, WEEK_ORDER, WEEKDAYS } from "../config/familyCalendar";
import { emptyWork, newLocation } from "../config/weeklyPlan";
import type { UsualPlace, UsualWeekDraft } from "../config/weeklyPlan";
import { Field } from "../views/HomeRecordFields";
import "./UsualWeekFields.css";

// The times for one place: when you leave and when you're back. How you get there and
// the hours you work are optional, so they stay folded away.
export const WorkFields = ({
  work,
  kind,
  onChange,
}: {
  work: PlannerWork;
  kind: LocationKind | undefined;
  onChange: (work: PlannerWork) => void;
}) => {
  if (!kind || kind === "off") return null;
  const timeField = (label: string, field: "leave_at" | "start" | "end" | "home_at") => (
    <Field label={label}>
      <input
        className="input"
        type="time"
        value={work[field] ?? ""}
        onChange={(e) => onChange({ ...work, [field]: e.target.value || null })}
      />
    </Field>
  );
  const details = [
    work.commute,
    kind === "home" && work.start && `from ${formatTime(work.start)}`,
    work.end && `until ${formatTime(work.end)}`,
  ].filter(Boolean);

  return (
    <div className="uw-times">
      {kind === "commute" && (
        <div className="uw-main-times">
          {timeField("Leave home (optional)", "leave_at")}
          {timeField("Start work", "start")}
          {timeField("Back home", "home_at")}
        </div>
      )}
      <details className="uw-details">
        <summary>
          {kind === "commute" ? "More details" : "Work hours (optional)"}
          {details.length > 0 && <span className="item-meta"> · {details.join(", ")}</span>}
        </summary>
        <div className="wp-times">
          {kind === "commute" && (
            <Field label="How you get there">
              <input
                className="input"
                type="text"
                maxLength={80}
                value={work.commute ?? ""}
                placeholder="7:22 train, drive..."
                onChange={(e) => onChange({ ...work, commute: e.target.value || null })}
              />
            </Field>
          )}
          {kind === "home" && timeField("Start work", "start")}
          {timeField("Finish work", "end")}
        </div>
      </details>
    </div>
  );
};

// Starting names for another place to work. Every name can be changed.
const PLACE_IDEAS = ["Coworking space", "Second office", "Family or friend's house", "Client site"];

const WORKDAYS = WEEK_ORDER.slice(0, 5);

// One parent: a row for each place, a column for each day, one tap per day.
const ParentWeek = ({
  draft,
  parentId,
  onChange,
}: {
  draft: UsualWeekDraft;
  parentId: ParentId;
  onChange: (draft: UsualWeekDraft) => void;
}) => {
  const { parents, locations } = draft;
  const places = draft.places[parentId];
  const parent = parents.find((p) => p.id === parentId);
  const name = parent?.name || "Parent";
  const [showWeekend, setShowWeekend] = useState(() => places.some((p) => p.weekdays.some((d) => d === 0 || d === 6)));
  const [adding, setAdding] = useState(false);
  // The place whose name is being edited, so its box is shown and ready to type in.
  const [naming, setNaming] = useState<string | null>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const days = showWeekend ? WEEK_ORDER : WORKDAYS;

  useEffect(() => {
    if (naming) cardsRef.current?.querySelector<HTMLInputElement>(`[data-place="${naming}"]`)?.select();
  }, [naming]);

  const placeAt = (id: string) => places.find((p) => p.work.location_id === id);
  const setPlaces = (next: UsualPlace[], nextLocations = locations) =>
    onChange({ ...draft, locations: nextLocations, places: { ...draft.places, [parentId]: next } });

  // The places this parent goes, then home and off, which everyone has.
  const commutes = places.flatMap((p) => {
    const location = locations.find((l) => l.id === p.work.location_id);
    return location?.kind === "commute" ? [location] : [];
  });
  const rows = [
    ...commutes,
    ...(["home", "off"] as const).flatMap((kind) =>
      locations.filter((l) => l.kind === kind && (!l.archived || placeAt(l.id)?.weekdays.length))
    ),
  ];
  const otherPlaces = locations.filter((l) => l.kind === "commute" && !l.archived && l.name && !placeAt(l.id));

  // One place per day: picking a new one moves the day, and tapping it again clears it.
  const tapDay = (location: PlannerLocation, weekday: number) => {
    const wasOn = placeAt(location.id)?.weekdays.includes(weekday);
    const cleared = places.map((p) => ({ ...p, weekdays: p.weekdays.filter((d) => d !== weekday) }));
    if (wasOn) return setPlaces(cleared);
    setPlaces(
      placeAt(location.id)
        ? cleared.map((p) => (p.work.location_id === location.id ? { ...p, weekdays: [...p.weekdays, weekday] } : p))
        : [...cleared, { weekdays: [weekday], work: { ...emptyWork(), location_id: location.id } }]
    );
  };

  const addPlace = (place: PlannerLocation | string) => {
    const isNew = typeof place === "string";
    const added = isNew ? newLocation(place, locations) : place;
    setPlaces(
      [...places, { weekdays: [], work: { ...emptyWork(), location_id: added.id } }],
      isNew ? [...locations, added] : locations
    );
    setAdding(false);
    setNaming(added.id);
  };

  const updateLocation = (id: string, change: Partial<PlannerLocation>) =>
    onChange({ ...draft, locations: locations.map((l) => (l.id === id ? { ...l, ...change } : l)) });

  // Somewhere the other parent still goes stays available. Otherwise it's archived,
  // which keeps its name on past days.
  const removePlace = (id: string) => {
    const usedByOther = parents.some(
      (p) => p.id !== parentId && draft.places[p.id].some((place) => place.work.location_id === id)
    );
    setPlaces(
      places.filter((p) => p.work.location_id !== id),
      usedByOther ? locations : locations.map((l) => (l.id === id ? { ...l, name: l.name || "Unnamed", archived: true } : l))
    );
  };

  return (
    <div className="wp-editor-section">
      <input
        className="input uw-name"
        type="text"
        required
        maxLength={80}
        aria-label="Parent's name"
        value={parent?.name ?? ""}
        onChange={(e) =>
          onChange({ ...draft, parents: parents.map((p) => (p.id === parentId ? { ...p, name: e.target.value } : p)) })
        }
      />

      <div className={`uw-grid${showWeekend ? " uw-grid--full" : ""}`}>
        <div className="uw-row" aria-hidden="true">
          <span />
          {days.map((d) => (
            <span key={d} className="uw-day-head">
              {WEEKDAYS[d].slice(0, 3)}
            </span>
          ))}
        </div>
        {rows.map((location) => (
          <div
            key={location.id}
            className="uw-row"
            role="group"
            aria-label={`${name}: days at ${location.name || "new place"}`}
          >
            {location.kind === "off" ? (
              <span className="uw-place">{location.name}</span>
            ) : (
              <button
                type="button"
                className="uw-place uw-place--edit"
                aria-label={`Rename ${location.name || "new place"}`}
                onClick={() => {
                  // Asked for again, so the box gets selected again.
                  setNaming(null);
                  setTimeout(() => setNaming(location.id));
                }}
              >
                {location.name || "New place"} <span className="uw-edit-hint">edit</span>
              </button>
            )}
            {days.map((d) => {
              const on = Boolean(placeAt(location.id)?.weekdays.includes(d));
              return (
                <button
                  key={d}
                  type="button"
                  className="uw-cell"
                  style={
                    on
                      ? { background: location.color, borderColor: location.color, color: inkFor(location.color) }
                      : undefined
                  }
                  aria-pressed={on}
                  aria-label={`${WEEKDAYS[d]}: ${location.name || "new place"}`}
                  onClick={() => tapDay(location, d)}
                >
                  {on ? "✓" : ""}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="uw-links">
        <button type="button" className="record-secondary" aria-expanded={adding} onClick={() => setAdding((o) => !o)}>
          + Add a location
        </button>
        {!showWeekend && (
          <button type="button" className="btn-link" onClick={() => setShowWeekend(true)}>
            + weekends
          </button>
        )}
      </div>
      {adding && (
        <div className="wp-options" role="group" aria-label={`Add a place ${name} works`}>
          {otherPlaces.map((l) => (
            <button key={l.id} type="button" className="wp-option" onClick={() => addPlace(l)}>
              {l.name}
            </button>
          ))}
          {PLACE_IDEAS.map((idea) => (
            <button key={idea} type="button" className="wp-option" onClick={() => addPlace(idea)}>
              {idea}
            </button>
          ))}
          <button type="button" className="wp-option" onClick={() => addPlace("")}>
            Something else
          </button>
        </div>
      )}

      <div ref={cardsRef} className="uw-cards">
        {rows.map((location) => {
          if (location.kind === "off") return null;
          const place = placeAt(location.id);
          if (location.kind === "home" && !place?.weekdays.length && naming !== location.id) return null;
          return (
            <div key={location.id} className="uw-place-card" style={{ borderLeftColor: location.color }}>
              <div className="uw-place-head">
                <Field label="Name">
                  <input
                    className="input"
                    type="text"
                    required
                    maxLength={80}
                    data-place={location.id}
                    placeholder="Downtown office, WeWork, Mom's house..."
                    value={location.name}
                    onChange={(e) => updateLocation(location.id, { name: e.target.value })}
                  />
                </Field>
                {location.kind === "commute" && (
                  <button
                    type="button"
                    className="btn-link btn-link--danger"
                    aria-label={`Remove ${location.name || "this place"} for ${name}`}
                    onClick={() => removePlace(location.id)}
                  >
                    remove
                  </button>
                )}
              </div>
              {place && (
                <WorkFields
                  work={place.work}
                  kind={location.kind}
                  onChange={(work) =>
                    setPlaces(places.map((p) => (p.work.location_id === location.id ? { ...p, work } : p)))
                  }
                />
              )}
              {location.kind === "commute" && (
                <Field label="Address (optional)">
                  <input
                    className="input"
                    type="text"
                    maxLength={200}
                    value={location.address ?? ""}
                    onChange={(e) => updateLocation(location.id, { address: e.target.value || null })}
                  />
                </Field>
              )}
              {location.kind === "commute" && !place?.weekdays.length && (
                <span className="item-meta">No set days? Add the times, then pick it on any day of the plan.</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// Both parents' usual weeks. Used by the Weekly plan and by setup.
const UsualWeekFields = ({
  draft,
  onChange,
}: {
  draft: UsualWeekDraft;
  onChange: (draft: UsualWeekDraft) => void;
}) => (
  <>
    {draft.parents.map((p) => (
      <ParentWeek key={p.id} draft={draft} parentId={p.id} onChange={onChange} />
    ))}
  </>
);

export default UsualWeekFields;
