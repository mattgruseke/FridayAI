// GET /api/admin/waitlist: the waitlist with each person's status, plus every
// account. Admins only; the database functions (supabase/invites.sql) check too.

import { isAdminUser, requireUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/local";
import { jsonResponse } from "@/lib/recordStore";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;
  if (!(await isAdminUser(user!.id))) return jsonResponse({ error: "Admins only" }, 403);
  if (isLocalMode) return jsonResponse({ waitlist: [], accounts: [], localMode: true });

  const supabase = await createClient();
  const [waitlist, accounts] = await Promise.all([
    supabase.rpc("admin_waitlist"),
    supabase.rpc("admin_accounts"),
  ]);
  const error = waitlist.error ?? accounts.error;
  if (error) {
    console.error("admin waitlist failed:", error.message);
    return jsonResponse({ error: "Couldn't load the waitlist. Has supabase/invites.sql been run?" }, 500);
  }
  return jsonResponse({ waitlist: waitlist.data ?? [], accounts: accounts.data ?? [] });
}
