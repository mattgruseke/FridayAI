"use client";

// The "Repeats" setting in a task's details (TaskList.tsx). Each change saves right
// away. The rules for what comes next are in src/config/repeat.ts.

import { useState } from "react";
import type { Item, RepeatInput } from "../api/client";
import { fromDateString, today } from "../config/homeRecords";
import { describeRepeat, MAX_EVERY, WEEKDAYS, type RepeatUnit } from "../config/repeat";

type Choice = "none" | RepeatUnit | "custom";

const PRESETS: { id: Choice; label: string }[] = [
  { id: "none", label: "Doesn't repeat" },
  { id: "day", label: "Every day" },
  { id: "week", label: "Every week" },
  { id: "month", label: "Every month" },
  { id: "year", label: "Every year" },
  { id: "custom", label: "Custom..." },
];

const UNIT_PLURALS: Record<RepeatUnit, string> = { day: "days", week: "weeks", month: "months", year: "years" };

const choiceOf = (item: Item): Choice =>
  !item.repeat_unit ? "none" : (item.repeat_every ?? 1) > 1 ? "custom" : item.repeat_unit;

export default function RepeatField({
  item,
  onRepeat,
}: {
  item: Item;
  onRepeat: (item: Item, repeat: RepeatInput) => void;
}) {
  const [choice, setChoice] = useState<Choice>(choiceOf(item));
  const [every, setEvery] = useState(String(item.repeat_every ?? 1));

  const unit = item.repeat_unit ?? null;
  const weekdays = item.repeat_weekdays ?? [];
  const fromDone = !!item.repeat_from_done;
  // Weekly starts on the due date's day, or today's.
  const defaultDay = fromDateString(item.due_on ?? today()).getDay();

  const save = (next: Partial<NonNullable<RepeatInput>> & { unit: RepeatUnit }) => {
    const nextUnit = next.unit;
    onRepeat(item, {
      unit: nextUnit,
      every: next.every ?? item.repeat_every ?? 1,
      weekdays: nextUnit === "week" ? (next.weekdays ?? (weekdays.length ? weekdays : [defaultDay])) : [],
      from_done: next.from_done ?? fromDone,
    });
  };

  const pick = (next: Choice) => {
    setChoice(next);
    if (next === "none") return onRepeat(item, null);
    if (next === "custom") {
      // Keeps the current unit; "every 2" is the usual reason to go custom.
      const n = Math.max(2, Number(every) || 2);
      setEvery(String(n));
      return save({ unit: unit ?? "week", every: n });
    }
    setEvery("1");
    save({ unit: next, every: 1 });
  };

  const saveEvery = () => {
    const n = Math.min(MAX_EVERY, Math.max(1, Math.floor(Number(every)) || 1));
    setEvery(String(n));
    if (unit && n !== (item.repeat_every ?? 1)) save({ unit, every: n });
  };

  const toggleDay = (day: number) => {
    if (!unit) return;
    const next = weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day];
    if (next.length === 0) return; // at least one day
    save({ unit, weekdays: next });
  };

  return (
    <div className="task-repeat">
      <div className="task-repeat-row">
        <label className="task-field">
          <span className="task-field-label">Repeats</span>
          <select className="input" value={choice} onChange={(e) => pick(e.target.value as Choice)}>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {choice === "custom" && unit && (
          <div className="task-repeat-custom">
            <span>every</span>
            <input
              className="input task-repeat-every"
              type="number"
              min={1}
              max={MAX_EVERY}
              value={every}
              aria-label="Repeat every how many"
              onChange={(e) => setEvery(e.target.value)}
              onBlur={saveEvery}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <select
              className="input"
              aria-label="Repeat unit"
              value={unit}
              onChange={(e) => save({ unit: e.target.value as RepeatUnit })}
            >
              {(Object.keys(UNIT_PLURALS) as RepeatUnit[]).map((u) => (
                <option key={u} value={u}>
                  {UNIT_PLURALS[u]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {unit === "week" && !fromDone && (
        <div className="task-weekdays" role="group" aria-label="Repeat on these days">
          {WEEKDAYS.map((label, day) => (
            <button
              key={label}
              type="button"
              className="task-status task-weekday"
              aria-pressed={weekdays.includes(day)}
              onClick={() => toggleDay(day)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {unit && (
        <>
          <label className="task-repeat-check">
            <input
              type="checkbox"
              checked={fromDone}
              onChange={(e) => save({ unit, from_done: e.target.checked })}
            />
            Count from when I finish it
            <span className="muted"> (instead of a fixed schedule)</span>
          </label>
          <div className="item-meta">
            {describeRepeat({ unit, every: item.repeat_every ?? 1, weekdays, fromDone })}. Checking it off adds the
            next one{fromDone ? "" : " on the schedule"}; it shows up in your list{" "}
            {unit === "day" || unit === "week" ? "the day before" : "a week before"} it&apos;s due.
          </div>
        </>
      )}
    </div>
  );
}
