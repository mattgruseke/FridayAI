"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { headers } from "next/headers";
import { siteConfig } from "@/config/site";
import { isLocalMode } from "@/lib/local";

// These actions return their error instead of throwing it: in production Next.js
// replaces a thrown error's message with a generic one, so the forms couldn't
// tell "wrong password" from "email not confirmed".
export type ActionResult = { error: string | null };

export async function signIn(email: string, password: string): Promise<ActionResult> {
  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { error: null };
}

export async function signUp(
  email: string,
  password: string,
  inviteCode = ""
): Promise<ActionResult> {
  const supabase = await createClient();
  const headersList = await headers();
  const origin = headersList.get("origin") || "";
  const code = inviteCode.trim().toUpperCase();

  if (siteConfig.inviteOnly) {
    const { valid, error } = await validateInviteCode(code);
    if (!valid) return { error: error ?? "Invalid or expired invite code" };
  }

  // The `handle_new_user` trigger (supabase/schema.sql) creates the profile,
  // redeems the invite code from this metadata, and seeds a welcome notification.
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/login?verified=true`,
      data: code ? { invite_code: code } : undefined,
    },
  });

  if (error) return { error: error.message };

  return { error: null };
}

export async function validateInviteCode(code: string) {
  const supabase = await createClient();

  // Security-definer function so the invite_codes table stays unreadable to clients.
  const { data, error } = await supabase.rpc("check_invite_code", {
    p_code: code.trim().toUpperCase(),
  });

  if (error || !data) {
    return { valid: false, error: "Invalid or expired invite code" };
  }

  return { valid: true };
}

export async function signOut() {
  if (isLocalMode) return;
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  // Don't redirect here - let the client handle it with window.location
  // for a full page reload that ensures state is cleared
}

export async function resetPassword(email: string): Promise<ActionResult> {
  const supabase = await createClient();
  const headersList = await headers();
  const origin = headersList.get("origin") || "";

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reset-password`,
  });

  return { error: error ? error.message : null };
}

export async function updatePassword(newPassword: string): Promise<ActionResult> {
  const supabase = await createClient();

  const { error } = await supabase.auth.updateUser({
    password: newPassword,
  });

  return { error: error ? error.message : null };
}

export async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function getUserProfile(userId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("user_profiles")
    .select("*")
    .eq("id", userId)
    .single();

  if (error) {
    return null;
  }

  return data;
}
