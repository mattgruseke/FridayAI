// The wording of the app's own emails (see lib/email.ts). Same look as the Supabase
// templates in supabase/email-templates/: cream page, white card, brass button.

import { WAITLIST_USES } from "@/config/waitlist";

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Anyone can type anything as a name on the waitlist, and mail apps turn "example.com" into
// a link. Something that looks like a web address isn't repeated back in our email.
const firstName = (name: string | null) => {
  const first = name?.trim().split(/\s+/)[0];
  return first && !/[/:@]|\.[a-z]{2,}/i.test(first) ? first : "there";
};

const p = (html: string) =>
  `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#33405A;">${html}</p>`;

const button = (href: string, label: string) =>
  `<p style="margin:24px 0;"><a href="${escape(href)}" style="display:inline-block;padding:12px 24px;background:#C4A063;color:#201705;border-radius:999px;font-size:16px;font-weight:bold;text-decoration:none;">${escape(label)}</a></p>`;

const layout = (heading: string, body: string, footer: string) => `
<div style="margin:0;padding:32px 16px;background:#F6F1E6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#0F1830;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;">
    <tr><td style="padding:0 8px 20px;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:bold;color:#0F1830;">Friday</td></tr>
    <tr><td style="background:#FFFCF5;border:1px solid #E6DFCF;border-radius:12px;padding:32px;">
      <h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:normal;color:#0F1830;">${heading}</h1>
      ${body}
    </td></tr>
    <tr><td style="padding:20px 8px 0;font-size:13px;line-height:1.6;color:#7B879E;">${footer}</td></tr>
  </table>
</div>`;

const useLabels = (uses: string[]) =>
  uses.map((id) => WAITLIST_USES.find((u) => u.id === id)?.label ?? id);

// To the person who just joined the waitlist.
export function waitlistWelcome(name: string) {
  const first = escape(firstName(name));
  return {
    subject: "You're on the list for Friday",
    html: layout(
      `You're on the list, ${first}.`,
      p("Thanks for your interest in Friday. We're opening it to people in small batches, and we'll email you a personal invite code when your spot opens.") +
        p("In the meantime, start a note on your phone called Brain Dump and toss everything into it: the errands, the ideas, the things you keep meaning to do. When your invite arrives, you'll have a head start."),
      "Running a household with someone? Send them meetfridayai.com so they can join too. Questions? Just reply."
    ),
    text: `You're on the list, ${firstName(name)}.\n\nThanks for your interest in Friday. We're opening it to people in small batches, and we'll email you a personal invite code when your spot opens.\n\nQuestions? Just reply.\n\nFriday · meetfridayai.com`,
  };
}

// To you, each time someone new joins.
export function waitlistAdminNotice(entry: { name: string; email: string; uses: string[] }, adminUrl: string) {
  const uses = useLabels(entry.uses);
  const usesHtml = uses.length
    ? `<ul style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:1.6;color:#33405A;">${uses.map((u) => `<li>${escape(u)}</li>`).join("")}</ul>`
    : p("<em>They haven't said what they'd use Friday for yet.</em>");
  return {
    subject: `New on the waitlist: ${entry.name}`,
    html: layout(
      "Someone new joined the waitlist.",
      p(`<strong>${escape(entry.name)}</strong> · <a href="mailto:${escape(entry.email)}" style="color:#7A5A1E;">${escape(entry.email)}</a>`) +
        usesHtml +
        button(adminUrl, "Open the waitlist"),
      "You're getting this because you're Friday's admin."
    ),
    text: `New on the waitlist: ${entry.name} <${entry.email}>\n${uses.map((u) => `- ${u}`).join("\n")}\n\nOpen the waitlist: ${adminUrl}`,
  };
}

// The invite, with a sign-up link that has their code filled in.
export function inviteEmail(name: string | null, code: string, signupUrl: string) {
  const first = escape(firstName(name));
  return {
    subject: "You're invited to Friday",
    html: layout(
      `You're in, ${first}!`,
      p("Your spot on Friday is ready. Click below to create your account. Your invite code is already filled in.") +
        button(signupUrl, "Create my account") +
        p(`Your personal invite code is <strong style="color:#0F1830;letter-spacing:0.05em;">${escape(code)}</strong>. It works once and is good for 30 days.`) +
        p("A good first step once you're in: open your Brain Dump and empty your head into it. Sort it later."),
      `If the button doesn't work, go to <a href="${escape(signupUrl)}" style="color:#7A5A1E;word-break:break-all;">${escape(signupUrl)}</a>. Questions? Just reply.`
    ),
    text: `You're in, ${firstName(name)}!\n\nYour spot on Friday is ready. Create your account here (your invite code is already filled in):\n${signupUrl}\n\nYour personal invite code is ${code}. It works once and is good for 30 days.\n\nQuestions? Just reply.`,
  };
}

// To someone's partner, invited from Profile to share their household.
export function partnerInviteEmail(
  inviter: string,
  householdName: string | null,
  name: string | null,
  signupUrl: string
) {
  const first = escape(firstName(name));
  const from = escape(inviter);
  const household = householdName ? ` (${escape(householdName)})` : "";
  return {
    subject: `${inviter} invited you to your household on Friday`,
    html: layout(
      `Hi ${first},`,
      p(`${from} invited you to join your household on Friday${household}: one place for your week, who has the kids, what's for dinner, the house and everything in between.`) +
        p("You'll see and edit everything you share. Anything either of you locks stays private.") +
        button(signupUrl, "Join the household") +
        p("The link works once and is good for 14 days."),
      `If the button doesn't work, go to <a href="${escape(signupUrl)}" style="color:#7A5A1E;word-break:break-all;">${escape(signupUrl)}</a>. Questions? Just reply.`
    ),
    text: `Hi ${firstName(name)},\n\n${inviter} invited you to join your household on Friday${householdName ? ` (${householdName})` : ""}. You'll see and edit everything you share; anything either of you locks stays private.\n\nJoin here (works once, good for 14 days):\n${signupUrl}\n\nQuestions? Just reply.`,
  };
}

// To you, each time someone sends feedback from the app. Replying goes to them.
export function feedbackAdminNotice(
  entry: { kind: string; kindLabel: string; message: string; page: string | null; from: string },
  adminUrl: string
) {
  const message = escape(entry.message).replace(/\n/g, "<br>");
  const where = entry.page ? ` on ${escape(entry.page)}` : "";
  return {
    subject: `Feedback (${entry.kindLabel}): ${entry.message.replace(/\s+/g, " ").slice(0, 60)}`,
    html: layout(
      `${escape(entry.kindLabel)}`,
      p(`From <strong>${escape(entry.from)}</strong>${where}`) +
        `<blockquote style="margin:0 0 16px;padding:12px 16px;border-left:3px solid #C4A063;background:#F6F1E6;font-size:16px;line-height:1.6;color:#0F1830;">${message}</blockquote>` +
        button(adminUrl, "Open all feedback"),
      "Reply to this email to answer them directly. You're getting this because you're Friday's admin."
    ),
    text: `${entry.kindLabel} from ${entry.from}${entry.page ? ` on ${entry.page}` : ""}\n\n${entry.message}\n\nAll feedback: ${adminUrl}`,
  };
}
