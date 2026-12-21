// Sends email from the app through Resend (resend.com). Supabase sends the sign-up
// and password reset emails itself; this is for the app's own emails: waitlist
// notices and invites. Server-only: it reads RESEND_API_KEY.
//
// Settings (in .env.local and in Vercel):
//   RESEND_API_KEY      a Resend key with Sending access ("Friday app")
//   ADMIN_NOTIFY_EMAIL  where "someone joined the waitlist" notices go
//   EMAIL_FROM          optional; defaults to Friday <hello@meetfridayai.com>
//
// With no RESEND_API_KEY, emails are logged instead of sent, so the app still runs.

type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
};

export type SendResult = { sent: true } | { sent: false; reason: string };

const FROM = () => process.env.EMAIL_FROM?.trim() || "Friday <hello@meetfridayai.com>";

export async function sendEmail(email: Email): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    console.warn(`Email not sent (no RESEND_API_KEY): "${email.subject}" to ${email.to}`);
    return { sent: false, reason: "Email isn't set up (RESEND_API_KEY is missing)." };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM(),
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        reply_to: email.replyTo,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`Resend refused "${email.subject}" to ${email.to}: ${res.status} ${detail}`);
      return { sent: false, reason: `The email service refused it (${res.status}).` };
    }
    return { sent: true };
  } catch (err) {
    console.error(`Couldn't reach Resend for "${email.subject}":`, err);
    return { sent: false, reason: "Couldn't reach the email service." };
  }
}

export const adminNotifyEmail = () => process.env.ADMIN_NOTIFY_EMAIL?.trim() || null;
