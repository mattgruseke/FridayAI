// The privacy policy, public at /privacy (see the public routes in
// lib/supabase/middleware.ts). Google requires one before it will review Friday's
// Google Calendar connection, and it has to match what the app really does: when a
// feature starts collecting or sharing something new, update this page and its date.

import Link from "next/link";
import "../welcome/landing.css";

export const metadata = {
  title: "Privacy policy · Friday",
  description: "What Friday collects, why, who it's shared with, and how to delete it.",
};

const UPDATED = "December 20, 2026";
const CONTACT = "hello@meetfridayai.com";

export default function PrivacyPage() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <Link href="/" className="lp-logo">
          Friday
        </Link>
        <nav className="lp-nav-links">
          <Link href="/login">Log in</Link>
        </nav>
      </header>

      <main className="lp-legal">
        <h1>Privacy policy</h1>
        <p className="lp-legal-updated">Last updated {UPDATED}</p>

        <p>
          Friday (meetfridayai.com) is a home and family organizer. You put a lot of your life into it, so here&apos;s
          plainly what we keep, why, and what control you have. The short version: your information is used to run
          Friday for you. We don&apos;t sell it, we don&apos;t show ads, and we don&apos;t share it except with the
          services that keep Friday running.
        </p>

        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Waitlist.</strong> Your name and email address, so we can send your invite.
          </li>
          <li>
            <strong>Your account.</strong> Your email address, a password (stored only in scrambled form by our login
            provider), your name if you add it, and the invite code you signed up with.
          </li>
          <li>
            <strong>What you put in Friday.</strong> Tasks, notes, goals, ideas, meals and grocery lists, restaurants,
            things to watch, calendar events, childcare schedules, home details from the home intake (such as your
            address), home improvements and maintenance, service providers, and files you upload such as receipts.
          </li>
          <li>
            <strong>Location, only if you ask.</strong> If you click &ldquo;use my location&rdquo; for the weather,
            your browser shares your approximate position. We use it to fetch a forecast and don&apos;t store it on our
            servers; your browser remembers it on that device until you switch back to your home address.
          </li>
          <li>
            <strong>Connected calendars.</strong> If you connect an outside calendar, we keep the link or permission
            needed to read it. Events from it are read when you open your calendar and aren&apos;t copied into our
            database.
          </li>
          <li>
            <strong>Basic technical data.</strong> Our hosting provider keeps standard server logs (such as IP address,
            browser type and pages requested) for security and troubleshooting. When you join the waitlist, we keep a
            scrambled version of your IP address, only to stop spam sign-ups. Ones older than two days are deleted as new
            sign-ups come in. We use cookies only to keep you signed in and to remember settings like your color theme. We
            don&apos;t use advertising or tracking cookies.
          </li>
        </ul>

        <h2>How we use it</h2>
        <p>
          Only to provide Friday to you: storing and showing your information, sending account emails (such as invites
          and password resets), keeping the service secure, and fixing problems. If you contact us, we use what you
          send to reply.
        </p>

        <h2>Google Calendar</h2>
        <p>
          If you connect a Google Calendar, Friday asks Google for permission to read your calendars and events, and,
          if you choose to send events to Google, to create and update them. We use this only to show your Google
          events in Friday and to add or change events you ask us to. We don&apos;t use Google data for advertising,
          don&apos;t sell it, don&apos;t use it to train AI models, and people don&apos;t read it except with your
          permission, for security, or where the law requires it.
        </p>
        <p>
          Friday&apos;s use and transfer of information received from Google APIs adheres to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. You can disconnect Google at any time in Friday, or remove
          Friday&apos;s access at{" "}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
            myaccount.google.com/permissions
          </a>
          .
        </p>

        <h2>Who we share it with</h2>
        <p>We never sell your information. We share it only with services that run Friday on our behalf:</p>
        <ul>
          <li>
            <strong>Supabase</strong>: our database, file storage and sign-in.
          </li>
          <li>
            <strong>Vercel</strong>: hosts the website and app.
          </li>
          <li>
            <strong>Open-Meteo</strong>: weather forecasts. It receives a location (your home ZIP code&apos;s area, or
            your browser&apos;s position if you chose that), not your name or account.
          </li>
          <li>
            <strong>Movie, TV and podcast search</strong> (TMDB, TVmaze and Apple Podcasts): receive the title you
            search for, not who you are.
          </li>
          <li>
            <strong>Google, Apple or Microsoft</strong>: only if you connect one of their calendars, and only to read
            (or, if you choose, update) that calendar.
          </li>
        </ul>
        <p>
          We may also disclose information if the law requires it, or to protect the safety of our users or others. If
          Friday is ever sold or merged, your information would move with it under this policy, and we&apos;d tell you
          first.
        </p>

        <h2>Keeping it safe</h2>
        <p>
          Information travels over encrypted connections, and each account can reach only its own data. Secret links,
          such as a calendar&apos;s private address, are never sent back to your browser. No service is perfectly
          secure, but we work to protect what you trust us with and will tell you promptly if something goes wrong.
        </p>

        <h2>How long we keep it, and deleting it</h2>
        <p>
          We keep your information while your account is open. Email{" "}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a> to get a copy of your data or to delete your account, and we&apos;ll
          delete your account and everything in it within 30 days. Copies in backups are cleared on their normal
          schedule. To come off the waitlist, email the same address.
        </p>

        <h2>Children</h2>
        <p>
          Friday is for adults. You may add information about your children, like schedules and childcare, but children
          can&apos;t have their own accounts, and we don&apos;t knowingly collect information from anyone under 13.
        </p>

        <h2>Changes</h2>
        <p>
          If we change this policy, we&apos;ll update the date at the top. If a change matters, such as a new kind of
          information we collect, we&apos;ll tell you in the app or by email first.
        </p>

        <h2>Contact</h2>
        <p>
          Questions or requests: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </main>

      <footer className="lp-footer">
        <span>© {new Date().getFullYear()} Friday</span>
        <Link href="/">Home</Link>
      </footer>
    </div>
  );
}
