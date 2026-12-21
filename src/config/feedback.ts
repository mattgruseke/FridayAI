// The kinds of feedback the "Send feedback" form offers. The ids are stored in
// feedback.kind, and supabase/feedback.sql only accepts these ids, so add a new id
// there too before adding it here.
export const FEEDBACK_KINDS = [
  { id: "bug", label: "Something broke", prompt: "What happened, and what did you expect?" },
  { id: "idea", label: "An idea", prompt: "What do you wish Friday did?" },
  { id: "confusing", label: "Confusing", prompt: "Where did you get stuck or lost?" },
  { id: "praise", label: "Just saying hi", prompt: "What's on your mind?" },
] as const;

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]["id"];

export const feedbackKindLabel = (id: string) =>
  FEEDBACK_KINDS.find((k) => k.id === id)?.label ?? id;

export const FEEDBACK_MAX_LENGTH = 5000;
