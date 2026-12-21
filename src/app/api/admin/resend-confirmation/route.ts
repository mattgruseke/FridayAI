// POST /api/admin/resend-confirmation  Body: { email }
// Sends the Supabase "confirm your email" message again, for someone who signed up
// but never got or never clicked it. Admins only. Supabase sends it, using the
// template in supabase/email-templates/confirm-signup.html.

import { isAdminUser, requireUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/local";
import { jsonResponse } from "@/lib/recordStore";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;
  if (!(await isAdminUser(user!.id))) return jsonResponse({ error: "Admins only" }, 403);
  if (isLocalMode) return jsonResponse({ error: "Not available in local mode." }, 400);

  const body = await request.json().catch(() => ({}));
  if (typeof body.email !== "string" || !body.email.includes("@")) {
    return jsonResponse({ error: "Missing email" }, 400);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: body.email,
    options: { emailRedirectTo: new URL("/login?verified=true", request.url).toString() },
  });
  if (error) return jsonResponse({ error: error.message }, 400);
  return jsonResponse({ ok: true });
}
