// The Roadmap page (Help & support → Roadmap): what's coming to Friday, in plain words.
// Shown to every household, so keep it general: no names, no promised dates. Move an
// item to src/config/whatsNew.ts when it ships.

export type RoadmapGroup = { label: string; blurb: string; items: { title: string; body: string }[] };

export const ROADMAP: RoadmapGroup[] = [
  {
    label: "Next up",
    blurb: "What we're building now.",
    items: [
      { title: "Today at a glance", body: "The top of the Dashboard answers the day's questions: when each of you is home, what's for dinner and who's making it, who has the kids, and what's on the calendar." },
      { title: "The week fills itself in", body: "Your usual week repeats on its own, weekends and holidays count as days off, and your Google Calendar events show up in the plan." },
      { title: "Guided setup", body: "A few questions about your household, your work weeks and your kids, and every answer fills in something real. Change any of it later from Profile." },
      { title: "Weekly email brief", body: "One email to start the week: meals, the calendar, who's working where, and the one-off things like appointments and birthdays." },
      { title: "House reminders", body: "Maintenance that's coming due shows up on your Dashboard and in the weekly brief, so the furnace filter doesn't get forgotten." },
    ],
  },
  {
    label: "Planned",
    blurb: "On the list, in roughly this order.",
    items: [
      { title: "Entertainment", body: "Movies, TV, books and podcasts you want to get to, sorted in from your Brain Dump like everything else." },
      { title: "Printable pages", body: "Save the week's plan, the grocery list or your home's history as a PDF to print or share." },
      { title: "Reminders on anything", body: "Set a reminder on a task or event and get a nudge by email or on your phone." },
      { title: "Kids Corner", body: "Kids' breakfasts, lunches and dinners, their activities, and childcare, in one place for households with kids." },
      { title: "A smarter Brain Dump", body: "Friday suggests where each thought belongs and understands plain sentences like \"dinner Thursday, I'm cooking\"." },
      { title: "Talk to Friday", body: "Tap the mic and say it instead of typing it." },
    ],
  },
  {
    label: "Later",
    blurb: "Ideas we're excited about, once the basics are rock solid.",
    items: [
      { title: "People", body: "Coordinate with family and friends. Note who you'd like to see and Friday reminds you when you're in their town." },
      { title: "Health", body: "Your doctors, workouts and health stats, kept with the rest of your life." },
      { title: "Finances", body: "Bills and household money, down the road." },
    ],
  },
];
