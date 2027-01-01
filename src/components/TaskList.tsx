"use client";

import { useEffect, useRef, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import Link from "next/link";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent, Modifier } from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import api from "../api/client";
import { LockBadge, LockButton, useCanLock } from "./Lock";
import type { Item, ItemFlag, ItemStatus, ServiceProvider } from "../api/client";
import { formatScheduled, normalizeTime, statusForSchedule } from "../config/familyCalendar";
import { fromDateString, telHref, today } from "../config/homeRecords";
import { PROVIDER_CATEGORIES } from "../config/homeManagerIntake";
import {
  boxFor,
  boxLabel,
  EITHER_LABEL,
  FLAGS,
  flagLabel,
  isPressing,
  isUrgent,
  matchesStatus,
  peopleFor,
  STATUS_LABELS,
} from "../config/tasks";
import type { Person, StatusFilter } from "../config/tasks";
import { getErrorMessage } from "../lib/errors";
import LinkPanel from "./LinkPanel";
import RepeatField from "./RepeatField";
import { describeRepeat, isWaiting, ruleOf } from "../config/repeat";
import type { ItemUpdateResult, RepeatInput } from "../api/client";
import type { ToastAction } from "../hooks/useToast";
import "./TaskList.css";

const STATUSES = Object.keys(STATUS_LABELS) as ItemStatus[];

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

// Where a row at `index` ends up if the drag were dropped right now, so the
// priority numbers update while dragging rather than only on drop.
const liveIndex = (index: number, activeIndex: number, overIndex: number) => {
  if (activeIndex < 0 || overIndex < 0) return index;
  if (index === activeIndex) return overIndex;
  if (activeIndex < index && index <= overIndex) return index - 1;
  if (overIndex <= index && index < activeIndex) return index + 1;
  return index;
};

// "Dec 21, 2026", for when a task was added (shown inside the opened task).
const formatAdded = (createdAt: string) =>
  new Date(createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

const completedTime = (item: Item) =>
  item.completed_at ? new Date(item.completed_at).getTime() : 0;

const formatCompleted = (completedAt: string | null) =>
  completedAt
    ? `Finished ${new Date(completedAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })}`
    : "Finished (date not recorded)";

type ItemEdit = Pick<Item, "title" | "notes" | "is_private">;

const daysUntil = (date: string) =>
  Math.round((fromDateString(date).getTime() - fromDateString(today()).getTime()) / 86_400_000);

// "today", "tomorrow", "Nov 12", or "Nov 12, 2027" outside this year.
const formatDue = (date: string) => {
  const days = daysUntil(date);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  const d = fromDateString(date);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
};

// The due date next to a task's name. The date input sits invisibly over the chip, so
// a tap opens the phone's own picker; on a computer, clicking asks the browser to open
// its calendar. A finished task only shows a date it already had.
const DueDate = ({ item, onDue }: { item: Item; onDue: RowActions["onDue"] }) => {
  const due = item.due_on ?? null;
  if (item.done && !due) return null;

  // Overdue is red; due within 3 days is filled in so it stands out; within a week it
  // is outlined. Due within a week is what makes a task urgent (see boxFor).
  const days = due ? daysUntil(due) : null;
  const tone =
    item.done || days === null
      ? ""
      : days < 0
        ? " task-due--overdue"
        : isPressing(item)
          ? " task-due--pressing"
          : isUrgent(item)
            ? " task-due--soon"
            : "";

  return (
    <span className="task-due-wrap">
      <span className={`task-due${due ? " task-due--set" : ""}${tone}`} aria-hidden="true">
        {due ? `Due ${formatDue(due)}` : "+ Due date"}
      </span>
      <input
        type="date"
        className="task-due-input"
        aria-label={due ? `Due ${formatDue(due)}. Change the due date for ${item.title}` : `Set a due date for ${item.title}`}
        value={due ?? ""}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker();
          } catch {
            // Older browsers: clicking focuses the field, which still lets you type a date.
          }
        }}
        onChange={(e) => {
          // Typing a date over a saved one passes through blank, so blank isn't a clear;
          // the × next to the date is.
          const next = e.target.value;
          if (next && next !== due) onDue(item, next);
        }}
      />
      {due && (
        <button
          type="button"
          className="task-due-clear"
          aria-label={`Clear the due date for ${item.title}`}
          title="Clear due date"
          onClick={() => onDue(item, null)}
        >
          ×
        </button>
      )}
    </span>
  );
};

// The flag next to the due date: must do, nice to do, or one day. Like the due date,
// a native picker sits invisibly over the chip. The tooltip says which box that puts it in.
const FlagChip = ({ item, onFlag }: { item: Item; onFlag: RowActions["onFlag"] }) => {
  const flag = item.flag ?? null;
  if (item.done && !flag) return null;
  const box = boxFor(item);
  return (
    <span className="task-due-wrap" title={box ? boxLabel(box) : undefined}>
      <span className={`task-flag${flag ? ` task-flag--${flag}` : ""}`} aria-hidden="true">
        {flag ? (
          <>
            <svg width="9" height="10" viewBox="0 0 9 10" fill="currentColor" aria-hidden="true">
              <path d="M1 0h1v10H1zM2 1h6L6.5 3.5 8 6H2z" />
            </svg>
            {flagLabel(flag)}
          </>
        ) : (
          "+ Flag"
        )}
      </span>
      <select
        className="task-due-input"
        aria-label={
          flag ? `${flagLabel(flag)} (${boxLabel(box)}). Change the flag for ${item.title}` : `Flag ${item.title}`
        }
        value={flag ?? ""}
        onChange={(e) => onFlag(item, (e.target.value || null) as ItemFlag | null)}
      >
        <option value="">No flag</option>
        {FLAGS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label} — {f.hint}
          </option>
        ))}
      </select>
    </span>
  );
};

// Where an open task stands, as one colored pill under its name. Like the flag, a
// native picker sits invisibly over it, so a tap opens the phone's own list.
// Scheduled needs a date to reach the calendar, so picking it without one opens the task.
const StatusChip = ({
  item,
  onStatus,
  onExpand,
}: {
  item: Item;
  onStatus: RowActions["onStatus"];
  onExpand: RowActions["onExpand"];
}) => (
  // Inside the clickable line under the name: a tap here changes the status, not opens the task.
  <span className="task-due-wrap" onClick={(e) => e.stopPropagation()}>
    <span className={`task-status task-status-chip task-status--${item.status}`} aria-hidden="true">
      {STATUS_LABELS[item.status]}
      <svg width="8" height="8" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="m2 3.5 3 3 3-3" />
      </svg>
    </span>
    <select
      className="task-due-input"
      aria-label={`Status: ${STATUS_LABELS[item.status]}. Change the status of ${item.title}`}
      value={item.status}
      onChange={(e) => {
        const next = e.target.value as ItemStatus;
        onStatus(item, next);
        if (next === "scheduled" && !item.scheduled_on) onExpand(item.id);
      }}
    >
      {STATUSES.map((status) => (
        <option key={status} value={status}>
          {STATUS_LABELS[status]}
        </option>
      ))}
    </select>
  </span>
);

// Who a task is for, next to its status. Like the flag, a native picker sits over the chip.
// Only shown when there are two of you.
const PersonChip = ({
  item,
  people,
  onPerson,
}: {
  item: Item;
  people: Person[];
  onPerson: RowActions["onPerson"];
}) => {
  const person = people.find((p) => p.id === item.assigned_to);
  if (people.length === 0 || (item.done && !person)) return null;
  return (
    <span className="task-due-wrap" onClick={(e) => e.stopPropagation()}>
      <span className={`task-person${person ? " task-person--set" : ""}`} aria-hidden="true">
        {person?.name ?? EITHER_LABEL}
      </span>
      <select
        className="task-due-input"
        aria-label={`For ${person?.name ?? "either of you"}. Change who does ${item.title}`}
        value={person?.id ?? ""}
        onChange={(e) => onPerson(item, e.target.value || null)}
      >
        <PersonOptions people={peopleFor(item, people)} />
      </select>
    </span>
  );
};

export const PersonOptions = ({ people }: { people: Person[] }) => (
  <>
    <option value="">{EITHER_LABEL}</option>
    {people.map((p) => (
      <option key={p.id} value={p.id}>
        {p.name}
      </option>
    ))}
  </>
);

// All the statuses as buttons, plus Done, inside an opened task.
const StatusButtons = ({
  item,
  onStatus,
  onToggle,
}: {
  item: Item;
  onStatus: RowActions["onStatus"];
  onToggle: RowActions["onToggle"];
}) => (
  <div className="task-statuses" role="group" aria-label={`Status of ${item.title}`}>
    {STATUSES.map((status) => {
      const active = !item.done && item.status === status;
      return (
        <button
          key={status}
          type="button"
          className={`task-status task-status--${status}`}
          aria-pressed={active}
          onClick={() => {
            if (!active) onStatus(item, status);
          }}
        >
          {STATUS_LABELS[status]}
        </button>
      );
    })}
    <button
      type="button"
      className="task-status task-status--done"
      aria-pressed={item.done}
      onClick={() => {
        if (!item.done) onToggle(item);
      }}
    >
      Done
    </button>
  </div>
);

type RowActions = {
  onToggle: (item: Item) => void;
  onStatus: (item: Item, status: ItemStatus) => void;
  onEdit: (item: Item, edit: Partial<ItemEdit>) => void;
  onFlag: (item: Item, flag: ItemFlag | null) => void;
  onSchedule: (item: Item, date: string | null, time: string | null) => void;
  onProvider: (item: Item, providerId: string | null) => void;
  onPerson: (item: Item, personId: string | null) => void;
  people: Person[];
  providers: ServiceProvider[];
  onDue: (item: Item, date: string | null) => void;
  onRepeat: (item: Item, repeat: RepeatInput) => void;
  onDelete: (item: Item) => void;
  onExpand: (id: string | null) => void;
  expandedId: string | null;
};

type RowBodyProps = RowActions & {
  item: Item;
  meta: string;
};

const providerFor = (item: Item, providers: ServiceProvider[]) =>
  item.provider_id ? providers.find((p) => p.id === item.provider_id) : undefined;

// Who the task is handed to, picked from the Service providers page, grouped by trade.
const ProviderField = ({
  item,
  providers,
  onProvider,
}: {
  item: Item;
  providers: ServiceProvider[];
  onProvider: RowActions["onProvider"];
}) => {
  const assigned = providerFor(item, providers);
  const trades = [
    ...PROVIDER_CATEGORIES,
    ...new Set(providers.map((p) => p.category).filter((c) => !PROVIDER_CATEGORIES.includes(c))),
  ]
    .map((trade) => ({
      trade,
      rows: providers.filter((p) => p.category === trade).sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((g) => g.rows.length > 0);

  return (
    <div className="task-provider">
      <label className="task-field">
        <span className="task-field-label">Service provider</span>
        <select
          className="input"
          value={assigned?.id ?? ""}
          onChange={(e) => onProvider(item, e.target.value || null)}
        >
          <option value="">{providers.length === 0 ? "None added yet" : "Not assigned"}</option>
          {trades.map((g) => (
            <optgroup key={g.trade} label={g.trade}>
              {g.rows.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.company ? `${p.name} (${p.company})` : p.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {assigned?.phone && (
        <a className="btn-link" href={telHref(assigned.phone)}>
          call {assigned.phone}
        </a>
      )}
      {assigned?.email && (
        <a className="btn-link" href={`mailto:${assigned.email}`}>
          email
        </a>
      )}
      <Link className="btn-link" href="/providers">
        {providers.length === 0 ? "add providers" : "manage providers"}
      </Link>
    </div>
  );
};

// The opened view of a task. Each field saves when it loses focus.
const TaskDetails = ({
  item,
  onEdit,
  onSchedule,
  onProvider,
  onRepeat,
  onStatus,
  onToggle,
  onDelete,
  providers,
  onPerson,
  people,
  onClose,
}: {
  item: Item;
  onEdit: RowActions["onEdit"];
  onSchedule: RowActions["onSchedule"];
  onProvider: RowActions["onProvider"];
  onRepeat: RowActions["onRepeat"];
  onStatus: RowActions["onStatus"];
  onToggle: RowActions["onToggle"];
  onDelete: RowActions["onDelete"];
  providers: ServiceProvider[];
  onPerson: RowActions["onPerson"];
  people: Person[];
  onClose: () => void;
}) => {
  const savedTime = item.scheduled_time ? normalizeTime(item.scheduled_time) : "";
  const [title, setTitle] = useState(item.title);
  const [notes, setNotes] = useState(item.notes ?? "");
  const [date, setDate] = useState(item.scheduled_on ?? "");
  const [time, setTime] = useState(savedTime);
  const canLock = useCanLock();

  const saveTitle = () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setTitle(item.title);
    } else if (trimmed !== item.title) {
      onEdit(item, { title: trimmed });
    }
  };

  const saveNotes = () => {
    const trimmed = notes.trim() || null;
    if (trimmed !== item.notes) onEdit(item, { notes: trimmed });
  };

  const saveSchedule = () => {
    if (date === (item.scheduled_on ?? "") && (!date || time === savedTime)) return;
    onSchedule(item, date || null, date ? time || null : null);
  };

  const clearSchedule = () => {
    setDate("");
    setTime("");
    onSchedule(item, null, null);
  };

  return (
    <div className="task-details">
      <StatusButtons item={item} onStatus={onStatus} onToggle={onToggle} />
      <label className="task-field">
        <span className="task-field-label">Task name</span>
        <input
          className="input"
          type="text"
          value={title}
          maxLength={500}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
      {people.length > 0 && (
        <label className="task-field">
          <span className="task-field-label">Who&apos;s doing it</span>
          <select className="input" value={item.assigned_to ?? ""} onChange={(e) => onPerson(item, e.target.value || null)}>
            <PersonOptions people={peopleFor(item, people)} />
          </select>
          {item.is_private && <span className="item-meta">Private tasks can only be yours.</span>}
        </label>
      )}
      <div className="task-schedule">
        <label className="task-field">
          <span className="task-field-label">Scheduled for</span>
          <input
            className="input"
            type="date"
            value={date}
            autoFocus={item.status === "scheduled" && !item.scheduled_on && !item.done}
            onChange={(e) => setDate(e.target.value)}
            onBlur={saveSchedule}
          />
        </label>
        <label className="task-field">
          <span className="task-field-label">Time (optional)</span>
          <input
            className="input"
            type="time"
            value={time}
            disabled={!date}
            onChange={(e) => setTime(e.target.value)}
            onBlur={saveSchedule}
          />
        </label>
        {item.scheduled_on && (
          <button type="button" className="btn-link" onClick={clearSchedule}>
            take off calendar
          </button>
        )}
      </div>
      {!item.done && <RepeatField key={`${item.id}-${item.repeat_unit ?? "none"}`} item={item} onRepeat={onRepeat} />}
      <ProviderField item={item} providers={providers} onProvider={onProvider} />
      <label className="task-field">
        <span className="task-field-label">Notes</span>
        <textarea
          className="input task-notes"
          value={notes}
          rows={4}
          maxLength={5000}
          placeholder="Add details, reminders, phone numbers..."
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
        />
      </label>
      {canLock(item) && (
        <LockButton withLabel locked={!!item.is_private} onToggle={() => onEdit(item, { is_private: !item.is_private })} />
      )}
      <LinkPanel type="task" id={item.id} />
      <div className="item-meta">Added {formatAdded(item.created_at)}</div>
      <div className="task-details-actions">
        <button type="button" className="btn btn-danger-outline" onClick={() => onDelete(item)}>
          Delete
        </button>
        <button type="button" className="btn-link" onClick={onClose}>
          close
        </button>
      </div>
    </div>
  );
};

const RowBody = ({
  item,
  meta,
  onToggle,
  onStatus,
  onEdit,
  onFlag,
  onSchedule,
  onProvider,
  providers,
  onPerson,
  people,
  onDue,
  onRepeat,
  onDelete,
  onExpand,
  expandedId,
}: RowBodyProps) => {
  const assigned = providerFor(item, providers);
  return (
  <>
    <input
      type="checkbox"
      checked={item.done}
      onChange={() => onToggle(item)}
      aria-label={item.done ? "Mark as open" : "Mark as done"}
    />
    <div className="item-content">
      <div className="task-title-line">
        <button
          type="button"
          className="task-open"
          aria-expanded={expandedId === item.id}
          onClick={() => onExpand(expandedId === item.id ? null : item.id)}
        >
          <span className={`item-title${item.done ? " item-title--done" : isPressing(item) ? " item-title--pressing" : ""}`}>
            <span>{item.title}</span>
            <LockBadge row={item} />
            {item.notes && (
              <svg
                className="task-note-flag"
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                role="img"
                aria-label={`Notes: ${item.notes}`}
              >
                <title>{item.notes}</title>
                <path d="M3 1.5h7l3 3v10H3z" />
                <path d="M5.5 7h5M5.5 10h5" />
              </svg>
            )}
          </span>
        </button>
        <DueDate item={item} onDue={onDue} />
        <FlagChip item={item} onFlag={onFlag} />
      </div>
      {/* Clicking the line under the name opens the task too; the name is the keyboard way in. */}
      {(() => {
        const parts = [
          meta && <span key="meta">{meta}</span>,
          item.repeat_unit && !item.done && (
            <span key="repeat" className="task-repeat-tag" title="Repeats">
              ↻ {describeRepeat(ruleOf(item)!)}
            </span>
          ),
          item.scheduled_on && (
            <span key="when" className="task-when">
              Scheduled {formatScheduled(item.scheduled_on, item.scheduled_time)}
            </span>
          ),
          assigned && (
            <span key="who" className="task-who">
              {assigned.name}
              {assigned.phone && ` ${assigned.phone}`}
            </span>
          ),
        ].filter(Boolean);
        const named = people.length > 0 && (!item.done || people.some((p) => p.id === item.assigned_to));
        const chip = (!item.done || named) && (
          <>
            {!item.done && <StatusChip item={item} onStatus={onStatus} onExpand={onExpand} />}
            {named && <PersonChip item={item} people={people} onPerson={onPerson} />}
          </>
        );
        if (!chip && parts.length === 0) return null;
        return (
          <div className="item-meta task-meta" onClick={() => onExpand(expandedId === item.id ? null : item.id)}>
            {chip}
            {parts.map((part, i) => (
              <span key={i}>
                {(i > 0 || chip) && " · "}
                {part}
              </span>
            ))}
          </div>
        );
      })()}
    </div>
    {expandedId === item.id && (
      <TaskDetails
        item={item}
        onEdit={onEdit}
        onSchedule={onSchedule}
        onProvider={onProvider}
        onRepeat={onRepeat}
        onStatus={onStatus}
        onToggle={onToggle}
        onDelete={onDelete}
        providers={providers}
        onPerson={onPerson}
        people={people}
        onClose={() => onExpand(null)}
      />
    )}
  </>
  );
};

// `priorities` holds the number shown at each position in the current list. With
// a filter on, they're the rows' places among all open items, not 1, 2, 3.
const OpenRow = ({
  item,
  priorities,
  ...actions
}: RowActions & { item: Item; priorities: number[] }) => {
  const {
    activeIndex,
    attributes,
    index,
    isDragging,
    listeners,
    overIndex,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: item.id });

  return (
    <div
      ref={setNodeRef}
      id={`task-${item.id}`}
      className={`list-item task-row${isDragging ? " task-row--dragging" : ""}`}
      style={{
        transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
        transition,
      }}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="task-handle"
        aria-label={`Reorder ${item.title}`}
        {...attributes}
        {...listeners}
      >
        <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
          <circle cx="2" cy="2" r="1.5" />
          <circle cx="8" cy="2" r="1.5" />
          <circle cx="2" cy="8" r="1.5" />
          <circle cx="8" cy="8" r="1.5" />
          <circle cx="2" cy="14" r="1.5" />
          <circle cx="8" cy="14" r="1.5" />
        </svg>
      </button>
      <span className="task-priority" title="Priority">
        {priorities[liveIndex(index, activeIndex, overIndex)]}
      </span>
      <RowBody
        item={item}
        meta=""
        {...actions}
      />
    </div>
  );
};

type TaskListProps = {
  items: Item[];
  setItems: Dispatch<SetStateAction<Item[]>>;
  showToast: (message: string, type?: "success" | "error" | "info", action?: ToastAction) => void;
  emptyHint: string; // shown when there are no items at all
  // Which statuses show; the picker is in the Tasks page's toolbar.
  filter: StatusFilter;
  onFilter: (filter: StatusFilter) => void;
  // Whose tasks show, from the same toolbar; empty people means there's only one of you.
  people: Person[];
  personId: string | null; // null shows everyone's
  showsPerson: (item: Item) => boolean;
  onReveal: (item: Item) => void; // a link to a task the person filter might hide
  afterOpen?: ReactNode; // under the open tasks
};

// Open items, in priority order and drag-to-reorder, above a collapsible list
// of finished ones. One list: flags and due dates mark what matters, not sections.
const TaskList = ({ items, setItems, showToast, emptyHint, filter, onFilter, people, personId, showsPerson, onReveal, afterOpen }: TaskListProps) => {
  const [showFinished, setShowFinished] = useState(false);
  const [showComingUp, setShowComingUp] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [providers, setProviders] = useState<ServiceProvider[]>([]);
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Links to a task (#task-<id>) from the calendar, the Dashboard or another item:
  // open it and bring it into view, including when it's already on this page.
  useEffect(() => {
    const open = () => {
      const target = window.location.hash.match(/^#task-(.+)$/)?.[1];
      const item = target ? items.find((i) => i.id === target) : undefined;
      if (!item) return;
      onFilter("all");
      onReveal(item);
      setExpandedId(item.id);
      if (item.done) setShowFinished(true);
      if (isWaiting(item, today())) setShowComingUp(true);
      requestAnimationFrame(() =>
        document.getElementById(`task-${item.id}`)?.scrollIntoView({ block: "center" })
      );
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A task still works without its provider's details, so a failed load stays quiet.
  useEffect(() => {
    api.home.providers.getAll().then(setProviders).catch(() => {});
  }, []);

  // Repeat copies wait under "Coming up" until shortly before they're due.
  const now = today();
  const comingUp = items
    .filter((i) => isWaiting(i, now) && (showsPerson(i) || i.id === expandedId))
    .sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? ""));
  const open = items.filter((i) => !i.done && !isWaiting(i, now)).sort((a, b) => a.sort_order - b.sort_order);
  const finished = items.filter((i) => i.done && (showsPerson(i) || i.id === expandedId)).sort((a, b) => completedTime(b) - completedTime(a));

  // An opened task stays put when its status or person changes, so picking Scheduled while
  // filtered to something else can still ask for a date.
  const visible = open.filter((i) => (showsPerson(i) && matchesStatus(i, filter)) || i.id === expandedId);
  const openCount = open.filter(showsPerson).length;

  // Numbered by each row's place among all open items, even with a filter on.
  const priorities = visible.map((i) => open.indexOf(i) + 1);

  // Switching to someone's tasks closes an opened one that isn't theirs, which would
  // otherwise stay in the list.
  useEffect(() => {
    const opened = items.find((i) => i.id === expandedId);
    if (opened && !showsPerson(opened)) setExpandedId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId]);

  // A new task might not match the filter, which would look like it never saved.
  const itemCount = useRef(items.length);
  useEffect(() => {
    if (items.length > itemCount.current) onFilter("all");
    itemCount.current = items.length;
  }, [items.length]);

  // Saves `changes` optimistically. Only those fields are touched afterwards, so
  // saves that overlap (editing a note, then clicking a status) can't undo each other.
  const saveChanges = async (
    item: Item,
    changes: Partial<Item>,
    payload: Parameters<typeof api.items.update>[1]
  ) => {
    const pick = (source: Item) =>
      Object.fromEntries(
        Object.keys(changes).map((key) => [key, source[key as keyof Item]])
      ) as Partial<Item>;
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...changes } : i)));
    try {
      const updated = await api.items.update(item.id, payload);
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...pick(updated) } : i)));
      afterRepeat(updated);
    } catch (err) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...pick(item) } : i)));
      showToast(getErrorMessage(err), "error");
    }
  };

  // A repeating task checked off comes back with its next copy; un-checked, with the
  // id of the copy it took back.
  const afterRepeat = (updated: ItemUpdateResult) => {
    const { spawned, removed_id } = updated;
    if (spawned) {
      setItems((prev) => [...prev.filter((i) => i.id !== spawned.id), spawned]);
      showToast(
        isWaiting(spawned, today())
          ? `Next one added under Coming up, due ${formatDue(spawned.due_on!)}`
          : `Next one added, due ${formatDue(spawned.due_on!)}`,
        "info"
      );
    }
    if (removed_id) setItems((prev) => prev.filter((i) => i.id !== removed_id));
    if (updated.repeat_error) showToast(updated.repeat_error, "error");
  };

  // Setting a repeat can also set the due date, so the whole saved task comes back.
  const handleRepeat = async (item: Item, repeat: RepeatInput) => {
    try {
      const { spawned: _s, removed_id: _r, repeat_error: _e, ...saved } = await api.items.update(item.id, { repeat });
      setItems((prev) => prev.map((i) => (i.id === item.id ? saved : i)));
      if (repeat && !item.due_on && saved.due_on) showToast(`Repeats. First one due ${formatDue(saved.due_on)}`, "info");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const handleToggle = (item: Item) => {
    const done = !item.done;
    const completed_at = done ? new Date().toISOString() : null;
    saveChanges(item, { done, completed_at }, { done });
  };

  // Picking a status on a finished item also reopens it.
  const handleStatus = (item: Item, status: ItemStatus) =>
    saveChanges(item, { status, done: false, completed_at: null }, { status, done: false });

  const handleEdit = (item: Item, edit: Partial<ItemEdit>) => {
    // Nobody else can see a private task, so locking one takes your partner's name off it.
    const partner = edit.is_private && people.find((p) => p.id === item.assigned_to && !p.isMe);
    if (!partner) return saveChanges(item, edit, edit);
    const changes = { ...edit, assigned_to: null };
    showToast(`Private now, so it's no longer assigned to ${partner.name}.`, "info");
    return saveChanges(item, changes, changes);
  };

  const handlePerson = (item: Item, assigned_to: string | null) => saveChanges(item, { assigned_to }, { assigned_to });

  const handleFlag = (item: Item, flag: ItemFlag | null) => saveChanges(item, { flag }, { flag });


  const handleSchedule = (item: Item, date: string | null, time: string | null) => {
    const changes = {
      scheduled_on: date,
      scheduled_time: time,
      status: statusForSchedule(item, date),
    };
    saveChanges(item, changes, changes);
  };

  const handleProvider = (item: Item, provider_id: string | null) =>
    saveChanges(item, { provider_id }, { provider_id });

  const handleDue = (item: Item, due_on: string | null) => saveChanges(item, { due_on }, { due_on });

  // Deleting waits a few seconds so Undo can bring the task back untouched. Leaving the
  // page sends any that are still waiting.
  const pendingDeletes = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const UNDO_MS = 5000;

  const sendDelete = async (item: Item) => {
    pendingDeletes.current.delete(item.id);
    try {
      await api.items.delete(item.id);
    } catch (err) {
      setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [...prev, item]));
      showToast(getErrorMessage(err), "error");
    }
  };

  const handleDelete = (item: Item) => {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    if (expandedId === item.id) setExpandedId(null);
    pendingDeletes.current.set(item.id, setTimeout(() => sendDelete(item), UNDO_MS));
    showToast("Task deleted", "success", {
      label: "Undo",
      onClick: () => {
        clearTimeout(pendingDeletes.current.get(item.id));
        pendingDeletes.current.delete(item.id);
        setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [...prev, item]));
      },
    });
  };

  useEffect(() => {
    const pending = pendingDeletes.current;
    const flush = () => {
      for (const [id, timer] of pending) {
        clearTimeout(timer);
        pending.delete(id);
        api.items.delete(id).catch(() => {});
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const rows = visible;
    const from = rows.findIndex((i) => i.id === active.id);
    const to = rows.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;
    const reordered = arrayMove(rows, from, to);

    // Same swap the API makes: these items trade the sort_order values they hold,
    // so tasks hidden by the filter keep their places.
    const newOrder = new Map(reordered.map((item, i) => [item.id, rows[i].sort_order]));
    const oldOrder = new Map(rows.map((item) => [item.id, item.sort_order]));
    setItems((prev) =>
      prev.map((i) => {
        const sort_order = newOrder.get(i.id);
        return sort_order === undefined ? i : { ...i, sort_order };
      })
    );
    try {
      await api.items.reorder(reordered.map((i) => i.id));
    } catch (err) {
      // Only these rows changed, so only they go back.
      setItems((prev) =>
        prev.map((i) => {
          const sort_order = oldOrder.get(i.id);
          return sort_order === undefined ? i : { ...i, sort_order };
        })
      );
      showToast(getErrorMessage(err), "error");
    }
  };

  const actions = {
    onToggle: handleToggle,
    onStatus: handleStatus,
    onEdit: handleEdit,
    onFlag: handleFlag,
    onSchedule: handleSchedule,
    onProvider: handleProvider,
    providers,
    onPerson: handlePerson,
    people,
    onDue: handleDue,
    onRepeat: handleRepeat,
    onDelete: handleDelete,
    onExpand: setExpandedId,
    expandedId,
  };

  return (
    <>
      <div className="task-heading">
        Open Items <span className="task-count">{openCount}</span>
      </div>
      {open.length === 0 ? (
        <div className="list-item">
          <div className="item-content">
            <div className="item-title muted">
              {items.length === 0 ? "No items yet" : "No open items"}
            </div>
            {items.length === 0 && <div className="item-meta">{emptyHint}</div>}
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className="list-item">
          <div className="item-content">
            <div className="item-title muted">{filter === "overdue" ? "Nothing overdue" : openCount === 0 ? "Nothing assigned here yet" : "No open items match this filter"}</div>
          </div>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[verticalOnly]}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={visible.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <div>
              {visible.map((item) => (
                <OpenRow key={item.id} item={item} priorities={priorities} {...actions} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {afterOpen}

      {comingUp.length > 0 && (
        <>
          <button
            type="button"
            className="task-heading task-heading--toggle"
            aria-expanded={showComingUp}
            onClick={() => setShowComingUp((prev) => !prev)}
          >
            <span className={`task-chevron${showComingUp ? " task-chevron--open" : ""}`} aria-hidden="true">
              ›
            </span>
            Coming up <span className="task-count">{comingUp.length}</span>
          </button>
          {showComingUp && (
            <div>
              {comingUp.map((item) => (
                <div key={item.id} id={`task-${item.id}`} className="list-item task-row task-row--finished">
                  <RowBody item={item} meta={`Shows up ${formatDue(item.show_from!)}`} {...actions} />
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <button
        type="button"
        className="task-heading task-heading--toggle"
        aria-expanded={showFinished}
        onClick={() => setShowFinished((prev) => !prev)}
      >
        <span className={`task-chevron${showFinished ? " task-chevron--open" : ""}`} aria-hidden="true">
          ›
        </span>
        Finished Tasks <span className="task-count">{finished.length}</span>
      </button>
      {showFinished &&
        (finished.length === 0 ? (
          <div className="list-item">
            <div className="item-meta">Nothing finished yet.</div>
          </div>
        ) : (
          <div>
            {finished.map((item) => (
              <div key={item.id} id={`task-${item.id}`} className="list-item task-row task-row--finished">
                <RowBody item={item} meta={formatCompleted(item.completed_at)} {...actions} />
              </div>
            ))}
          </div>
        ))}
    </>
  );
};

export default TaskList;
