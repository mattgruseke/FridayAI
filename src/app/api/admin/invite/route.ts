// POST /api/admin/invite  Body: { id }  (a waitlist entry)
// Makes that person a one-time invite code and emails them a sign-up link with the
// code filled in. Admins only. If the email can't be sent, the code still exists and
// is returned, so it can be sent by hand.

import { isAdminUser, requireUser } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { inviteEmail } from "@/lib/emailTemplates";
import { isLocalMode } from "@/lib/local";
import { jsonResponse } from "@/lib/recordStore";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;
  if (!(await isAdminUser(user!.id))) return jsonResponse({ error: "Admins only" }, 403);
  if (isLocalMode) return jsonResponse({ error: "Invites need Supabase, not local mode." }, 400);

  const body = await request.json().catch(() => ({}));
  if (typeof body.id !== "string") return jsonResponse({ error: "Missing waitlist id" }, 400);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_invite", { p_waitlist_id: body.id }).single<{
    code: string;
    name: string | null;
    email: string;
  }>();
  if (error || !data) {
    console.error("admin_invite failed:", error?.message);
    return jsonResponse({ error: "Couldn't create the invite." }, 500);
  }

  const signupUrl = new URL("/signup", request.url);
  signupUrl.searchParams.set("code", data.code);
  signupUrl.searchParams.set("email", data.email);

  const result = await sendEmail({ to: data.email, ...inviteEmail(data.name, data.code, signupUrl.toString()) });
  return jsonResponse({
    code: data.code,
    signupUrl: signupUrl.toString(),
    emailed: result.sent,
    emailError: result.sent ? null : result.reason,
  });
}
