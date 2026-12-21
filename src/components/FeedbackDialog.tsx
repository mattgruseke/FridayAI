"use client";

// The "Send feedback" window, opened from the account menu (Header.tsx). Posts to
// /api/feedback along with the page it was opened on.

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { FEEDBACK_KINDS, FEEDBACK_MAX_LENGTH, type FeedbackKind } from "@/config/feedback";
import "./FeedbackDialog.css";

export default function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const pathname = usePathname();
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = (id: FeedbackKind) => {
    setKind(id);
    setError("");
    setTimeout(() => textRef.current?.focus(), 0);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kind) return setError("Please pick what kind of feedback this is.");
    if (!message.trim()) return setError("Please write a few words first.");
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, message, page: pathname }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't send it.");
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send it.");
    } finally {
      setSending(false);
    }
  };

  const prompt = FEEDBACK_KINDS.find((k) => k.id === kind)?.prompt ?? "Pick one above, then tell us more.";

  return (
    <div className="fb-overlay" onMouseDown={onClose}>
      <div
        className="fb-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fb-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button className="fb-close btn-link" onClick={onClose} aria-label="Close">
          ×
        </button>

        {sent ? (
          <div className="fb-thanks">
            <h2 id="fb-title" className="fb-title">Thank you!</h2>
            <p className="muted">Got it. Every note gets read, and if it needs a reply you&apos;ll hear back by email.</p>
            <button className="btn" onClick={onClose}>
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <h2 id="fb-title" className="fb-title">Send feedback</h2>
            <div className="fb-kinds" role="radiogroup" aria-label="Kind of feedback">
              {FEEDBACK_KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === k.id}
                  className={`fb-kind ${kind === k.id ? "fb-kind--on" : ""}`}
                  onClick={() => pick(k.id)}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <label className="fb-label" htmlFor="fb-message">
              {prompt}
            </label>
            <textarea
              id="fb-message"
              ref={textRef}
              className="input fb-message"
              rows={5}
              maxLength={FEEDBACK_MAX_LENGTH}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            {error && <p className="fb-error">{error}</p>}
            <div className="fb-actions">
              <button type="button" className="btn-link" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn" disabled={sending}>
                {sending ? "Sending..." : "Send"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
