// The Profile membership card. Households are numbered in sign-up order
// (supabase/membership.sql); the first FOUNDING_HOUSEHOLDS are founding members.

import type { Household } from "@/api/client";

export const FOUNDING_HOUSEHOLDS = 100;

export const isFounding = (household: Pick<Household, "number">) => household.number <= FOUNDING_HOUSEHOLDS;

// "0001"; past 9,999 the number just gets longer.
export const formatMemberNumber = (n: number) => String(n).padStart(4, "0");

// The name to show: the one they chose, or "The Gruseke Household" from the first
// member's last name.
export const householdName = (household: Pick<Household, "name" | "members">) => {
  if (household.name) return household.name;
  const lastName = household.members.find((m) => m.full_name)?.full_name?.trim().split(/\s+/).pop();
  return lastName ? `The ${lastName} Household` : "Your Household";
};

// "Matt" from "Matt Gruseke"; null when there's no name yet.
export const firstName = (fullName: string | null | undefined) => fullName?.trim().split(/\s+/)[0] || null;

// The members' first names in the order they joined, skipping anyone without a name.
export const memberFirstNames = (household: Pick<Household, "members"> | null) =>
  (household?.members ?? []).map((m) => firstName(m.full_name)).filter((n): n is string => !!n);

export const memberYear = (iso: string) => new Date(iso).getFullYear();
