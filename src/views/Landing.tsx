"use client";

import { useState } from "react";
import Link from "next/link";
import type { FormEvent, ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import api from "../api/client";
import type { DumpItem } from "../api/client";
import { useToast } from "../hooks/useToast";
import { getErrorMessage } from "@/lib/errors";
import { COUNTS_EVENT } from "@/config/lists";
import type { WidgetId } from "@/config/dashboard";
import { useDashboardLayout } from "@/hooks/useDashboardLayout";
import WeatherCard from "../components/WeatherCard";
import { ChildcareCard, ComingUpCard, DinnersCard, useWeekData } from "../components/WeekCards";
import TodayCard from "../components/TodayCard";
import { BrainDumpCard, GoalsCard, TasksCard, UpkeepCard } from "../components/DashboardCards";
import CustomizeDashboard from "../components/CustomizeDashboard";
import PageGuide from "../components/PageGuide";
import SetupCard from "../components/SetupCard";
import { useHasMounted } from "../hooks/useHasMounted";

// The Dashboard, and the signed-in landing page: greeting, a quick-capture box that
// drops straight into the Brain Dump, then the widgets each person picked, in their
// order (Customize; src/config/dashboard.ts lists them).

const greetingFor = (hour: number) =>
  hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

const WEEK_WIDGETS: WidgetId[] = ["today", "coming_up", "childcare", "dinners"];

const Landing = () => {
  const { user, fullName } = useAuth();
  const mounted = useHasMounted();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  // What you've just added, shown under the box so it's clear it landed.
  const [added, setAdded] = useState<DumpItem[]>([]);
  const [customizing, setCustomizing] = useState(false);
  const { showToast, toastElement } = useToast();
  const { layout, setLayout } = useDashboardLayout();

  const shown = layout.order.filter((id) => !layout.hidden.includes(id));
  // With Today showing, the week widgets start at tomorrow.
  const skipToday = shown.includes("today");
  // Today and the week widgets share one load, made only if any of them is shown.
  const week = useWeekData(shown.some((id) => WEEK_WIDGETS.includes(id)));

  const name = fullName.split(" ")[0] || user?.email?.split("@")[0] || "there";

  const handleCapture = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    try {
      const item = await api.lists.dump.create({
        text: text.trim(),
        state: "open",
        sorted_as: null,
        sorted_id: null,
        sorted_at: null,
        is_private: false,
      });
      setText("");
      window.dispatchEvent(new Event(COUNTS_EVENT));
      setAdded((prev) => [item, ...prev].slice(0, 3));
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const undoCapture = async (item: DumpItem) => {
    try {
      await api.lists.dump.delete(item.id);
      setAdded((prev) => prev.filter((i) => i.id !== item.id));
      window.dispatchEvent(new Event(COUNTS_EVENT));
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const widgets: Record<WidgetId, () => ReactNode> = {
    today: () => <TodayCard week={week} />,
    weather: () => <WeatherCard />,
    coming_up: () => <ComingUpCard week={week} skipToday={skipToday} />,
    childcare: () => <ChildcareCard week={week} skipToday={skipToday} />,
    dinners: () => <DinnersCard week={week} skipToday={skipToday} />,
    tasks: () => <TasksCard />,
    upkeep: () => <UpkeepCard />,
    goals: () => <GoalsCard />,
    brain_dump: () => <BrainDumpCard />,
  };

  return (
    <div className="landing">
      {/* The browser's hour, not the server's (which runs on UTC). */}
      <h1 className="greeting">{mounted ? `${greetingFor(new Date().getHours())}, ${name}.` : "\u00a0"}</h1>
      <p className="greeting-sub">Here&apos;s what&apos;s on deck for today.</p>
      <PageGuide id="dashboard" flush />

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

      <div className="just-added" role="status">
        {added.map((item) => (
          <div key={item.id} className="just-added-row">
            <span className="just-added-check" aria-hidden="true">
              ✓
            </span>
            <span className="just-added-text">
              {item.text} <span className="just-added-where">is in your Brain Dump</span>
            </span>
            <Link href="/brain-dump">Sort</Link>
            <button type="button" className="btn-link" aria-label={`Undo adding ${item.text}`} onClick={() => undoCapture(item)}>
              undo
            </button>
          </div>
        ))}
      </div>

      <SetupCard />

      <div className="dash-toolbar">
        <button type="button" className="dash-customize" onClick={() => setCustomizing(true)}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
            <circle cx="16" cy="6" r="2" />
            <circle cx="10" cy="12" r="2" />
            <circle cx="18" cy="18" r="2" />
          </svg>
          Customize
        </button>
      </div>

      <div className="dash-widgets">
        {shown.map((id) => (
          <div key={id} className="dash-widget">
            {widgets[id]()}
          </div>
        ))}
        {shown.length === 0 && (
          <p className="radar-empty">
            Your dashboard is empty. Tap Customize to choose what to show.
          </p>
        )}
      </div>

      {customizing && (
        <CustomizeDashboard layout={layout} onChange={setLayout} onClose={() => setCustomizing(false)} />
      )}
      {toastElement}
    </div>
  );
};

export default Landing;
