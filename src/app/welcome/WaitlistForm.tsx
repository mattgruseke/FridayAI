"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { WAITLIST_USES } from "@/config/waitlist";

// Step 1 asks only for name and email. After they've joined, step 2 offers the
// optional "what would you use Friday for?" checklist, which saves to the same entry.
type Step = "join" | "uses" | "done";

const post = async (body: object) => {
  const res = await fetch("/api/waitlist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
};

export default function WaitlistForm({ id }: { id: string }) {
  const [step, setStep] = useState<Step>("join");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // hidden from people; catches bots
  const [uses, setUses] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = (next: Step, body: object) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await post(body);
      setStep(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const toggle = (use: string) =>
    setUses((current) => (current.includes(use) ? current.filter((u) => u !== use) : [...current, use]));

  if (step === "done") {
    return (
      <div className="lp-form lp-form-done" role="status">
        <p className="lp-form-title">You&apos;re on the list, {name.split(" ")[0]}.</p>
        <p className="lp-form-note">
          We&apos;ll email <strong>{email}</strong> an invite code when a spot opens. Running a
          household with someone? Send them meetfridayai.com so they can join too.
        </p>
      </div>
    );
  }

  if (step === "uses") {
    return (
      <form className="lp-form" onSubmit={submit("done", { name, email, uses })}>
        <p className="lp-form-title">Thanks, you&apos;re on the list!</p>
        <p className="lp-form-note">
          One optional question while you&apos;re here: what would you use Friday for? Check
          all that apply.
        </p>
        <fieldset className="lp-uses">
          <legend className="lp-sr-only">What would you use Friday for?</legend>
          {WAITLIST_USES.map((use) => (
            <label key={use.id} className="lp-use">
              <input
                type="checkbox"
                checked={uses.includes(use.id)}
                onChange={() => toggle(use.id)}
              />
              <span>{use.label}</span>
            </label>
          ))}
        </fieldset>
        {error && <p className="lp-form-error">{error}</p>}
        <div className="lp-form-actions">
          <button type="submit" className="lp-button" disabled={loading || uses.length === 0}>
            {loading ? "Saving..." : "Save my answers"}
          </button>
          <button type="button" className="lp-link-button" onClick={() => setStep("done")}>
            Skip
          </button>
        </div>
      </form>
    );
  }

  return (
    <form className="lp-form" onSubmit={submit("uses", { name, email, website })}>
      <div className="lp-fields">
        <label className="lp-field">
          <span className="lp-sr-only">Your name</span>
          <input
            id={`${id}-name`}
            type="text"
            placeholder="Your name"
            autoComplete="name"
            maxLength={100}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="lp-field">
          <span className="lp-sr-only">Email address</span>
          <input
            type="email"
            placeholder="you@email.com"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="lp-honeypot" aria-hidden="true">
          Website
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
        <button type="submit" className="lp-button" disabled={loading}>
          {loading ? "Joining..." : "Request an invite"}
        </button>
      </div>
      {error && <p className="lp-form-error">{error}</p>}
    </form>
  );
}
