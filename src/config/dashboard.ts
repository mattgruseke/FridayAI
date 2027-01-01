// The Dashboard's widgets, and each person's choice of which to show and in what order
// (Customize on the Dashboard). The order here is the default; a widget added later
// shows up at the end of everyone's list with its default on/off (Today goes to the top).

export const DASHBOARD_WIDGETS = [
  { id: "today", label: "Today", blurb: "When you're each home, dinner, the kids and what's on", defaultOn: true },
  { id: "weather", label: "Weather", blurb: "Today and the next few days", defaultOn: true },
  { id: "coming_up", label: "This week's calendar", blurb: "Events, synced calendars and scheduled tasks", defaultOn: true },
  { id: "childcare", label: "Who has the kids", blurb: "Each day's coverage, and any gaps", defaultOn: true },
  { id: "dinners", label: "Dinners this week", blurb: "What's planned for each night", defaultOn: true },
  { id: "tasks", label: "Top tasks", blurb: "Your open tasks, highest priority first", defaultOn: true },
  { id: "upkeep", label: "Home upkeep", blurb: "Maintenance that's overdue or due in the next 30 days", defaultOn: true },
  { id: "goals", label: "Goals", blurb: "What you're working toward", defaultOn: false },
  { id: "brain_dump", label: "Brain Dump", blurb: "What's waiting to be sorted", defaultOn: false },
] as const;

export type WidgetId = (typeof DASHBOARD_WIDGETS)[number]["id"];

// What's saved: the order of every widget, and which are switched off.
export type DashboardLayout = { order: WidgetId[]; hidden: WidgetId[] };

const isWidgetId = (value: unknown): value is WidgetId => DASHBOARD_WIDGETS.some((w) => w.id === value);

export const DEFAULT_LAYOUT: DashboardLayout = {
  order: DASHBOARD_WIDGETS.map((w) => w.id),
  hidden: DASHBOARD_WIDGETS.filter((w) => !w.defaultOn).map((w) => w.id),
};

// Cleans up a saved layout: drops unknown widgets and adds new ones at the end.
export const normalizeLayout = (saved: unknown): DashboardLayout => {
  const value = saved as Partial<DashboardLayout> | null;
  if (!value || !Array.isArray(value.order)) return DEFAULT_LAYOUT;
  const order = value.order.filter(isWidgetId).filter((id, i, all) => all.indexOf(id) === i);
  const added = DASHBOARD_WIDGETS.filter((w) => !order.includes(w.id));
  const hidden = (Array.isArray(value.hidden) ? value.hidden : []).filter(isWidgetId);
  return {
    order: [
      ...added.filter((w) => w.id === "today").map((w) => w.id),
      ...order,
      ...added.filter((w) => w.id !== "today").map((w) => w.id),
    ],
    hidden: [...hidden, ...added.filter((w) => !w.defaultOn).map((w) => w.id)],
  };
};

export const widgetInfo = (id: WidgetId) => DASHBOARD_WIDGETS.find((w) => w.id === id)!;
