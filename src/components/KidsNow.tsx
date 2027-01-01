"use client";

import { useEffect, useState } from "react";
import type { ChildcarePerson } from "../api/client";
import { formatTime, lineText, whereNow } from "../config/familyCalendar";
import type { DayPlan } from "../config/familyCalendar";
import "./KidsNow.css";

const minutesNow = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

// The time of day in minutes, kept current. Only for after data has loaded, so the
// server never renders its own clock.
export const useMinutesNow = () => {
  const [minutes, setMinutes] = useState(minutesNow);
  useEffect(() => {
    const update = () => setMinutes(minutesNow());
    const timer = setInterval(update, 60000);
    // A sleeping phone stops the timer, so catch up on the way back.
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
    };
  }, []);
  return minutes;
};

// Where each kid is right now and who's getting them next, going by today's plan.
// Only shown after data has loaded, so it never renders the clock on the server.
const KidsNow = ({ plan, people }: { plan: DayPlan; people: ChildcarePerson[] }) => {
  const minutes = useMinutesNow();
  const kids = whereNow(plan, people, minutes);
  if (kids.length === 0) return null;
  return (
    <div className="kids-now" role="group" aria-label="Where the kids are now, going by the plan">
      <span className="kids-now-title">Right now, by the plan</span>
      {kids.map(({ key, names, where, next }) => (
        <span key={key}>
          <strong>{names}:</strong> {where}
          {next && (
            <span className={next.trip?.who ? "kids-now-next" : "kids-now-next kids-now-next--open"}>
              {" "}
              · Next, {formatTime(next.time)}: {lineText(next, people)}
            </span>
          )}
        </span>
      ))}
    </div>
  );
};

export default KidsNow;
