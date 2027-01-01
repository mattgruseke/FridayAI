"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "../api/client";
import type { GroceryWeekDraft, Meal, PlanDay } from "../api/client";
import { addDays, startOfWeek, weekDates } from "../config/familyCalendar";
import { formatDate, today } from "../config/homeRecords";
import { buildGroceryList } from "../config/meals";
import PageGuide from "../components/PageGuide";
import { useToast } from "../hooks/useToast";
import { getErrorMessage } from "../lib/errors";
import GroceryPanel from "./GroceryPanel";
import "./FamilyCalendar.css";
import "./HomeRecords.css";

// The grocery list: one week at a time, filled in from the Weekly plan's meals, plus
// anything else the house needs. The same list shows inside the Weekly plan.
const Groceries = () => {
  const now = today();
  const [anchor, setAnchor] = useState(now);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [days, setDays] = useState<PlanDay[]>([]);
  const [weeks, setWeeks] = useState<GroceryWeekDraft[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const { showToast, toastElement } = useToast();

  useEffect(() => {
    const week = new URLSearchParams(window.location.search).get("week");
    if (week && /^\d{4}-\d{2}-\d{2}$/.test(week)) setAnchor(week);
    Promise.all([api.meals.getAll(), api.planner.days.getAll(), api.groceries.getAll()])
      .then(([loadedMeals, loadedDays, loadedWeeks]) => {
        setMeals(loadedMeals);
        setDays(loadedDays);
        setWeeks(loadedWeeks);
        setStatus("ready");
      })
      // Nothing's editable if this fails, so a partial load can't be saved over the real list.
      .catch((err) => {
        setStatus("failed");
        showToast(getErrorMessage(err), "error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const weekOf = startOfWeek(anchor);
  const week = weeks.find((w) => w.week_of === weekOf);

  return (
    <div className="restaurants">
      <div className="page-head food-head">
        <h1 className="page-title">Grocery list</h1>
      </div>
      <PageGuide id="groceries" flush />

      {status === "loading" && <p className="item-meta">Loading...</p>}
      {status === "failed" && (
        <div className="rest-empty">
          <div className="rest-empty-title">Couldn&apos;t load your grocery list</div>
          <div className="item-meta">Refresh the page to try again.</div>
        </div>
      )}
      {status === "ready" && (
        <div className="section">
          <div className="fc-toolbar">
            <div className="fc-nav">
              <button
                type="button"
                className="record-secondary fc-arrow"
                aria-label="Previous week"
                onClick={() => setAnchor((a) => addDays(a, -7))}
              >
                ‹
              </button>
              <button
                type="button"
                className="record-secondary fc-arrow"
                aria-label="Next week"
                onClick={() => setAnchor((a) => addDays(a, 7))}
              >
                ›
              </button>
              <button type="button" className="record-secondary" onClick={() => setAnchor(now)}>
                This week
              </button>
              <span className="fc-title">Week of {formatDate(weekOf)}</span>
            </div>
            <Link className="fc-task-link" href={`/calendar?view=plan&week=${weekOf}`}>
              Open the weekly plan
            </Link>
          </div>
          <GroceryPanel
            key={weekOf}
            weekOf={weekOf}
            week={week}
            weeks={weeks}
            list={buildGroceryList({ dates: weekDates(anchor), days, meals, week, now })}
            onChange={(next) =>
              setWeeks((prev) =>
                prev.some((w) => w.week_of === next.week_of)
                  ? prev.map((w) => (w.week_of === next.week_of ? next : w))
                  : [...prev, next]
              )
            }
            showToast={showToast}
          />
        </div>
      )}
      {toastElement}
    </div>
  );
};

export default Groceries;
