// The partner invite on Profile (supabase/partner-invites.sql).
//   GET     the household's open invite, or null
//   POST    Body: { email, name? }  makes a new invite (replacing any open one) and
//           emails it. If the email can't be sent, the link is still returned so it
//           can be texted instead.
//   DELETE  cancels the open invite, so its link stops working

import { requireUser } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { partnerInviteEmail } from "@/lib/emailTemplates";
import { isLocalMode } from "@/lib/local";
import { jsonResponse } from "@/lib/recordStore";
import { createClient } from "@/lib/supabase/server";
import type { PartnerInvite } from "@/api/client";

const signupLink = (request: Request, code: string, email: string | null) => {
  const url = new URL("/signup", request.url);
  url.searchParams.set("code", code);
  if (email) url.searchParams.set("email", email);
  return url.toString();
};

const LOCAL_MODE_ERROR = { message: "Partner invites need Supabase, not local mode." };

export async function GET(request: Request) {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;
  if (isLocalMode) return jsonResponse(null);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("household_invites")
    .select("code, email, name, created_at, expires_at")
    .is("accepted_at", null)
    .is("canceled_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return jsonResponse({ message: error.message }, 500);
  if (!data) return jsonResponse(null);

  const invite: PartnerInvite = { ...data, signup_url: signupLink(request, data.code, data.email) };
  return jsonResponse(invite);
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;
  if (isLocalMode) return jsonResponse(LOCAL_MODE_ERROR, 400);

  const body = await request.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!email) return jsonResponse({ message: "Enter their email address" }, 400);

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("create_partner_invite", { p_email: email, p_name: name || null })
    .single<{ code: string; email: string; name: string | null; expires_at: string }>();
  if (error || !data) {
    // The function's own messages ("already has two people", "valid email") are
    // written for people; anything else gets a plain one.
    const message = error?.message ?? "";
    const known = /two people|valid email|already has a Friday account|signed in/.test(message);
    console.error("create_partner_invite failed:", message);
    return jsonResponse({ message: known ? message : "Couldn't create the invite." }, known ? 400 : 500);
  }

  const [{ data: profile }, { data: household }, { data: auth }] = await Promise.all([
    supabase.from("user_profiles").select("full_name").eq("id", user!.id).maybeSingle(),
    supabase.from("households").select("name").maybeSingle(),
    supabase.auth.getUser(),
  ]);
  const myEmail = auth.user?.email ?? undefined;
  const inviter = profile?.full_name?.trim() || myEmail?.split("@")[0] || "Your partner";

  const signupUrl = signupLink(request, data.code, data.email);
  const result = await sendEmail({
    to: data.email,
    replyTo: myEmail,
    ...partnerInviteEmail(inviter, household?.name ?? null, data.name, signupUrl),
  });

  const invite: PartnerInvite = {
    code: data.code,
    email: data.email,
    name: data.name,
    created_at: new Date().toISOString(),
    expires_at: data.expires_at,
    signup_url: signupUrl,
  };
  return jsonResponse({ invite, emailed: result.sent, emailError: result.sent ? null : result.reason });
}

export async function DELETE() {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;
  if (isLocalMode) return jsonResponse(LOCAL_MODE_ERROR, 400);

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_partner_invite");
  if (error) return jsonResponse({ message: error.message }, 500);
  return jsonResponse({ ok: true });
}
