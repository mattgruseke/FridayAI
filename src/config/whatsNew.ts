// The "What's new" page (Help & support → What's new). Newest first. Add an entry
// when something people will notice ships; keep each line short and in plain words.

export type Release = { date: string; items: { title: string; body: string }[] };

export const WHATS_NEW: Release[] = [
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
