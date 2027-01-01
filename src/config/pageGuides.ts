// "What this page is for": the short note at the top of each page (src/components/PageGuide.tsx).
// Keep each one to a lead line and two or three plain sentences.

export type PageGuideId =
  | "dashboard"
  | "brain-dump"
  | "calendar"
  | "tasks"
  | "goals"
  | "ideas"
  | "notes"
  | "improvements"
  | "maintenance"
  | "providers"
  | "restaurants"
  | "meals"
  | "groceries"
  | "entertainment";

export const PAGE_GUIDES: Record<PageGuideId, { lead: string; body: string }> = {
  dashboard: {
    lead: "Your home base.",
    body: "Today's answers come first: when each of you is home, what's for dinner, who has the kids and what's on. The weather and the week ahead follow. Type into the box to drop a thought straight into your Brain Dump. Tap Customize to choose which cards show and in what order.",
  },
  "brain-dump": {
    lead: "Your catch-all.",
    body: "When something pops into your head, whether it's a chore, an idea or something to remember, type it here without deciding anything. Later, open each item and use Sort into to send it to Tasks, Goals, Ideas or Notes. The goal is an empty Brain Dump, not a tidy one.",
  },
  calendar: {
    lead: "Your household's week in one place.",
    body: "Set your usual week once and Weekly plan fills itself in: where you're each working, when you're home, and what's for dinner. Tap any day that's different. Childcare is where each kid goes, who takes them and who picks them up. Events holds appointments and plans, plus your Google Calendar if you link it.",
  },
  tasks: {
    lead: "Things to get done.",
    body: "Flag how much each task matters and give it a due date when it has one. Anything late shows under Overdue in the filter. Tap the colored pill under a task to change where it stands, or tap its name for everything else. With a partner, tap the name beside the pill to choose who does it, and use Everyone or Mine to narrow the list. List shows everything, Kanban sorts tasks by where they stand, and Matrix by urgent and important. To always open on a view, tap ⋯.",
  },
  goals: {
    lead: "Things you've committed to.",
    body: "A goal has a finish line and takes many steps, like getting the basement finished or running a half marathon. Link tasks to a goal so the steps stay connected to the reason.",
  },
  ideas: {
    lead: "Things that interest you but you haven't committed to.",
    body: "Park them here so they stop rattling around your head. When you decide to go for one, move it to Goals.",
  },
  notes: {
    lead: "Things to keep, with nothing to do.",
    body: "Gift ideas, the Wi-Fi password for the sitter, the principles you want to hold on to. If a note turns into something to do, make it a task.",
  },
  improvements: {
    lead: "Every upgrade you've made to the house.",
    body: "Log projects with what they cost, who did them and when, and attach the receipts. It adds up to your home's history, which is useful at tax time and when you sell.",
  },
  maintenance: {
    lead: "The upkeep your house needs, and when.",
    body: "Add recurring jobs like changing the furnace filter or cleaning the gutters, and how often they're due. Log each time it's done in Service history so you know when it was last handled and who did it.",
  },
  providers: {
    lead: "Your people for the house.",
    body: "The plumber, electrician, landscaper and everyone else you'd call again, with their numbers and notes on how the job went.",
  },
  restaurants: {
    lead: "Your go-to spots.",
    body: "Log each place with its cuisine, the occasions it suits and what you usually order, then filter by town, price or mood. The next time someone asks \"where should we go?\", the answer is already here.",
  },
  meals: {
    lead: "The meals you actually make.",
    body: "Save each meal with its ingredients, or paste a recipe link and tap Get recipe to fill them in. Then pick meals for the week in the Weekly plan. Their ingredients land on your Grocery list. Sides & desserts are the things you bring to someone else's house.",
  },
  groceries: {
    lead: "One shopping list for the house.",
    body: "Pick meals in the Weekly plan and their ingredients show up here. Add anything else you need, from milk to laundry detergent. Tick what you already have, then copy the list to order or take to the store.",
  },
  entertainment: {
    lead: "What to watch, read or listen to next.",
    body: "Start typing a title and pick the match, or paste a link to a video, article or episode and the title fills in. Tap something to say where to find it and what mood it suits, then filter by mood when you have a free hour. Tick it off when you finish.",
  },
};
