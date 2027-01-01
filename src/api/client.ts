import axios from "axios";
import type { Cuisine, Occasion, Service } from "@/config/restaurants";
import { toDateString, type ImprovementType } from "@/config/homeRecords";
import type { RepeatUnit } from "@/config/repeat";
import type { MediaKind, Vibe } from "@/config/entertainment";
import type { DashboardLayout } from "@/config/dashboard";
import type { Weather } from "@/config/weather";
import type { IngredientGroup, MealCuisine, MealKind, MealMethod } from "@/config/meals";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
  // Include credentials (cookies) with requests
  withCredentials: true,
});

type FetchOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  headers?: Record<string, string>;
  body?: string;
};

// Helper function for API calls with auth
const fetchAPI = async <T>(
  endpoint: string,
  options: FetchOptions = {}
): Promise<T> => {
  try {
    const response = await apiClient.request<T>({
      url: endpoint,
      method: options.method,
      headers: options.headers,
      data: options.body ? JSON.parse(options.body) : undefined,
      validateStatus: () => true,
    });

    if (response.status < 200 || response.status >= 300) {
      const message =
        (response.data as { message?: string } | undefined)?.message ||
        "API request failed";
      throw new Error(message);
    }

    if (response.status === 204) {
      return null as T;
    }

    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const message =
        (error.response.data as { message?: string } | undefined)?.message ||
        "API request failed";
      throw new Error(message);
    }
    throw error;
  }
};

// Uploads a file through one of the upload endpoints. With Supabase, the endpoint
// checks the file's details and returns a one-time pass, and the file goes straight
// to storage, so big files don't hit the server's size limit (lib/directUpload.ts).
// In local mode the file itself is posted.
const uploadFile = async (endpoint: string, file: File): Promise<{ name: string; path: string }> => {
  const direct = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const form = new FormData();
  if (!direct) form.append("file", file);
  const res = await fetch(`${API_URL}${endpoint}`, {
    method: "POST",
    credentials: "include",
    ...(direct
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: file.name, type: file.type, size: file.size }),
        }
      : { body: form }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Upload failed");
  if (!direct) return data;

  const { createClient } = await import("@/lib/supabase/client");
  const { error } = await createClient()
    .storage.from(data.bucket)
    .uploadToSignedUrl(data.path, data.token, file, { contentType: file.type });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return { name: data.name, path: data.path };
};

type QueryParams = Record<string, string | number | boolean>;

const toQueryString = (params: QueryParams) =>
  new URLSearchParams(
    Object.entries(params).map(([key, value]) => [key, String(value)])
  ).toString();

// Who added a row, and whether they locked it so only they can see it
// (supabase/private-items.sql). Rows from before the lock have no is_private.
export type Ownership = { user_id?: string; is_private?: boolean };

// Tasks. They used to have an area (category); that's gone from the app, and the column
// stays only because older rows have one. New tasks are saved as "none". Entertainment
// lives on its own list (WatchItem), and meals become tasks only when you ask.
export const ITEM_CATEGORIES = ["home", "entertainment", "food", "none"] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

// Where an open item stands. Finishing is tracked by `done`, so reopening an
// item returns it to the status it had.
export const ITEM_STATUSES = ["needs_research", "not_started", "in_progress", "scheduled"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

// How much a task matters: must do, nice to do, or one day. Null means not flagged yet.
// Together with the due date it decides the task's Eisenhower box (boxFor in
// src/config/tasks.ts), so the box is never set by hand.
export const ITEM_FLAGS = ["must", "nice", "someday"] as const;
export type ItemFlag = (typeof ITEM_FLAGS)[number];

// Which of the four Eisenhower boxes a task is in. Worked out from the flag and due
// date; the box column itself is only read for old tasks that predate flags.
export const ITEM_BOXES = ["urgent_important", "important", "urgent", "backlog"] as const;
export type ItemBox = (typeof ITEM_BOXES)[number];

export type Item = {
  id: string;
  title: string;
  category: ItemCategory; // no longer used; see above
  done: boolean;
  status: ItemStatus;
  box: ItemBox | null;
  notes: string | null;
  scheduled_on: string | null; // YYYY-MM-DD; a date puts the item on the calendar
  scheduled_time: string | null; // HH:MM, null means no set time
  due_on?: string | null; // YYYY-MM-DD deadline, separate from when it's scheduled; missing on older rows
  provider_id?: string | null; // the service provider it's assigned to; missing on older rows
  flag?: ItemFlag | null; // missing on older rows
  assigned_to?: string | null; // who it's for; null or missing means either of you (supabase/task-people.sql)
  created_at: string;
  completed_at: string | null;
  sort_order: number; // lower is higher priority
  // Repeating tasks (src/config/repeat.ts); all missing on older rows.
  repeat_unit?: RepeatUnit | null; // null: doesn't repeat
  repeat_every?: number;
  repeat_weekdays?: number[];
  repeat_from_done?: boolean;
  repeat_start?: string | null;
  show_from?: string | null; // a waiting copy shows up in lists from this date
  repeat_next_id?: string | null; // on a finished repeating task: the copy it made
} & Ownership;

// What a task's repeat is set to, as sent to the API. null stops it repeating.
export type RepeatInput = {
  unit: RepeatUnit;
  every: number;
  weekdays: number[];
  from_done: boolean;
} | null;

// PUT /api/items returns the task, plus the copy a repeating task made when checked
// off, or the id of the copy it took back when un-checked.
export type ItemUpdateResult = Item & { spawned?: Item | null; removed_id?: string | null; repeat_error?: string };

// Entertainment: things to watch, read or listen to. Its own list, never a task.
export type WatchItem = {
  id: string;
  title: string;
  media_kind: MediaKind | null; // null means not sorted yet
  platform: string | null; // null means unknown
  vibes: Vibe[];
  image_url: string | null; // poster or cover, from the title search
  url?: string | null; // where to open it (supabase/watch-read-listen.sql)
  notes: string | null;
  done: boolean;
  done_at: string | null;
  created_at: string;
} & Ownership;

export type WatchItemInput = Omit<WatchItem, "id" | "created_at">;

// A title search result for the Entertainment list (src/lib/mediaSearch.ts).
export type MediaMatch = {
  id: string;
  title: string;
  kind: MediaKind;
  year: number | null;
  byline: string | null;
  platform: string | null;
  image_url: string | null;
};

// What a pasted link says about itself (src/lib/mediaLink.ts).
export type MediaLink = {
  url: string;
  source: string; // "nytimes.com", for showing
  title: string | null; // null when the site won't say
  kind: MediaKind | "unsure" | null;
  platform: string;
  image_url: string | null;
};

export const mediaAPI = {
  readLink: (url: string) => fetchAPI<MediaLink>("/media/link", { method: "POST", body: JSON.stringify({ url }) }),
  search: (q: string, kind: MediaKind | null, signal?: AbortSignal) =>
    apiClient
      .get<MediaMatch[]>("/media/search", { params: kind ? { q, kind } : { q }, signal })
      .then((res) => res.data),
};

// Today on this device, so "waiting until" dates follow the person's own clock.
const localToday = () => toDateString(new Date());

export const itemsAPI = {
  // Repeat copies still waiting to show up are left out unless `upcoming` is set.
  getAll: ({ upcoming = false }: { upcoming?: boolean } = {}) =>
    fetchAPI<Item[]>(`/items?today=${localToday()}${upcoming ? "&upcoming=1" : ""}`),

  create: (
    title: string,
    {
      flag = null,
      notes = null,
      is_private = false,
      due_on = null,
      assigned_to = null,
    }: {
      flag?: ItemFlag | null;
      notes?: string | null;
      is_private?: boolean;
      due_on?: string | null;
      assigned_to?: string | null;
    } = {}
  ) =>
    fetchAPI<Item>("/items", {
      method: "POST",
      body: JSON.stringify({ title, flag, notes, is_private, due_on, assigned_to }),
    }),

  update: (
    id: string,
    data: Partial<Pick<Item, "title" | "done" | "status" | "box" | "notes" | "scheduled_on" | "scheduled_time" | "due_on" | "provider_id" | "flag" | "is_private" | "assigned_to">> & {
      repeat?: RepeatInput;
    }
  ) =>
    fetchAPI<ItemUpdateResult>(`/items?id=${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ ...data, today: localToday() }),
    }),

  // ids in their new order, highest priority first.
  reorder: (ids: string[]) =>
    fetchAPI("/items/reorder", {
      method: "PUT",
      body: JSON.stringify({ ids }),
    }),

  delete: (id: string) =>
    fetchAPI(`/items?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
};

// Intake API — answers to an agent's intake form
export type IntakeProvider = { name: string; category: string; contact: string };

export type Intake = {
  agent: string;
  answers: Record<string, string>;
  known_providers: IntakeProvider[];
  updated_at: string;
};

export const intakeAPI = {
  get: (agent: string) =>
    fetchAPI<Intake | null>(`/intake?${toQueryString({ agent })}`),

  uploadReport: (file: File) => uploadFile("/intake/report", file),

  deleteReport: (path: string) =>
    fetchAPI(`/intake/report?${toQueryString({ path })}`, { method: "DELETE" }),

  save: (agent: string, data: Pick<Intake, "answers" | "known_providers">) =>
    fetchAPI<{ ok: true; updated_at: string }>(`/intake?${toQueryString({ agent })}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
};

// Restaurants API — logged places plus their visits / ratings
export type Restaurant = {
  id: string;
  name: string;
  cuisine: Cuisine;
  style: string | null;
  location: string | null;
  distance: string | null;
  price: number | null;
  occasions: Occasion[];
  services: Service[];
  tags: string[];
  note: string | null;
  usual_order: string | null;
  booking_label: string | null;
  booking_url: string | null;
  created_at: string;
  // Computed from visits by the API
  avg_rating: number | null;
  visit_count: number;
} & Ownership;

export type RestaurantInput = Omit<Restaurant, "id" | "created_at" | "avg_rating" | "visit_count">;

export type RestaurantVisit = {
  id: string;
  restaurant_id: string;
  visited_on: string; // YYYY-MM-DD
  rating: number | null;
  rated_by: string | null;
  note: string | null;
  created_at: string;
};

export type RestaurantVisitInput = Pick<RestaurantVisit, "visited_on" | "rating" | "rated_by" | "note">;

export type RestaurantDetail = Restaurant & { visits: RestaurantVisit[] };

export const restaurantsAPI = {
  getAll: () => fetchAPI<Restaurant[]>("/restaurants"),

  get: (id: string) =>
    fetchAPI<RestaurantDetail>(`/restaurants?${toQueryString({ id })}`),

  create: (data: RestaurantInput) =>
    fetchAPI<Restaurant>("/restaurants", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id: string, data: Partial<RestaurantInput>) =>
    fetchAPI<Restaurant>(`/restaurants?${toQueryString({ id })}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  delete: (id: string) =>
    fetchAPI(`/restaurants?${toQueryString({ id })}`, {
      method: "DELETE",
    }),

  addVisit: (restaurantId: string, data: RestaurantVisitInput) =>
    fetchAPI<RestaurantVisit>(`/restaurants/visits?${toQueryString({ restaurant_id: restaurantId })}`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  deleteVisit: (id: string) =>
    fetchAPI(`/restaurants/visits?${toQueryString({ id })}`, {
      method: "DELETE",
    }),
};

// Home records API — capital improvements, the maintenance schedule, and service history
export type Receipt = { name: string; path: string };

export type HomeImprovement = {
  id: string;
  title: string;
  type: ImprovementType;
  completed_on: string | null; // YYYY-MM-DD
  cost: number | null;
  done_by: string | null;
  warranty_until: string | null; // YYYY-MM-DD
  notes: string | null;
  receipts: Receipt[];
  created_at: string;
} & Ownership;

export type HomeImprovementInput = Omit<HomeImprovement, "id" | "created_at">;

export type MaintenanceItem = {
  id: string;
  title: string;
  interval_months: number | null; // null means as needed
  notes: string | null;
  created_at: string;
} & Ownership;

export type MaintenanceItemInput = Omit<MaintenanceItem, "id" | "created_at">;

export type MaintenanceService = {
  id: string;
  item_id: string;
  service_on: string; // YYYY-MM-DD
  provider: string | null;
  cost: number | null;
  notes: string | null;
  receipts: Receipt[];
  created_at: string;
};

export type MaintenanceServiceInput = Omit<MaintenanceService, "id" | "created_at">;

// Someone you call for the house: a plumber, the oil company, the landscaper.
export type ServiceProvider = {
  id: string;
  name: string; // the person, or the company when there's no one person
  category: string; // one of PROVIDER_CATEGORIES (src/config/homeManagerIntake.ts)
  company: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  notes: string | null;
  created_at: string;
} & Ownership;

export type ServiceProviderInput = Omit<ServiceProvider, "id" | "created_at">;

const recordsAPI = <Row, Input>(endpoint: string) => ({
  getAll: () => fetchAPI<Row[]>(endpoint),

  create: (data: Input) =>
    fetchAPI<Row>(endpoint, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id: string, data: Input) =>
    fetchAPI<Row>(`${endpoint}?${toQueryString({ id })}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  delete: (id: string) =>
    fetchAPI(`${endpoint}?${toQueryString({ id })}`, {
      method: "DELETE",
    }),
});

export const homeAPI = {
  improvements: recordsAPI<HomeImprovement, HomeImprovementInput>("/home/improvements"),
  maintenance: recordsAPI<MaintenanceItem, MaintenanceItemInput>("/home/maintenance"),
  services: recordsAPI<MaintenanceService, MaintenanceServiceInput>("/home/maintenance/services"),
  providers: recordsAPI<ServiceProvider, ServiceProviderInput>("/home/providers"),

  uploadReceipt: (file: File): Promise<Receipt> => uploadFile("/home/receipts", file),

  deleteReceipt: (path: string) =>
    fetchAPI(`/home/receipts?${toQueryString({ path })}`, { method: "DELETE" }),

  receiptUrl: (path: string) => `${API_URL}/home/receipts?${toQueryString({ path })}`,
};

// Family calendar API — events, plus who's looking after the kid and when
export type CalendarEvent = {
  id: string;
  title: string;
  event_on: string; // YYYY-MM-DD
  start_time: string | null; // HH:MM, null means all day
  location: string | null;
  notes: string | null;
  created_at: string;
} & Ownership;

export type CalendarEventInput = Omit<CalendarEvent, "id" | "created_at">;

export type ChildcarePerson = {
  id: string;
  name: string;
  color: string;
  archived: boolean; // hidden from pickers, but kept for past schedules
  kind?: "person" | "place" | null; // a grandparent or nanny, or a school or daycare
  created_at: string;
};

export type ChildcarePersonInput = Omit<ChildcarePerson, "id" | "created_at">;

// A stretch of a kid's day: who has them, or where they are. It starts when they head
// out the door, so the trip there counts as part of it.
export type ChildcareBlock = {
  person_id: string;
  start: string; // HH:MM
  end: string; // HH:MM
  kid_id?: string; // unset means all the kids
  at?: "home" | "away"; // at your house, or theirs. Unset on older blocks: see isAtHome.
  takes?: string | null; // who gets them there: a childcare person's id, or BUS
  brings?: string | null; // who picks them up after, the same way
};

export const BUS = "bus";

export type Kid = { id: string; name: string; archived?: boolean };

// A normal week, in effect from effective_from until a later one takes over, so
// changing it never rewrites past weeks. weekday is 0 (Sunday) to 6.
export type ChildcareSchedule = {
  id: string;
  effective_from: string; // YYYY-MM-DD
  coverage_start: string; // HH:MM
  coverage_end: string; // HH:MM
  coverage_days: number[];
  blocks: (ChildcareBlock & { weekday: number })[];
  created_at: string;
};

export type ChildcareScheduleInput = Omit<ChildcareSchedule, "id" | "created_at">;

// One day that differs from the normal week.
export type ChildcareOverride = {
  id: string;
  on_date: string; // YYYY-MM-DD
  blocks: ChildcareBlock[];
  note: string | null;
  created_at: string;
};

export type ChildcareOverrideInput = Omit<ChildcareOverride, "id" | "created_at">;

// An outside calendar (Google, Apple, Outlook) subscribed to by its private .ics link.
// The server only ever sends back the link's host, never the link itself.
export type CalendarFeed = {
  id: string;
  name: string;
  url: string;
  color: string;
  created_at: string;
} & Ownership;

export type CalendarFeedInput = Omit<CalendarFeed, "id" | "created_at">;

// One occurrence of an event from an outside calendar. Read-only.
export type FeedEvent = {
  id: string;
  feed_id: string;
  title: string;
  date: string; // YYYY-MM-DD on your clock
  start_time: string | null; // HH:MM; null means all day
  end_time: string | null; // HH:MM, only when it ends the same day
  location: string | null;
};

export const calendarAPI = {
  events: recordsAPI<CalendarEvent, CalendarEventInput>("/calendar/events"),
  feeds: recordsAPI<CalendarFeed, CalendarFeedInput>("/calendar/feeds"),
  // Events from every subscribed calendar between from and to (YYYY-MM-DD). A feed that
  // couldn't be read is listed in failed, so the page can say so.
  feedEvents: (from: string, to: string) =>
    fetchAPI<{ events: FeedEvent[]; failed: { feed_id: string; message: string }[] }>(
      `/calendar/feeds/events?${toQueryString({
        from,
        to,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })}`
    ),
  people: recordsAPI<ChildcarePerson, ChildcarePersonInput>("/childcare/people"),
  schedules: recordsAPI<ChildcareSchedule, ChildcareScheduleInput>("/childcare/schedules"),
  overrides: recordsAPI<ChildcareOverride, ChildcareOverrideInput>("/childcare/overrides"),
};

// Weekly plan API — one row per planned day, plus the household's parents and work
// locations. Work comes from the usual week unless that day was changed.
export const PARENT_IDS = ["parent_1", "parent_2"] as const;
export type ParentId = (typeof PARENT_IDS)[number];

// person_id is the parent's own entry in the childcare people.
export type PlannerParent = { id: ParentId; name: string; person_id?: string };

// commute: leave home, work, come back. home: working hours only. off: no hours.
export const LOCATION_KINDS = ["commute", "home", "off"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

export type PlannerLocation = {
  id: string;
  name: string;
  kind: LocationKind;
  address?: string | null;
  color: string;
  archived: boolean; // hidden from pickers, but kept for past days
};

export type PlannerSettings = {
  id: string;
  parents: PlannerParent[];
  locations: PlannerLocation[];
  standard_days: PlannerStandardDay[];
  kids?: Kid[] | null; // null: not asked yet. []: no kids at home.
  created_at: string;
};

export type PlannerSettingsInput = Omit<PlannerSettings, "id" | "created_at">;

export type PlannerWork = {
  location_id: string | null;
  commute: string | null; // how they get there: "7:22 train", "Drive"
  leave_at: string | null; // HH:MM, starts the commute in
  start: string | null; // HH:MM, starts work
  end: string | null; // HH:MM, finishes work
  home_at: string | null; // HH:MM, ends the commute home
};

// One place in a parent's usual week: which weekdays they're there (0 = Sunday), and
// the times that go with it. No weekdays means somewhere they only go sometimes, kept
// for its times. All of a parent's entries sharing a `from` date make up one version of
// their usual week, in effect until a later one starts, so a change never rewrites past
// weeks. Entries saved before usual weeks existed have neither weekdays nor from.
export type PlannerStandardDay = {
  id: string;
  parent_id: ParentId;
  is_default: boolean; // only used by those older entries
  weekdays?: number[];
  from?: string; // YYYY-MM-DD
  work: PlannerWork;
};

export const DINNER_PLANS = ["cook", "leftovers", "pickup", "delivery", "eat_out", "undecided"] as const;
export type DinnerPlan = (typeof DINNER_PLANS)[number];

export type PlannerDinner = {
  plan: DinnerPlan | null;
  meal: string | null; // the meal's name, or free text like "Thai from Rye Ridge"
  meal_id: string | null; // set when picked from Food, which is what brings in its groceries
  owner: ParentId | null; // who's handling it
  home: Partial<Record<ParentId, boolean>>; // unset means nobody's answered yet
};

// A side or dessert being made that day, like a corn salad for a friend's barbecue.
// It adds to the grocery list without being that night's dinner.
export type PlannerDish = {
  id: string;
  meal_id: string;
  name: string; // kept so the day still reads right if the recipe is deleted
  occasion: string | null;
};

export type PlanDay = {
  id: string;
  plan_on: string; // YYYY-MM-DD
  work: Partial<Record<ParentId, PlannerWork>>;
  dinner: PlannerDinner;
  dishes: PlannerDish[];
  note: string | null;
  created_at: string;
};

export type PlanDayInput = Omit<PlanDay, "id" | "created_at">;

export const plannerAPI = {
  days: recordsAPI<PlanDay, PlanDayInput>("/planner/days"),
  // At most one row per household.
  settings: recordsAPI<PlannerSettings, PlannerSettingsInput>("/planner/settings"),
};

// Meals API — the list of meals to make, and each week's grocery list. The list itself
// is worked out from the week's planned dinners; only what you've changed gets saved.
export type MealIngredient = { name: string; quantity: string | null; group: IngredientGroup };

export type Meal = {
  id: string;
  name: string;
  kind: MealKind;
  cuisine: MealCuisine;
  methods: MealMethod[];
  prep_minutes: number | null;
  cook_minutes: number | null;
  servings: number | null;
  ingredients: MealIngredient[];
  tags: string[];
  notes: string | null;
  recipe_url: string | null;
  created_at: string;
} & Ownership;

export type MealInput = Omit<Meal, "id" | "created_at">;

export type GroceryExtra = { id: string; name: string; quantity: string | null; group: IngredientGroup };

export type GroceryWeek = {
  id: string;
  week_of: string; // YYYY-MM-DD, the Monday
  have: string[]; // items to buy that you already have
  need: string[]; // pantry items and spices you're out of
  extras: GroceryExtra[]; // added by hand
  ordered_at: string | null;
  ordered_keys: string[]; // what was on the list when it was ordered
  created_at: string;
};

export type GroceryWeekInput = Omit<GroceryWeek, "id" | "created_at">;
export type GroceryWeekDraft = GroceryWeekInput & { id?: string };

// What could be read from a recipe link. Anything the page didn't say is null.
export type RecipeDraft = Pick<MealInput, "prep_minutes" | "cook_minutes" | "servings" | "ingredients" | "notes"> & {
  name: string | null;
  cuisine: MealCuisine | null;
};

export type RecipeImport = { ok: true; recipe: RecipeDraft } | { ok: false; message: string };

export const mealsAPI = {
  ...recordsAPI<Meal, MealInput>("/meals"),
  // Reads a recipe link for the form; saves nothing.
  importLink: (url: string) =>
    fetchAPI<RecipeImport>("/meals/import", { method: "POST", body: JSON.stringify({ url }) }),
};
export const groceriesAPI = recordsAPI<GroceryWeek, GroceryWeekInput>("/groceries");

// Brain Dump, Goals, Ideas and Notes, and links between things. Goals, ideas and notes
// share one table, so moving one between lists only changes its kind.
export const ENTRY_KINDS = ["goal", "idea", "note"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

// "watch" puts it on the Entertainment list.
export const SORT_TARGETS = ["task", "goal", "idea", "note", "watch"] as const;
export type SortTarget = (typeof SORT_TARGETS)[number];

export const DUMP_STATES = ["open", "sorted", "archived"] as const;
export type DumpState = (typeof DUMP_STATES)[number];

export type DumpItem = {
  id: string;
  text: string;
  state: DumpState;
  sorted_as: SortTarget | null; // what it became
  sorted_id: string | null; // the task or entry it became
  sorted_at: string | null;
  created_at: string;
} & Ownership;

export type DumpItemInput = Omit<DumpItem, "id" | "created_at">;

export type Entry = {
  id: string;
  kind: EntryKind;
  title: string;
  details: string | null;
  archived: boolean;
  created_at: string;
} & Ownership;

export type EntryInput = Omit<Entry, "id" | "created_at">;

// Entries link as "entry" rather than by kind, so moving one between lists keeps its links.
export const LINK_TYPES = ["task", "entry", "dump"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export type Link = {
  id: string;
  a_type: LinkType;
  a_id: string;
  b_type: LinkType;
  b_id: string;
  created_at: string;
};

export type LinkInput = Omit<Link, "id" | "created_at">;

export const listsAPI = {
  dump: {
    ...recordsAPI<DumpItem, DumpItemInput>("/brain-dump"),
    sort: (id: string, as: SortTarget) =>
      fetchAPI<{ item: DumpItem; target: Item | Entry | WatchItem }>("/brain-dump/sort", {
        method: "POST",
        body: JSON.stringify({ id, as }),
      }),
  },
  entries: recordsAPI<Entry, EntryInput>("/entries"),
  links: recordsAPI<Link, LinkInput>("/links"),
};

// Profile API
export const profileAPI = {
  update: (data: {
    full_name?: string;
    task_view?: string;
    dashboard?: DashboardLayout;
    appearance?: { dark: boolean; accent: string };
  }) =>
    fetchAPI("/profile", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
};

// Household API — the membership card on Profile (supabase/membership.sql)
export type HouseholdMember = {
  user_id: string;
  full_name: string | null;
  role: "owner" | "partner";
  member_since: string;
};

export type Household = {
  id: string;
  number: number; // permanent, in sign-up order
  name: string | null; // null shows the default ("The Smith Household")
  created_at: string;
  members: HouseholdMember[];
};

// An open invite for someone's partner to join their household (supabase/partner-invites.sql).
export type PartnerInvite = {
  code: string;
  email: string | null;
  name: string | null;
  created_at: string;
  expires_at: string;
  signup_url: string;
};

export const householdAPI = {
  get: () => fetchAPI<Household>("/household"),
  rename: (name: string) =>
    fetchAPI<{ name: string | null }>("/household", { method: "PUT", body: JSON.stringify({ name }) }),
  invite: {
    get: () => fetchAPI<PartnerInvite | null>("/household/invite"),
    create: (email: string, name: string) =>
      fetchAPI<{ invite: PartnerInvite; emailed: boolean; emailError: string | null }>("/household/invite", {
        method: "POST",
        body: JSON.stringify({ email, name }),
      }),
    cancel: () => fetchAPI("/household/invite", { method: "DELETE" }),
  },
};

// Notifications API
export const notificationsAPI = {
  getAll: () => fetchAPI("/notifications"),

  dismiss: (id: string) =>
    fetchAPI(`/notifications?id=${id}`, {
      method: "PUT",
      body: JSON.stringify({ action: "dismiss" }),
    }),

  completeByType: (type: string) =>
    fetchAPI("/notifications", {
      method: "PATCH",
      body: JSON.stringify({ type }),
    }),
};

// Weather API — Open-Meteo forecast at the home address, at lat/lon, or at a place
// someone typed (town, ZIP or street address)
export type WeatherResult = Weather | { needs_location: true } | { not_found: true };

export const weatherAPI = {
  get: (where?: { lat: number; lon: number } | { q: string }) =>
    fetchAPI<WeatherResult>(where ? `/weather?${toQueryString(where)}` : "/weather"),
};

// Export combined API object
export const api = {
  items: itemsAPI,
  media: mediaAPI,
  intake: intakeAPI,
  restaurants: restaurantsAPI,
  home: homeAPI,
  calendar: calendarAPI,
  planner: plannerAPI,
  meals: mealsAPI,
  groceries: groceriesAPI,
  lists: listsAPI,
  watchlist: recordsAPI<WatchItem, WatchItemInput>("/watchlist"),
  profile: profileAPI,
  notifications: notificationsAPI,
  weather: weatherAPI,
  household: householdAPI,
};

export default api;
