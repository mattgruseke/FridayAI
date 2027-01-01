import type { IconName } from "@/components/Icon";

// Edit this file to rebrand the app. Everything user-facing that names the
// product, links in the nav, or picks the default theme reads from here.

export type AccentTheme = {
  id: string;
  label: string;
  hex: string;
};

// Icon names come from src/components/Icon.tsx.
export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
};

export type NavGroup = {
  label?: string;
  icon?: IconName;
  tone?: string; // the section's tile color
  items: NavItem[];
};

export const siteConfig = {
  name: "Friday",
  description: "Your personal life-management system.",
  url: "https://www.meetfridayai.com",

  // What link previews show (iMessage, Slack, LinkedIn...) and the landing page's
  // browser tab. The preview picture is drawn by src/app/opengraph-image.tsx.
  shareTitle: "Friday: your household, off your mind",
  shareDescription:
    "One calm place for everything life and home throw at you. Friday is invite-only for now. Join the waitlist.",

  // Signup requires a code from the `invite_codes` table when true.
  inviteOnly: true,

  // Sidebar nav (and the mobile menu) once signed in. Profile is in the account
  // menu, and Home intake is reached from Profile. The /today, /how-friday-works and
  // /personal-intake stubs stay out of the nav until they're built.
  nav: [
    {
      label: "Home",
      icon: "sun",
      tone: "#C4A063",
      items: [
        { href: "/", label: "Dashboard", icon: "grid" },
        { href: "/brain-dump", label: "Brain Dump", icon: "inbox" },
        { href: "/calendar", label: "Calendar", icon: "calendar" },
      ],
    },
    {
      label: "Lists",
      icon: "checklist",
      tone: "#4FB3C9",
      items: [
        { href: "/tasks", label: "Tasks", icon: "checkSquare" },
        { href: "/goals", label: "Goals", icon: "target" },
        { href: "/ideas", label: "Ideas", icon: "lightbulb" },
        { href: "/notes", label: "Notes", icon: "note" },
      ],
    },
    {
      label: "House",
      icon: "house",
      tone: "#E07A4F",
      items: [
        { href: "/improvements", label: "Capital improvements", icon: "hammer" },
        { href: "/maintenance", label: "Maintenance", icon: "wrench" },
        { href: "/providers", label: "Service providers", icon: "phone" },
      ],
    },
    {
      label: "Food",
      icon: "chefHat",
      tone: "#6BAF5B",
      items: [
        { href: "/restaurants", label: "Restaurants", icon: "utensils" },
        { href: "/food", label: "Meals", icon: "pot" },
        { href: "/groceries", label: "Grocery list", icon: "cart" },
      ],
    },
    {
      label: "Entertainment",
      icon: "film",
      tone: "#A78BDA",
      items: [
        { href: "/entertainment/watch", label: "Watch", icon: "play" },
        { href: "/entertainment/read", label: "Read", icon: "book" },
        { href: "/entertainment/listen", label: "Listen", icon: "headphones" },
      ],
    },
  ] satisfies NavGroup[],

  // Dark mode is on for new visitors when true.
  defaultDarkMode: true,

  // Accent colors offered by the header color picker. The first entry is the
  // default and must match `--accent` in src/app/theme.css.
  accentThemes: [
    { id: "brass", label: "Brass", hex: "#C4A063" },
    { id: "orange", label: "Orange", hex: "#ff6600" },
    { id: "blue", label: "Blue", hex: "#2563eb" },
    { id: "indigo", label: "Indigo", hex: "#4f46e5" },
    { id: "purple", label: "Purple", hex: "#7c3aed" },
    { id: "red", label: "Red", hex: "#dc2626" },
    { id: "yellow", label: "Yellow", hex: "#d97706" },
    { id: "green", label: "Green", hex: "#16a34a" },
    { id: "dark-green", label: "Dark Green", hex: "#166534" },
  ] satisfies AccentTheme[],
};
