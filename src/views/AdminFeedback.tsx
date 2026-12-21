"use client";

// The admin Feedback page (/admin/feedback): everything sent with the "Send feedback"
// button, newest first, with a button to mark each one done. Data: /api/admin/feedback.

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { feedbackKindLabel } from "@/config/feedback";
import "./AdminWaitlist.css";

type Feedback = {
  id: string;
  kind: string;
  message: string;
  page: string | null;
  created_at: string;
  resolved_at: string | null;
  email: string | null;
  full_name: string | null;
};

const date = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function AdminFeedback() {
  const { isAdmin } = useAuth();
  const [feedback, setFeedback] = useState<Feedback[] | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/feedback");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't load feedback.");
      setFeedback(data.feedback);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load feedback.");
    }
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  const setResolved = async (item: Feedback, resolved: boolean) => {
    setBusy(item.id);
    try {
      const res = await fetch("/api/admin/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, resolved }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't update it.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update it.");
    } finally {
      setBusy(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="aw">
        <h1 className="page-title">Feedback</h1>
        <p className="page-sub">This page is only for Friday&apos;s admins.</p>
      </div>
    );
  }

  const open = feedback?.filter((f) => !f.resolved_at) ?? [];
  const done = feedback?.filter((f) => f.resolved_at) ?? [];
  const shown = showDone ? done : open;

  return (
    <div className="aw">
      <div className="page-head">
        <h1 className="page-title">Feedback</h1>
        <p className="page-sub">
          {feedback ? `${open.length} open, ${done.length} done.` : "Loading..."}{" "}
          <button className="btn-link" onClick={() => setShowDone((v) => !v)}>
            {showDone ? "Show open" : "Show done"}
          </button>
        </p>
      </div>

      {error && <div className="aw-notice aw-notice--error">{error}</div>}

      <section className="aw-section">
        {feedback && shown.length === 0 && (
          <p className="page-sub">{showDone ? "Nothing marked done yet." : "No open feedback. All caught up."}</p>
        )}
        {shown.length > 0 && (
          <ul className="aw-list">
            {shown.map((item) => (
              <li key={item.id} className="aw-row">
                <div className="aw-main">
                  <div className="aw-name">
                    {item.full_name || item.email?.split("@")[0] || "(deleted account)"}{" "}
                    {item.email && (
                      <a className="aw-email" href={`mailto:${item.email}`}>
                        {item.email}
                      </a>
                    )}
                  </div>
                  <div className="aw-meta">
                    {date(item.created_at)}
                    {item.page && <> · on {item.page}</>}
                  </div>
                  <p className="aw-message">{item.message}</p>
                </div>
                <div className="aw-actions">
                  <span className="aw-status aw-status--invited">{feedbackKindLabel(item.kind)}</span>
                  <button className="btn" disabled={busy === item.id} onClick={() => setResolved(item, !item.resolved_at)}>
                    {item.resolved_at ? "Reopen" : "Mark done"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
