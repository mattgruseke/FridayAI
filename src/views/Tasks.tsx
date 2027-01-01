"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import api, { ITEM_STATUSES } from "../api/client";
import type { Item, ItemBox, ItemFlag, ItemStatus } from "../api/client";
import TaskList, { PersonOptions } from "../components/TaskList";
import { formatScheduled } from "../config/familyCalendar";
import {
  BOXES,
  boxFor,
  boxLabel,
  FLAGS,
  flagForBox,
  flagLabel,
  isFor,
  isOverdue,
  matchesStatus,
  needsSorting,
  NOT_CATEGORIZED,
  peopleFor,
  SORTING_EVENT,
  STATUS_COLUMNS,
  STATUS_LABELS,
} from "../config/tasks";
import type { Person, StatusFilter } from "../config/tasks";
import { usePeople } from "../hooks/usePeople";
import { useToast } from "../hooks/useToast";
import { useAuth } from "../contexts/AuthContext";
import { isWaiting } from "../config/repeat";
import { fromDateString, today } from "../config/homeRecords";
import { getErrorMessage } from "../lib/errors";
import "../components/TaskList.css";
import "../views/FamilyCalendar.css";
import "../views/HomeRecords.css";
import "./Tasks.css";
import { LockBadge, LockButton } from "../components/Lock";
import PageGuide from "../components/PageGuide";

// "boxes" is the Eisenhower matrix and "board" the status board (Kanban); the ids stay
// as they were so saved defaults keep working.
const VIEWS = [
  { id: "list", label: "List" },
  { id: "board", label: "Kanban" },
  { id: "boxes", label: "Matrix" },
] as const;

type View = (typeof VIEWS)[number]["id"];

// Your default view: saved on your profile, so it follows you between phone and
// computer, and on this device too in case the profile can't save it.
const VIEW_KEY = "friday.tasks.view";
const isView = (value: unknown): value is View => VIEWS.some((v) => v.id === value);
const NO_FLAG = "none";

// Whose tasks you're looking at, remembered on this device. Saved as "me" or "partner", not
// a name, so it still means the right person if you both sign in on the same iPad.
const PERSON_KEY = "friday.tasks.person";
type PersonFilter = "all" | "me" | "partner";

// ─── Cards and the zones they're dropped on ────────────────────────────────

const TaskCard = ({
  item,
  children,
  onToggle,
  onOpen,
}: {
  item: Item;
  children: ReactNode; // the control for moving it without dragging
  onToggle: (item: Item) => void;
  onOpen: (item: Item) => void;
}) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: item.id });
  return (
    <div
      ref={setNodeRef}
      className={`task-card${isDragging ? " task-card--dragging" : ""}`}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      {...attributes}
      {...listeners}
      role="group"
      aria-label={item.title}
      tabIndex={undefined}
    >
      <div className="task-card-top">
        <input
          type="checkbox"
          checked={item.done}
          aria-label={`Mark ${item.title} as done`}
          onChange={() => onToggle(item)}
        />
        <button type="button" className="task-card-title" onClick={() => onOpen(item)}>
          {item.title}
          <LockBadge row={item} />
        </button>
      </div>
      {item.scheduled_on && (
        <div className="task-card-meta">
          <span className="task-when">{formatScheduled(item.scheduled_on, item.scheduled_time)}</span>
        </div>
      )}
      {children}
    </div>
  );
};

const DropZone = ({
  id,
  className,
  title,
  hint,
  count,
  empty,
  children,
}: {
  id: string;
  className?: string;
  title: string;
  hint: string;
  count: number;
  empty: string;
  children: ReactNode;
}) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section
      ref={setNodeRef}
      className={`task-zone${isOver ? " task-zone--over" : ""}${className ? ` ${className}` : ""}`}
      aria-label={title}
    >
      <div className="task-zone-head">
        <span className="task-zone-title">
          {title} <span className="task-count">{count}</span>
        </span>
        <span className="task-zone-hint">{hint}</span>
      </div>
      <div className="task-zone-cards">{count === 0 ? <div className="task-zone-empty">{empty}</div> : children}</div>
    </section>
  );
};

const FlagSelect = ({ item, onChange }: { item: Item; onChange: (flag: ItemFlag | null) => void }) => (
  <select
    className="task-card-select"
    aria-label={`Flag for ${item.title}`}
    value={item.flag ?? NO_FLAG}
    onChange={(e) => onChange(e.target.value === NO_FLAG ? null : (e.target.value as ItemFlag))}
  >
    <option value={NO_FLAG}>No flag</option>
    {FLAGS.map((f) => (
      <option key={f.id} value={f.id}>
        {f.label}
      </option>
    ))}
  </select>
);

const PersonSelect = ({ item, people, onChange }: { item: Item; people: Person[]; onChange: (id: string | null) => void }) =>
  people.length === 0 ? null : (
    <select
      className="task-card-select"
      aria-label={`Who does ${item.title}`}
      value={item.assigned_to ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <PersonOptions people={peopleFor(item, people)} />
    </select>
  );

const StatusSelect = ({ item, onChange }: { item: Item; onChange: (status: ItemStatus) => void }) => (
  <select
    className="task-card-select"
    aria-label={`Status of ${item.title}`}
    value={item.status}
    onChange={(e) => onChange(e.target.value as ItemStatus)}
  >
    {ITEM_STATUSES.map((s) => (
      <option key={s} value={s}>
        {STATUS_LABELS[s]}
      </option>
    ))}
  </select>
);

// The ⋯ menu in the toolbar. For now it holds the default-view setting.
const MoreMenu = ({ isDefault, viewLabel, onMakeDefault }: { isDefault: boolean; viewLabel: string; onMakeDefault: () => void }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="tasks-more" ref={ref}>
      <button
        type="button"
        className="tasks-tool tasks-more-btn"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open && (
        <div className="tasks-menu" role="menu">
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={isDefault}
            className="tasks-menu-item"
            onClick={() => {
              if (!isDefault) onMakeDefault();
              setOpen(false);
            }}
          >
            <span className="tasks-menu-check" aria-hidden="true">{isDefault ? "✓" : ""}</span>
            Open Tasks on {viewLabel}
          </button>
        </div>
      )}
    </div>
  );
};

// ─── The page ──────────────────────────────────────────────────────────────

// Every task as a list, the four boxes, or a status board. Only to-dos live here:
// entertainment has its own list, and a meal becomes a task only when you add it as one.
const Tasks = () => {
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const { userProfile, refreshProfile } = useAuth();
  const [view, setView] = useState<View>("list");
  const [defaultView, setDefaultView] = useState<View>("list");
  const [title, setTitle] = useState("");
  const [newFlag, setNewFlag] = useState<string>(NO_FLAG);
  const [newDue, setNewDue] = useState("");
  const [lockNew, setLockNew] = useState(false);
  const [adding, setAdding] = useState(false);
  const [showFinished, setShowFinished] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const people = usePeople();
  const [person, setPerson] = useState<PersonFilter>("all");
  const [withEither, setWithEither] = useState(false); // also show the ones for either of you
  const [newPerson, setNewPerson] = useState<string | null>(null); // null until one's picked
  // Due date, Flag, Person and Lock show beside the add box only while you're adding something.
  const [addActive, setAddActive] = useState(false);
  const [askDate, setAskDate] = useState<Item | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const { showToast, toastElement } = useToast();

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A press and hold on a phone, so swiping still scrolls the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );

  useEffect(() => {
    // Opens on your default view. A link to one task (#task-<id>) opens in the list,
    // where its details are.
    const fromProfile = userProfile?.task_view;
    const fromDevice = window.localStorage.getItem(VIEW_KEY);
    const saved = isView(fromProfile) ? fromProfile : isView(fromDevice) ? fromDevice : "list";
    setDefaultView(saved);
    if (!window.location.hash) setView(saved);
    const savedPerson = window.localStorage.getItem(PERSON_KEY);
    if (savedPerson === "me" || savedPerson === "partner") setPerson(savedPerson);

    // With repeat copies still waiting to show up: the list shows them under Coming up.
    api.items
      .getAll({ upcoming: true })
      .then((loaded) => {
        setItems(loaded);
        setStatus("ready");
      })
      .catch((err) => {
        setStatus("failed");
        showToast(getErrorMessage(err), "error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const toList = () => {
      if (window.location.hash.startsWith("#task-")) setView("list");
    };
    window.addEventListener("hashchange", toList);
    return () => window.removeEventListener("hashchange", toList);
  }, []);

  useEffect(() => {
    if (status === "ready") window.dispatchEvent(new CustomEvent(SORTING_EVENT, { detail: needsSorting(items) }));
  }, [items, status]);

  const chooseView = (next: View) => {
    setView(next);
    setAskDate(null);
  };

  const makeDefault = async () => {
    const chosen = view;
    setDefaultView(chosen);
    window.localStorage.setItem(VIEW_KEY, chosen);
    const label = VIEWS.find((v) => v.id === chosen)?.label;
    try {
      await api.profile.update({ task_view: chosen });
      await refreshProfile();
      showToast(`Tasks will open on ${label}.`);
    } catch {
      showToast(`Tasks will open on ${label} on this device.`, "info");
    }
  };

  const open = useMemo(
    () => items.filter((i) => !i.done && !isWaiting(i, today())).sort((a, b) => a.sort_order - b.sort_order),
    [items]
  );

  // Until the household has loaded, or if there's only one of you, everyone's tasks show.
  const personId = people.find((p) => (person === "me" ? p.isMe : person === "partner" && !p.isMe))?.id ?? null;
  const showsPerson = (item: Item) => isFor(item, personId, withEither);
  const shown = open.filter(showsPerson);
  const finished = items.filter((i) => i.done && showsPerson(i));

  const choosePerson = (next: PersonFilter) => {
    setPerson(next);
    setWithEither(false);
    setNewPerson(null);
    window.localStorage.setItem(PERSON_KEY, next);
  };

  // A new task is for whoever you're looking at, unless you say otherwise. A private one
  // can only be yours.
  const wantedPerson = newPerson ?? personId ?? "";
  const addFor = lockNew && !people.some((p) => p.isMe && p.id === wantedPerson) ? "" : wantedPerson;

  // Shows the change right away, and puts it back if it doesn't save.
  const patch = async (item: Item, changes: Partial<Item>, payload: Parameters<typeof api.items.update>[1]) => {
    const pick = (source: Item) =>
      Object.fromEntries(Object.keys(changes).map((key) => [key, source[key as keyof Item]])) as Partial<Item>;
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...changes } : i)));
    try {
      const updated = await api.items.update(item.id, payload);
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...pick(updated) } : i)));
      // A repeating task checked off brings its next copy; un-checked, takes it back.
      const { spawned, removed_id } = updated;
      if (spawned) {
        setItems((prev) => [...prev.filter((i) => i.id !== spawned.id), spawned]);
        const due = fromDateString(spawned.due_on!).toLocaleDateString(undefined, { month: "short", day: "numeric" });
        showToast(`Next one added, due ${due}`, "info");
      }
      if (removed_id) setItems((prev) => prev.filter((i) => i.id !== removed_id));
      if (updated.repeat_error) showToast(updated.repeat_error, "error");
    } catch (err) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...pick(item) } : i)));
      showToast(getErrorMessage(err), "error");
    }
  };

  const assign = (item: Item, assigned_to: string | null) => patch(item, { assigned_to }, { assigned_to });

  const setFlag = (item: Item, flag: ItemFlag | null) => {
    if ((item.flag ?? null) !== flag) patch(item, { flag }, { flag });
  };

  // Dropping into a box sets the flag that leads there. "Urgent, not important" also
  // needs a due date within a week, so say so if it won't land there yet.
  const moveToBox = (item: Item, box: ItemBox | null) => {
    const flag = flagForBox(box);
    setFlag(item, flag);
    const lands = boxFor({ ...item, flag });
    if (box && lands !== box) {
      showToast(`Flagged ${flagLabel(flag)}. A due date in the next week makes it urgent.`, "info");
    }
  };

  // Scheduled needs a date to reach the calendar, so ask for one first.
  const moveToStatus = (item: Item, next: ItemStatus) => {
    if (next === item.status) return;
    if (next === "scheduled" && !item.scheduled_on) {
      setAskDate(item);
      setDate("");
      setTime("");
      return;
    }
    patch(item, { status: next }, { status: next });
  };

  const saveDate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!askDate || !date) return;
    const changes = { status: "scheduled" as const, scheduled_on: date, scheduled_time: time || null };
    patch(askDate, changes, changes);
    setAskDate(null);
  };

  const toggleDone = (item: Item) => {
    const done = !item.done;
    patch(item, { done, completed_at: done ? new Date().toISOString() : null }, { done });
  };

  const openInList = (item: Item) => {
    window.history.replaceState(null, "", `#task-${item.id}`);
    chooseView("list");
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const item = items.find((i) => i.id === active.id);
    const target = over ? String(over.id) : "";
    if (!item || !target) return;
    if (target.startsWith("box:")) {
      const box = target.slice(4);
      moveToBox(item, box === NO_FLAG ? null : (box as ItemBox));
    } else if (target.startsWith("status:")) {
      moveToStatus(item, target.slice(7) as ItemStatus);
    }
  };

  const handleAdd = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim()) return;
    setAdding(true);
    try {
      const created = await api.items.create(title, {
        flag: newFlag === NO_FLAG ? null : (newFlag as ItemFlag),
        is_private: lockNew,
        due_on: newDue || null,
        assigned_to: addFor || null,
      });
      setItems((prev) => [...prev, created]);
      // Added for someone you're not looking at: bring it into view, so it doesn't seem lost.
      if (!showsPerson(created)) {
        if (created.assigned_to) setPerson("all");
        else setWithEither(true);
      }
      setNewPerson(null);
      setTitle("");
      setLockNew(false);
      setNewFlag(NO_FLAG);
      setNewDue("");
      showToast(created.flag ? `Added as ${flagLabel(created.flag)}` : "Added. Flag it when you know how much it matters.");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setAdding(false);
    }
  };

  const boxCard = (item: Item) => (
    <TaskCard key={item.id} item={item} onToggle={toggleDone} onOpen={openInList}>
      <FlagSelect item={item} onChange={(flag) => setFlag(item, flag)} />
      <PersonSelect item={item} people={people} onChange={(id) => assign(item, id)} />
      <div className="task-card-status">{STATUS_LABELS[item.status]}</div>
    </TaskCard>
  );

  // Looking at one person's tasks leaves out the ones for either of you, so say how many.
  const either = open.filter((i) => !i.assigned_to && (view !== "list" || matchesStatus(i, filter))).length;
  const eitherLine = personId && either > 0 && (
    <button type="button" className="tasks-either" aria-expanded={withEither} onClick={() => setWithEither((w) => !w)}>
      {withEither
        ? `Hide the ${either} for either of you`
        : `${either} more ${either === 1 ? "is" : "are"} for either of you`}
      <span className={`task-chevron${withEither ? " task-chevron--open" : ""}`} aria-hidden="true">
        ›
      </span>
    </button>
  );

  const finishedList = (
    <>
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
          finished.map((item) => (
            <div key={item.id} className="list-item">
              <input
                type="checkbox"
                checked
                aria-label={`Reopen ${item.title}`}
                onChange={() => toggleDone(item)}
              />
              <div className="item-content">
                <div className="item-title item-title--done">{item.title}</div>
              </div>
            </div>
          ))
        ))}
    </>
  );

  return (
    <div className="container">
      <div className="main">
        <div className="section">
          <div className="section-header tasks-header">
            <span>Tasks</span>
            <div className="tasks-toolbar">
              {people.length > 0 && (
                <div className="view-toggle tasks-people" role="group" aria-label="Whose tasks">
                  {[
                    { id: "all" as const, label: "Everyone" },
                    ...people.map((p) => ({ id: p.isMe ? ("me" as const) : ("partner" as const), label: p.isMe ? "Mine" : p.name })),
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={person === p.id ? "view-toggle--active" : undefined}
                      aria-pressed={person === p.id}
                      onClick={() => choosePerson(p.id)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="view-toggle" role="group" aria-label="Task view">
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={view === v.id ? "view-toggle--active" : undefined}
                    aria-pressed={view === v.id}
                    onClick={() => chooseView(v.id)}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              {view === "list" && status === "ready" && (
                <select
                  className="tasks-tool tasks-filter"
                  aria-label="Show"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as StatusFilter)}
                >
                  <option value="all">All {shown.length}</option>
                  <option value="overdue">Overdue {shown.filter(isOverdue).length}</option>
                  {ITEM_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]} {shown.filter((i) => i.status === s).length}
                    </option>
                  ))}
                </select>
              )}
              <MoreMenu
                isDefault={view === defaultView}
                viewLabel={VIEWS.find((v) => v.id === view)?.label ?? "List"}
                onMakeDefault={makeDefault}
              />
            </div>
          </div>
          <PageGuide id="tasks" />

          <form
            className={`inline-form tasks-add${addActive || title.trim() ? " tasks-add--active" : ""}`}
            onSubmit={handleAdd}
            onFocus={() => setAddActive(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAddActive(false);
            }}
          >
            <input
              className="input"
              type="text"
              value={title}
              maxLength={500}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a task..."
              aria-label="New task"
            />
            <button className="btn" type="submit" disabled={adding || !title.trim()}>
              {adding ? "Adding..." : "Add"}
            </button>
            <div className="tasks-add-extras">
              <label className="tasks-add-due">
                <span>Due</span>
                <input className="input" type="date" value={newDue} onChange={(e) => setNewDue(e.target.value)} />
              </label>
              <select className="input tasks-add-select" aria-label="Flag" value={newFlag} onChange={(e) => setNewFlag(e.target.value)}>
                <option value={NO_FLAG}>Flag...</option>
                {FLAGS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              {people.length > 0 && (
                <select
                  className="input tasks-add-select"
                  aria-label="Who's doing it"
                  value={addFor}
                  onChange={(e) => setNewPerson(e.target.value)}
                >
                  <PersonOptions people={peopleFor({ is_private: lockNew }, people)} />
                </select>
              )}
              <LockButton locked={lockNew} onToggle={() => setLockNew((l) => !l)} />
            </div>
          </form>

          {status === "loading" && (
            <div className="list-item">
              <div className="item-meta">Loading...</div>
            </div>
          )}

          {status === "failed" && (
            <div className="list-item">
              <div className="item-content">
                <div className="item-title muted">Couldn&apos;t load your tasks</div>
                <div className="item-meta">Refresh the page to try again.</div>
              </div>
            </div>
          )}

          {status === "ready" && askDate && (
            <form className="fc-editor tasks-ask-date" onSubmit={saveDate}>
              <div className="fc-subhead">When is {askDate.title} scheduled?</div>
              <div className="wp-times">
                <label className="record-field">
                  <span className="record-label">Date</span>
                  <input className="input" type="date" required autoFocus value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
                <label className="record-field">
                  <span className="record-label">Time (optional)</span>
                  <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                </label>
              </div>
              <div className="record-actions">
                <button className="btn" type="submit" disabled={!date}>
                  Put it on the calendar
                </button>
                <button type="button" className="btn-link" onClick={() => setAskDate(null)}>
                  cancel
                </button>
              </div>
            </form>
          )}

          {status === "ready" && view === "list" && (
            <TaskList
              items={items}
              setItems={setItems}
              showToast={showToast}
              emptyHint="Add one above to get started."
              filter={filter}
              onFilter={setFilter}
              people={people}
              personId={personId}
              showsPerson={showsPerson}
              onReveal={(item) => {
                // The names may not have loaded yet, so go by what's saved.
                if (person !== "all" && !(personId && showsPerson(item))) setPerson("all");
              }}
              afterOpen={eitherLine}
            />
          )}

          {status === "ready" && view === "boxes" && (
            <>
              <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
                <div className="task-boxes">
                  {BOXES.map((b) => {
                    const cards = shown.filter((i) => boxFor(i) === b.id);
                    return (
                      <DropZone key={b.id} id={`box:${b.id}`} className={`task-zone--toned task-tone--${b.id}`} title={b.label} hint={b.hint} count={cards.length} empty="Nothing here">
                        {cards.map(boxCard)}
                      </DropZone>
                    );
                  })}
                  <DropZone
                    id={`box:${NO_FLAG}`}
                    className="task-zone--unsorted"
                    title={NOT_CATEGORIZED}
                    hint="Flag each one, or drag it into a box"
                    count={shown.filter((i) => !boxFor(i)).length}
                    empty="All flagged"
                  >
                    {shown.filter((i) => !boxFor(i)).map(boxCard)}
                  </DropZone>
                </div>
              </DndContext>
              {eitherLine}
              {finishedList}
            </>
          )}

          {status === "ready" && view === "board" && (
            <>
              <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
                <div className="task-board">
                  {STATUS_COLUMNS.map((c) => {
                    const cards = shown.filter((i) => i.status === c.id);
                    return (
                      <DropZone key={c.id} id={`status:${c.id}`} className={`task-zone--toned task-tone--${c.id}`} title={c.label} hint={c.hint} count={cards.length} empty="Nothing here">
                        {cards.map((item) => (
                          <TaskCard key={item.id} item={item} onToggle={toggleDone} onOpen={openInList}>
                            <StatusSelect item={item} onChange={(next) => moveToStatus(item, next)} />
                            <PersonSelect item={item} people={people} onChange={(id) => assign(item, id)} />
                            <div className={`task-card-status${item.flag ? "" : " task-card-status--unsorted"}`}>
                              {item.flag ? `${flagLabel(item.flag)} · ${boxLabel(boxFor(item))}` : "No flag yet"}
                            </div>
                          </TaskCard>
                        ))}
                      </DropZone>
                    );
                  })}
                </div>
              </DndContext>
              {eitherLine}
              {finishedList}
            </>
          )}
        </div>
      </div>
      {toastElement}
    </div>
  );
};

export default Tasks;
