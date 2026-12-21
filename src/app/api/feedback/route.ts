// POST /api/feedback  Body: { kind, message, page }
// The "Send feedback" form in the account menu posts here. Saves the feedback
// (supabase/feedback.sql) and emails it to ADMIN_NOTIFY_EMAIL, with Reply-To set to
// the sender so a reply goes straight to them. A failed email is logged and doesn't
// undo the save. Local mode saves to .local-data/feedback.json instead.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FEEDBACK_KINDS, FEEDBACK_MAX_LENGTH, feedbackKindLabel } from "@/config/feedback";
import { adminNotifyEmail, sendEmail } from "@/lib/email";
import { feedbackAdminNotice } from "@/lib/emailTemplates";
import { isLocalMode } from "@/lib/local";
import { jsonResponse } from "@/lib/recordStore";
import { createClient } from "@/lib/supabase/server";

const KINDS = new Set<string>(FEEDBACK_KINDS.map((k) => k.id));

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const kind = typeof body.kind === "string" && KINDS.has(body.kind) ? body.kind : null;
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const page = typeof body.page === "string" && body.page.startsWith("/") ? body.page.slice(0, 300) : null;

  if (!kind) return jsonResponse({ error: "Please pick what kind of feedback this is." }, 400);
  if (!message) return jsonResponse({ error: "Please write a few words first." }, 400);
  if (message.length > FEEDBACK_MAX_LENGTH)
    return jsonResponse({ error: `Please keep it under ${FEEDBACK_MAX_LENGTH} characters.` }, 400);

  if (isLocalMode) {
    await saveLocal({ kind, message, page });
    return jsonResponse({ ok: true });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonResponse({ error: "Please sign in again." }, 401);

  const { error } = await supabase.from("feedback").insert({ kind, message, page, user_id: user.id });
  if (error) {
    console.error("saving feedback failed:", error.message);
    return jsonResponse({ error: "Couldn't send it. Please try again in a minute." }, 500);
  }

  const admin = adminNotifyEmail();
  if (admin) {
    const adminUrl = `${new URL(request.url).origin}/admin/feedback`;
    await sendEmail({
      to: admin,
      replyTo: user.email,
      ...feedbackAdminNotice(
        { kind, kindLabel: feedbackKindLabel(kind), message, page, from: user.email ?? "someone" },
        adminUrl
      ),
    });
  }
  return jsonResponse({ ok: true });
}

async function saveLocal(entry: { kind: string; message: string; page: string | null }) {
  const file = path.join(process.cwd(), ".local-data", "feedback.json");
  let entries: object[] = [];
  try {
    entries = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  entries.push({ ...entry, created_at: new Date().toISOString() });
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(entries, null, 2) + "\n");
}
