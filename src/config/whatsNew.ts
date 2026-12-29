// The "What's new" page (Help & support → What's new). Newest first. Add an entry
// when something people will notice ships; keep each line short and in plain words.

export type Release = { date: string; items: { title: string; body: string }[] };

export const WHATS_NEW: Release[] = [
  {
    date: "2026-12-29",
    items: [
      { title: "Every page explains itself", body: "A short note at the top of each page says what it's for and how to use it. Close it with ✕, and bring it back with \"What's this page for?\"" },
      { title: "Food has its own section", body: "Restaurants and Meals now live under Food in the sidebar." },
      { title: "See what's coming", body: "Help & support → Roadmap lists what we're building next. Tell us what you'd move up." },
      { title: "A calmer Tasks page", body: "Each task is two lines now: tap the colored status pill to change it, or tap the name for details, status buttons and Delete (with Undo). The filter and \"Open Tasks on this view\" moved into one toolbar row." },
      { title: "Dark mode stays put", body: "It no longer flips to light between pages, and your dark mode and accent color are saved to your account, so every device matches." },
      { title: "Your names in the weekly plan", body: "Setting up the Weekly plan starts with your first names from Profile, and Childcare suggests them too." },
    ],
  },
  {
    date: "2026-12-24",
    items: [
      { title: "Invite your partner", body: "Profile → Your partner. They join your household with the full app, and anything either of you locks stays private." },
      { title: "The week ahead", body: "The Dashboard now shows the next seven days three ways: what's coming up, who has the kids, and what's for dinner." },
      { title: "Jot it down faster", body: "Type into the box on the Dashboard, or tap + at the top of any page, and it lands in your Brain Dump." },
      { title: "Friday on your home screen", body: "On iPhone, tap Share → Add to Home Screen. Friday opens full screen, like an app." },
      { title: "Tasks your way", body: "Pick List, Kanban or Matrix and tap Make default. Each of you can choose your own." },
      { title: "Weather for anywhere", body: "Tap change under the temperature and type a town, ZIP or address. The town now shows on the card." },
      { title: "A tidier sidebar", body: "Sections open and close, the whole sidebar folds down to icons, and Help & support lives at the bottom." },
    ],
  },
  {
    date: "2026-12-21",
    items: [
      { title: "Repeating tasks", body: "Make any task repeat daily, weekly, monthly or yearly, counting from the due date or from when you finish it." },
      { title: "Send feedback", body: "Tell us what's broken, confusing or missing, right from the app." },
    ],
  },
  {
    date: "2026-12-20",
    items: [
      { title: "Lock what's yours", body: "Lock a task, note or event and only you can see it." },
      { title: "Weather and Google Calendar", body: "The forecast on your Dashboard, and your Google Calendar events on Friday's calendar." },
    ],
  },
];
