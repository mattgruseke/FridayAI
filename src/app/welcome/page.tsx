// The public landing page. Signed-out visitors to "/" see this page (middleware
// rewrites the request), and it's also reachable at /welcome. Its one goal is the
// waitlist: everything else on the page supports that.

import Link from "next/link";
import WaitlistForm from "./WaitlistForm";
import "./landing.css";

export const metadata = {
  title: "Friday: your household, off your mind",
  description:
    "One calm place for everything life and home throw at you. Friday is invite-only for now. Join the waitlist.",
};

const STEPS = [
  {
    title: "Dump it",
    body: "The furnace filter, a gift idea, that show your sister mentioned. Toss it into your Brain Dump the moment you think of it. No sorting, no deciding.",
  },
  {
    title: "Sort it",
    body: "Once a day, take a minute to sort the pile. Each item becomes a task, a goal, an idea, a note or something to watch.",
  },
  {
    title: "Find it where it belongs",
    body: "Everything lands in the right list, so your Today view shows what matters now, and the rest waits quietly until it's needed.",
  },
];

const AREAS = [
  {
    title: "Tasks and goals",
    body: "Sort tasks by what's urgent and what's important, set due dates, and keep your bigger goals in view.",
  },
  {
    title: "Home",
    body: "Maintenance schedules, capital improvements, the plumber's number and the receipts that go with them.",
  },
  {
    title: "Life",
    body: "Meals and the groceries they need, restaurants to try, things to watch and read, and childcare schedules.",
  },
  {
    title: "Your days",
    body: "A calendar, a Today view, and a home for ideas and notes, all fed by the same Brain Dump.",
  },
];

const FAQ = [
  {
    q: "When do I get in?",
    a: "We're opening Friday in small batches. Join the waitlist and we'll email you an invite code when your spot opens.",
  },
  {
    q: "What does it cost?",
    a: "Friday is free during early access.",
  },
  {
    q: "What can I use it on?",
    a: "Friday runs in your web browser on your computer, tablet or phone. There's nothing to install.",
  },
  {
    q: "Is my data private?",
    a: "Yes. Your account is private to you: the database itself only lets each person see their own data, not just the app.",
  },
];

export default function WelcomePage() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <Link href="/" className="lp-logo">
          Friday
        </Link>
        <nav className="lp-nav-links">
          <a href="#how">How it works</a>
          <a href="#inside">What&apos;s inside</a>
          <Link href="/login">Log in</Link>
          <a href="#join" className="lp-button lp-button-small">
            Join the waitlist
          </a>
        </nav>
      </header>

      <main>
        {/* Hero: the promise, the form, and what Friday looks like. */}
        <section className="lp-hero">
          <div className="lp-hero-text">
            <p className="lp-eyebrow">Invite-only early access</p>
            <h1>Your household, off your mind.</h1>
            <p className="lp-lead">
              Toss everything into your Brain Dump. Each day, sort it into the right place:
              tasks, home, meals, plans. Friday keeps it all in one calm spot, so you don&apos;t
              have to.
            </p>
            <WaitlistForm id="hero" />
            <p className="lp-fine">
              We&apos;re opening in small batches. Have an invite code?{" "}
              <Link href="/signup">Sign up</Link>
            </p>
          </div>

          <div className="lp-mock" aria-hidden="true">
            <div className="lp-mock-card">
              <p className="lp-mock-label">Brain Dump</p>
              <ul>
                <li>
                  Replace the furnace filter <span className="lp-chip">Home</span>
                </li>
                <li>
                  Anniversary dinner idea <span className="lp-chip">Idea</span>
                </li>
                <li>
                  Book the kids&apos; dentist <span className="lp-chip">Task</span>
                </li>
                <li>
                  Watch The Bear <span className="lp-chip">Watch</span>
                </li>
              </ul>
            </div>
            <div className="lp-mock-card lp-mock-today">
              <p className="lp-mock-label">Today</p>
              <ul>
                <li>
                  <span className="lp-check" /> Book the kids&apos; dentist
                  <span className="lp-chip lp-chip-accent">Urgent</span>
                </li>
                <li>
                  <span className="lp-check" /> Tacos night: pick up limes
                </li>
                <li>
                  <span className="lp-check lp-check-done" /> Call the HVAC company
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* The problem, in a calm voice. */}
        <section className="lp-section lp-problem">
          <h2>Someone has to remember it all.</h2>
          <p>
            The dentist appointment. When the gutters were last cleaned. What&apos;s for dinner
            Thursday. Right now it lives in notes apps, group texts, screenshots and the back of
            your mind. Friday gives it one home, so your head doesn&apos;t have to be the filing
            cabinet.
          </p>
        </section>

        <section className="lp-section" id="how">
          <p className="lp-eyebrow">How it works</p>
          <h2>Three steps. A few minutes a day.</h2>
          <ol className="lp-steps">
            {STEPS.map((step, i) => (
              <li key={step.title} className="lp-step">
                <span className="lp-step-number">{i + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-section" id="inside">
          <p className="lp-eyebrow">What&apos;s inside</p>
          <h2>One place for everything life and home throw at you.</h2>
          <div className="lp-tiles">
            {AREAS.map((area) => (
              <div key={area.title} className="lp-tile">
                <h3>{area.title}</h3>
                <p>{area.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-section lp-split">
          <div>
            <p className="lp-eyebrow">For one, or for two</p>
            <h2>Built for running a household.</h2>
            <p>
              Use Friday as your own system today. Sharing with a spouse or partner is coming
              next, and you&apos;ll choose exactly what you share.
            </p>
          </div>
          <div>
            <p className="lp-eyebrow">Your data stays yours</p>
            <h2>Take it with you, anytime.</h2>
            <p>
              Soon you&apos;ll be able to export everything you keep in Friday as plain Markdown
              files, organized in folders, ready to use with your own AI tools.{" "}
              <span className="lp-chip">Coming soon</span>
            </p>
          </div>
        </section>

        {/* Draft founder note: written for Matt to edit into his own words. */}
        <section className="lp-section lp-founder">
          <p className="lp-eyebrow">Why I&apos;m building Friday</p>
          <blockquote>
            <p>
              I built Friday because our household ran on my memory, and my memory wasn&apos;t
              keeping up. I wanted one calm place where everything could land, and a few minutes
              a day to make sense of it. I&apos;m opening it to a small group first, so I can make
              it great with real feedback.
            </p>
            <footer>Matt, building Friday</footer>
          </blockquote>
        </section>

        <section className="lp-section">
          <p className="lp-eyebrow">Questions</p>
          <h2>Good to know</h2>
          <dl className="lp-faq">
            {FAQ.map((item) => (
              <div key={item.q}>
                <dt>{item.q}</dt>
                <dd>{item.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="lp-section lp-final" id="join">
          <h2>Less remembering. More living.</h2>
          <p className="lp-lead">Join the waitlist and we&apos;ll save you a spot.</p>
          <WaitlistForm id="final" />
          <p className="lp-fine">We&apos;re opening in small batches, and we&apos;ll only email you about your invite.</p>
        </section>
      </main>

      <footer className="lp-footer">
        <span>© {new Date().getFullYear()} Friday</span>
        <span className="lp-footer-links">
          <Link href="/privacy">Privacy</Link>
          <Link href="/login">Log in</Link>
        </span>
      </footer>
    </div>
  );
}
