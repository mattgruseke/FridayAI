"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import type { PlannerDinner, PlannerParent } from "../api/client";
import {
  dayLines,
  formatDay,
  formatTime,
  gapLabel,
  gapsIn,
  joinNames,
  kidGroups,
  lineText,
  startOfWeek,
  toMinutes,
  whereNow,
} from "../config/familyCalendar";
import { childcareUnplanned, DINNER_PLAN_LABELS, homeAnswer } from "../config/weeklyPlan";
import { useHasMounted } from "../hooks/useHasMounted";
import { useMinutesNow } from "./KidsNow";
import { careOn, linesOn } from "./WeekCards";
import type { WeekData } from "./WeekCards";
import "./TodayCard.css";

// The top of the Dashboard: today's four answers. When is each of you home, what's for
// dinner and who's making it, who has the kids, and what's on. Each row opens the page
// where it's planned. Its data comes from useWeekData, shared with the week widgets.

const ToSet = ({ children = "Tap to set" }: { children?: ReactNode }) => <span className="today-set">{children}</span>;

// One answer: waits for just the data it needs, so a slow outside calendar doesn't
// hold up dinner.
const Row = ({
  label,
  href,
  needs,
  status,
  children,
}: {
  label: string;
  href: string;
  needs: (keyof WeekData["status"])[];
  status: WeekData["status"];
  children: () => ReactNode;
}) => (
  <Link href={href} className="today-row">
    <span className="today-label">{label}</span>
    <span className="today-answers">
      {needs.some((n) => status[n] === "failed") ? (
        <span className="today-quiet">Couldn&apos;t load</span>
      ) : needs.some((n) => !status[n]) ? (
        <span className="today-quiet">Loading…</span>
      ) : (
        children()
      )}
    </span>
  </Link>
);

const HANDLING = { cook: "is cooking", pickup: "is picking it up", delivery: "is ordering" } as const;

const dinnerText = (dinner: PlannerDinner | undefined, parents: PlannerParent[]) => {
  const plan = dinner?.plan && dinner.plan !== "undecided" ? dinner.plan : null;
  if (!dinner || (!plan && !dinner.meal)) return null;
  const owner = parents.find((p) => p.id === dinner.owner)?.name;
  const handling = plan && plan in HANDLING ? HANDLING[plan as keyof typeof HANDLING] : null;
  return [
    dinner.meal ?? DINNER_PLAN_LABELS[plan!],
    // "is cooking" already says the plan.
    dinner.meal && plan && !(owner && handling) ? DINNER_PLAN_LABELS[plan] : null,
    owner ? `${owner} ${handling ?? "has it"}` : handling ? "nobody's handling it yet" : null,
  ]
    .filter(Boolean)
    .join(" · ");
};

const notHome = (dinner: PlannerDinner | undefined, parents: PlannerParent[]) => {
  const away = parents.filter((p) => dinner?.home?.[p.id] === false).map((p) => p.name);
  return away.length > 0 ? `${joinNames(away)} won't be home for dinner` : null;
};

const KidsAnswer = ({ week }: { week: WeekData }) => {
  const { start, data } = week;
  const minutes = useMinutesNow();
  const care = careOn(start, data);
  if (childcareUnplanned(start, care, data.schedules)) return <ToSet />;

  const kids = whereNow(care, data.people, minutes);
  const gaps = gapsIn(care).filter((g) => g.end > minutes);
  const lines = dayLines(care, data.people);
  // Later trips nobody's down for, past the one already shown as next.
  const open = lines.filter(
    (l) => l.trip && !l.trip.who && toMinutes(l.time) > minutes && !kids.some((k) => k.next?.key === l.key)
  );
  const groups = kidGroups(care);
  const home = groups.filter((g) => g.names.length > 0 && g.blocks.length === 0).flatMap((g) => g.names);
  // Schedules from before kids were named have no "where each kid is" to go by.
  const unnamed = groups.some((g) => g.names.length === 0) ? lines : [];

  return (
    <>
      {kids.map(({ key, names, where, next }) => (
        <span key={key} className="today-line">
          <span>
            <strong>{names}:</strong> {where}
          </span>
          {next && (
            <span className={next.trip?.who ? "today-quiet" : "today-open"}>
              Next, {formatTime(next.time)}: {lineText(next, data.people)}
            </span>
          )}
        </span>
      ))}
      {home.length > 0 && gaps.length === 0 && (
        <span>
          <strong>{joinNames(home)}:</strong> home today
        </span>
      )}
      {unnamed.map((line) => (
        <span key={line.key}>
          <span className="today-time">{formatTime(line.time)}</span> {lineText(line, data.people)}
        </span>
      ))}
      {open.map((line) => (
        <span key={line.key} className="today-open">
          {formatTime(line.time)}: {lineText(line, data.people)}
        </span>
      ))}
      {gaps.map((gap) => (
        <span key={`${gap.who}-${gap.start}`} className="today-open">
          {gapLabel(gap)}
        </span>
      ))}
      {kids.length + home.length + unnamed.length + gaps.length === 0 && <span className="today-quiet">Nothing planned</span>}
    </>
  );
};

const TodayCard = ({ week }: { week: WeekData }) => {
  const mounted = useHasMounted();
  const { start, data, status, failedFeeds } = week;
  // The date is the browser's, not the server's.
  if (!mounted) {
    return (
      <section className="week-card today-card">
        <div className="week-head">
          <h2 className="week-title">Today</h2>
        </div>
        <p className="week-loading">Loading…</p>
      </section>
    );
  }

  const planHref = `/calendar?view=plan&week=${startOfWeek(start)}`;
  const day = data.planDays.find((d) => d.plan_on === start);
  const settings = data.settings ? { ...data.settings, standard_days: data.settings.standard_days ?? [] } : null;
  const parents = settings?.parents ?? [];
  // Setup says there are no kids, and none are on the schedule either.
  const noKids =
    status.settings === "ok" &&
    !!settings?.kids &&
    !settings.kids.some((k) => !k.archived) &&
    careOn(start, data).blocks.length === 0;

  return (
    <section className="week-card today-card">
      <div className="week-head">
        <h2 className="week-title">
          Today <span className="today-date">{formatDay(start)}</span>
        </h2>
        <Link href={planHref} className="week-more">
          Weekly plan →
        </Link>
      </div>

      <Row label="Home" href={planHref} needs={["settings", "planDays"]} status={status}>
        {() =>
          settings ? (
            parents.map(({ id, name }) => {
              const answer = homeAnswer(id, start, day, settings);
              return (
                <span key={id} className="today-person">
                  <span className="today-name">{name}</span>
                  <span>
                    {answer ? <strong>{answer.main}</strong> : <ToSet>Set usual week</ToSet>}
                    {answer?.detail && (
                      <span className="today-quiet today-detail">
                        <span className="today-sep"> · </span>
                        {answer.detail}
                      </span>
                    )}
                  </span>
                </span>
              );
            })
          ) : (
            <ToSet>Set usual week</ToSet>
          )
        }
      </Row>

      <Row label="Dinner" href={planHref} needs={["planDays", "settings"]} status={status}>
        {() => {
          const text = dinnerText(day?.dinner, parents);
          const away = notHome(day?.dinner, parents);
          return (
            <>
              {text ? <strong>{text}</strong> : <ToSet />}
              {away && <span className="today-quiet">{away}</span>}
            </>
          );
        }}
      </Row>

      {!noKids && (
        <Row
          label="Kids"
          href="/calendar?view=childcare"
          needs={["settings", "planDays", "people", "schedules", "overrides"]}
          status={status}
        >
          {() => <KidsAnswer week={week} />}
        </Row>
      )}

      <Row label="On today" href="/calendar?view=events" needs={["events", "tasks"]} status={status}>
        {() => {
          const lines = linesOn(start, data);
          const outside = [status.feeds, status.feedEvents];
          const loading = outside.some((s) => !s);
          const missing = outside.includes("failed")
            ? "your synced calendars"
            : data.feeds.filter((f) => failedFeeds.includes(f.id)).map((f) => f.name).join(", ");
          return (
            <>
              {lines.map((line) => (
                <span key={line.key} className="today-event">
                  {line.color && <span className="week-dot" style={{ background: line.color }} />}
                  <span>
                    {line.time && <span className="today-time">{formatTime(line.time)} </span>}
                    {line.title}
                  </span>
                </span>
              ))}
              {loading ? (
                <span className="today-quiet">Loading your synced calendars…</span>
              ) : missing ? (
                <span className="today-quiet">Couldn&apos;t load {missing}</span>
              ) : (
                lines.length === 0 && <span className="today-quiet">Nothing on the calendar</span>
              )}
            </>
          );
        }}
      </Row>
    </section>
  );
};

export default TodayCard;
