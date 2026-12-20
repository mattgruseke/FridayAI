// The signed-in person's household (supabase/households.sql). Row-level security
// already limits every table to it; this is for the few things it can't cover,
// like checking that an uploaded file's folder belongs to someone in the household.

import { isLocalMode } from "@/lib/local";
import { createClient } from "@/lib/supabase/server";

// Everyone in the household, including the signed-in person. Local mode has one person.
export const householdMemberIds = async (userId: string): Promise<string[]> => {
  if (isLocalMode) return [userId];
  const supabase = await createClient();
  const { data, error } = await supabase.from("household_members").select("user_id");
  if (error) throw error;
  const ids = (data ?? []).map((m) => m.user_id as string);
  return ids.includes(userId) ? ids : [userId, ...ids];
};
