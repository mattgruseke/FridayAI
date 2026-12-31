// What a household still has to answer in the short setup (/setup).

import type { Household, PlannerSettings } from "@/api/client";
import { firstName } from "./membership";

// What's left, in the order setup asks, or [] when it's done. "No kids" counts as an
// answer, and so does a week of days off.
export const setupLeft = (settings: PlannerSettings | null, members: Household["members"]): string[] => {
  if (!settings) return ["who's at home", "your usual week", "the kids"];
  const left: string[] = [];
  // A partner who joined after setup was done for one.
  if (members.length > settings.parents.length) {
    left.push(`${firstName(members.at(-1)?.full_name) ?? "your partner"}'s usual week`);
  }
  for (const { id, name } of settings.parents) {
    if (!settings.standard_days?.some((s) => s.parent_id === id && s.weekdays)) left.push(`${name}'s usual week`);
  }
  if (settings.kids == null) left.push("the kids");
  return left;
};
