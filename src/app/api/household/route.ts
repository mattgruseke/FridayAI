import { requireUser } from "@/lib/auth";
import { isLocalMode, LOCAL_USER, localStore } from "@/lib/local";
import { jsonResponse, text } from "@/lib/recordStore";
import { createClient } from "@/lib/supabase/server";
import type { Household } from "@/api/client";

// The signed-in person's household: its permanent number and name, and who's in it
// (supabase/households.sql, supabase/membership.sql). Shown on the Profile
// membership card.

let localName: string | null = null;

// GET /api/household
export async function GET() {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  if (isLocalMode) {
    const household: Household = {
      id: "local",
      number: 1,
      name: localName,
      created_at: LOCAL_USER.created_at,
      members: [
        {
          user_id: user!.id,
          full_name: localStore.profile.full_name ?? null,
          role: "owner",
          member_since: LOCAL_USER.created_at,
        },
      ],
    };
    return jsonResponse(household);
  }

  const supabase = await createClient();
  const [{ data: household, error }, { data: members, error: membersError }] = await Promise.all([
    supabase.from("households").select("id, number, name, created_at").maybeSingle(),
    supabase.from("household_members").select("user_id, role"),
  ]);
  if (error || membersError) return jsonResponse({ message: (error ?? membersError)!.message }, 500);
  if (!household) return jsonResponse({ message: "No household yet" }, 404);

  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles, error: profileError } = await supabase
    .from("user_profiles")
    .select("id, full_name, created_at")
    .in("id", ids);
  if (profileError) return jsonResponse({ message: profileError.message }, 500);

  const result: Household = {
    ...household,
    members: (members ?? [])
      .map((m) => {
        const profile = profiles?.find((p) => p.id === m.user_id);
        return {
          user_id: m.user_id,
          role: m.role,
          full_name: profile?.full_name ?? null,
          member_since: profile?.created_at ?? household.created_at,
        };
      })
      .sort((a, b) => a.member_since.localeCompare(b.member_since)),
  };
  return jsonResponse(result);
}

// PUT /api/household  Body: { name: string } — renames it; blank goes back to the default.
export async function PUT(request: Request) {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const body = await request.json();
  if (typeof body.name !== "string") return jsonResponse({ message: "Give the household a name" }, 400);
  const name = text(body.name, 80);

  if (isLocalMode) {
    localName = name;
    return jsonResponse({ name });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("households")
    .update({ name })
    .not("id", "is", null)
    .select("name")
    .maybeSingle();
  if (error) return jsonResponse({ message: error.message }, 500);
  if (!data) return jsonResponse({ message: "No household yet" }, 404);
  return jsonResponse(data);
}
