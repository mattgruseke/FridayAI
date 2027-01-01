// The landing page's waitlist form posts here. It's public (no sign-in). Supabase
// stores the entry through join_waitlist() (supabase/waitlist-limits.sql), so the waitlist
// table itself stays unreadable to visitors. Local mode saves to
// .local-data/waitlist.json instead.
//
// The first time an email joins, two emails go out: "you're on the list" to them, and
// a notice to ADMIN_NOTIFY_EMAIL. The form's second step (the optional checklist)
// sends the same email again with `uses`, which only updates the entry.
//
// join_waitlist() also holds the daily limits: per visitor, in total, and on how many
// people get emailed. It returns true only when the emails should go out.

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { WAITLIST_USES } from "@/config/waitlist";
import { adminNotifyEmail, sendEmail } from "@/lib/email";
import { waitlistAdminNotice, waitlistWelcome } from "@/lib/emailTemplates";
import { isLocalMode } from "@/lib/local";
import { createClient } from "@/lib/supabase/server";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const VALID_USES = new Set<string>(WAITLIST_USES.map((u) => u.id));

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

// Who's sending this, scrambled, for the limit per visitor. Vercel sets this header itself,
// so it can't be faked by whoever's calling. One home gets a whole block of IPv6 addresses,
// so those count by their block.
const visitorId = (request: Request) => {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim().toLowerCase() || "unknown";
  const key = address.includes(":") && !address.includes(".") ? ipv6Block(address) : address;
  return createHash("sha256").update(`waitlist:${key}`).digest("hex");
};

// The first four of an IPv6 address's eight parts, with "::" filled back in.
const ipv6Block = (address: string) => {
  const [head, tail] = address.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const gap = tail === undefined ? [] : Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0");
  return [...start, ...gap, ...end].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":");
};

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid request.");
  }

  // A hidden field people never see. Bots fill in every field, so pretend it worked.
  if (typeof body.website === "string" && body.website) {
    return NextResponse.json({ ok: true });
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!name) return fail("Please enter your name.");
  if (email.length > 254 || !EMAIL.test(email)) return fail("Please enter a valid email address.");

  const uses = Array.isArray(body.uses)
    ? [...new Set(body.uses.filter((u): u is string => typeof u === "string" && VALID_USES.has(u)))]
    : [];

  if (isLocalMode) {
    await saveLocal(name, email, uses);
    return NextResponse.json({ ok: true });
  }

  const supabase = await createClient();
  const { data: shouldEmail, error, status } = await supabase.rpc("join_waitlist", {
    p_name: name,
    p_email: email,
    p_uses: uses,
    p_visitor: visitorId(request),
  });
  if (error && (error.code === "PT429" || status === 429)) {
    console.warn("waitlist limit reached");
    return fail("We've had a lot of sign-ups today. Please try again tomorrow.", 429);
  }
  if (error) {
    console.error("join_waitlist failed:", error.message);
    return fail("Something went wrong on our end. Please try again in a minute.", 500);
  }

  // Sending failures are logged in sendEmail and don't undo the signup.
  if (shouldEmail === true) {
    const adminUrl = `${new URL(request.url).origin}/admin/waitlist`;
    const admin = adminNotifyEmail();
    await Promise.all([
      sendEmail({ to: email, ...waitlistWelcome(name) }),
      admin ? sendEmail({ to: admin, ...waitlistAdminNotice({ name, email, uses }, adminUrl) }) : null,
    ]);
  }
  return NextResponse.json({ ok: true });
}

// Same rules as join_waitlist(): one entry per email, the first name given is kept,
// and checked uses are added to any already saved.
async function saveLocal(name: string, email: string, uses: string[]) {
  const file = path.join(process.cwd(), ".local-data", "waitlist.json");
  type Entry = { name: string; email: string; uses: string[]; created_at: string };
  let entries: Entry[] = [];
  try {
    entries = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  const existing = entries.find((e) => e.email === email);
  if (existing) existing.uses = [...new Set([...existing.uses, ...uses])];
  else entries.push({ name, email, uses, created_at: new Date().toISOString() });
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(entries, null, 2) + "\n");
}
