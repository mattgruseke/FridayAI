// The "What would you use Friday for?" options on the landing page's waitlist form.
// The ids are stored in waitlist.uses, and join_waitlist() in supabase/schema.sql
// only accepts these ids, so add a new id there too before adding it here.
export const WAITLIST_USES = [
  { id: "ideas", label: "Capture and keep track of ideas" },
  { id: "shared", label: "One central place for information I share with my spouse or partner" },
  { id: "priorities", label: "Prioritize my tasks and goals" },
  { id: "home", label: "Keep track of household service providers and home maintenance" },
  { id: "meals", label: "Plan meals and groceries" },
] as const;

export type WaitlistUse = (typeof WAITLIST_USES)[number]["id"];
