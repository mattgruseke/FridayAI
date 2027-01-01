// The "What's new" page (Help & support → What's new). Newest first. Add an entry
// when something people will notice ships; keep each line short and in plain words.

export type Release = { date: string; items: { title: string; body: string }[] };

export const WHATS_NEW: Release[] = [
  {
    date: "2027-01-01",
    items: [
      { title: "Watch, Read and Listen", body: "Entertainment is here: movies, shows and videos, books and articles, podcasts and episodes, shared with your partner. Look up a title or paste a link, and filter by mood. You can sort things in from your Brain Dump too." },
      { title: "A tidier sidebar", body: "Sections now run Home, Lists, House, Food, Entertainment." },
    ],
  },
  {
    date: "2026-12-31",
    items: [
      { title: "Who's doing it", body: "Give a task to you or your partner, or leave it for either of you. Switch Tasks between Everyone, Mine and theirs. Top tasks on your Dashboard now shows yours and the ones for either of you." },
      { title: "Drop in a recipe link", body: "Adding a meal? Paste a link from a cooking site, Instagram or TikTok and tap Get recipe. The ingredients and directions fill in for you to check. On Instagram and TikTok, the recipe has to be written in the description. Some sites don't allow it; paste the recipe's text instead and Friday sorts it." },
      { title: "A grocery list of its own", body: "Food → Grocery list. It fills in from the week's meals, takes household things like detergent, and offers to bring back what was left on an earlier list." },
      { title: "Quicker tasks", body: "Set a due date as you add a task, and filter the list to Overdue to see what's late." },
      { title: "See where it went", body: "Jot something down on the Dashboard and it shows right under the box, with Undo." },
      { title: "Tap what needs sorting", body: "Each line under Still to sort out in the Weekly plan opens the place to fix it." },
      { title: "Start times count", body: "Your usual week now asks when you start work. When you leave home is optional." },
      { title: "Today, answered", body: "The top of the Dashboard now says when each of you is home, what's for dinner and who's making it, where the kids are and what's on today. Move it or hide it with Customize." },
      { title: "A short setup", body: "A few questions about who's at home, where you work, the kids' normal day and the house. Your weeks and your home's upkeep fill in from the answers. Change them any time from Profile → Household setup." },
      { title: "Room for one parent", body: "The weekly plan no longer needs two. Say so in setup, and add a partner whenever you like." },
    ],
  },
  {
    date: "2026-12-30",
    items: [
      { title: "Your week fills itself in", body: "Calendar → Usual week: tap where each of you works on each day, once. Every week fills in from there, and you only change the days that are different." },
      { title: "More than one place to work", body: "Add an office, a coworking space or a relative's house, name each one, and give it its own leave and home times." },
      { title: "Each kid's day, trip by trip", body: "Childcare now tracks where each kid is and who takes them and brings them home. Pick someone different for some weekdays, or switch the name on the schedule for one day." },
      { title: "Where are the kids right now?", body: "The Dashboard says where each kid is, going by your plan, and who's getting them next." },
      { title: "Better warnings", body: "Friday points out a trip nobody's down for, a drop-off that clashes with work, and time when nobody has the kids." },
    ],
  },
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
