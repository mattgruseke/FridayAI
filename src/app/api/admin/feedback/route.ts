// GET  /api/admin/feedback                         all feedback, newest first
// POST /api/admin/feedback  Body: { id, resolved }  mark one done, or not done
// Admins only; the database functions (supabase/feedback.sql) check too.

import { isAdminUser, requireUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/local";
import { jsonResponse } from "@/lib/recordStore";
import { createClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;
  if (!(await isAdminUser(user!.id))) return jsonResponse({ error: "Admins only" }, 403);
  return null;
}

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (isLocalMode) return jsonResponse({ feedback: [], localMode: true });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_feedback");
  if (error) {
    console.error("admin_feedback failed:", error.message);
    return jsonResponse({ error: "Couldn't load feedback. Has supabase/feedback.sql been run?" }, 500);
  }
  return jsonResponse({ feedback: data ?? [] });
}

export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (isLocalMode) return jsonResponse({ error: "Feedback needs Supabase, not local mode." }, 400);

  const body = await request.json().catch(() => ({}));
  if (typeof body.id !== "string" || typeof body.resolved !== "boolean")
    return jsonResponse({ error: "Missing feedback id" }, 400);

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_resolve_feedback", { p_id: body.id, p_resolved: body.resolved });
  if (error) {
    console.error("admin_resolve_feedback failed:", error.message);
    return jsonResponse({ error: "Couldn't update it." }, 500);
  }
  return jsonResponse({ ok: true });
}
