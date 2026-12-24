"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import api from "../api/client";
import type { Item } from "../api/client";
import { useToast } from "../hooks/useToast";
import { getErrorMessage } from "@/lib/errors";
import { COUNTS_EVENT } from "@/config/lists";
import WeatherCard from "../components/WeatherCard";
import WeekAhead from "../components/WeekAhead";

// The Dashboard, and the signed-in landing page for now: greeting, a quick-capture
// box that drops straight into the Brain Dump, weather, the week ahead (what's on, who
// has the kids, dinners), and "On your radar" — open tasks, highest priority first.

const RADAR_LIMIT = 4;

const greetingFor = (hour: number) =>
  hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

const Landing = () => {
  const { user, fullName } = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const { showToast, toastElement } = useToast();

  useEffect(() => {
    api.items
      .getAll()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  const name = fullName.split(" ")[0] || user?.email?.split("@")[0] || "there";
  const open = (items ?? []).filter((i) => !i.done);
  const radar = open.slice(0, RADAR_LIMIT);

  const handleCapture = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    try {
      await api.lists.dump.create({
        text: text.trim(),
        state: "open",
        sorted_as: null,
        sorted_id: null,
        sorted_at: null,
        is_private: false,
      });
      setText("");
      window.dispatchEvent(new Event(COUNTS_EVENT));
      showToast("Saved to your Brain Dump.", "success");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="landing">
      <h1 className="greeting">
        {greetingFor(new Date().getHours())}, {name}.
      </h1>
      <p className="greeting-sub">Here&apos;s what&apos;s on deck for today.</p>

      <form className="ask-bar" onSubmit={handleCapture}>
        <input
          type="text"
          placeholder="Jot something down…"
          aria-label="Add to the Brain Dump"
          maxLength={5000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="ask-btn" aria-label="Save to Brain Dump" disabled={saving || !text.trim()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      </form>

      <div className="chip-row">
        <Link href="/calendar" className="chip">
          This week&apos;s plan
        </Link>
        <Link href="/brain-dump" className="chip">
          Sort my Brain Dump
        </Link>
        <Link href="/food" className="chip">
          What&apos;s for dinner
        </Link>
      </div>

      <WeatherCard />

      <WeekAhead />

      <div className="radar-label">On your radar</div>
      {items === null ? (
        <p className="radar-empty">Loading…</p>
      ) : radar.length === 0 ? (
        <p className="radar-empty">
          Nothing on your radar yet.{" "}
          <Link href="/tasks">Add a task →</Link>
        </p>
      ) : (
        <div className="feed">
          {radar.map((item) => (
            <Link key={item.id} href={`/tasks#task-${item.id}`} className="feed-item">
              <span className="feed-marker" />
              <span className="feed-body">
                <span className="feed-agent">Task</span>
                <span className="feed-title">{item.title}</span>
                <span className="feed-sub">
                  Added {new Date(item.created_at).toLocaleDateString(undefined, { month: "long", day: "numeric" })}
                </span>
                <span className="feed-cta">Open task →</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      {open.length > RADAR_LIMIT && (
        <Link href="/tasks" className="radar-more">
          + {open.length - RADAR_LIMIT} more tasks →
        </Link>
      )}

      {toastElement}
    </div>
  );
};

export default Landing;
