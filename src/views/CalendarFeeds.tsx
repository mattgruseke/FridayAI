"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import api from "../api/client";
import type { CalendarFeed } from "../api/client";
import { FEED_COLORS } from "../config/familyCalendar";
import { getErrorMessage } from "../lib/errors";
import { Field } from "./HomeRecordFields";
import type { ShowToast } from "./HomeRecordFields";

// Add or remove outside calendars (Google, Apple, Outlook). Their events show on the
// calendar read-only; to change one, change it in Google.
const CalendarFeeds = ({
  feeds,
  failed,
  onChanged,
  onClose,
  showToast,
}: {
  feeds: CalendarFeed[];
  failed: Map<string, string>;
  onChanged: (feeds: CalendarFeed[]) => void;
  onClose: () => void;
  showToast: ShowToast;
}) => {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [color, setColor] = useState(FEED_COLORS.find((c) => !feeds.some((f) => f.color === c)) ?? FEED_COLORS[0]);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    try {
      const feed = await api.calendar.feeds.create({ name, url, color });
      onChanged([...feeds, feed]);
      setName("");
      setUrl("");
      showToast(`${feed.name} added`);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (feed: CalendarFeed) => {
    if (!window.confirm(`Stop showing ${feed.name} here? Nothing changes in the calendar itself.`)) return;
    try {
      await api.calendar.feeds.delete(feed.id);
      onChanged(feeds.filter((f) => f.id !== feed.id));
      showToast(`${feed.name} removed`);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  return (
    <div className="record-form fc-feeds">
      <div className="fc-subhead">Connected calendars</div>
      {feeds.length === 0 ? (
        <p className="item-meta">None yet. Add one below to see its events here.</p>
      ) : (
        <ul className="fc-feed-list">
          {feeds.map((feed) => (
            <li key={feed.id} className="fc-feed">
              <span className="fc-feed-dot" style={{ background: feed.color }} />
              <span>{feed.name}</span>
              <span className="item-meta">{feed.url}</span>
              {failed.has(feed.id) && <span className="fc-feed-error">Couldn&apos;t load: {failed.get(feed.id)}</span>}
              <button type="button" className="btn-link btn-link--danger" onClick={() => remove(feed)}>
                remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <details className="fc-feed-help">
        <summary>Where do I find the link?</summary>
        <ol>
          <li>
            Open <strong>Google Calendar on a computer</strong> (calendar.google.com).
          </li>
          <li>
            In the left column under <em>My calendars</em>, point at the calendar, click the ⋮ menu, then{" "}
            <em>Settings and sharing</em>.
          </li>
          <li>
            Scroll to <em>Integrate calendar</em> and copy <strong>Secret address in iCal format</strong>.
          </li>
          <li>Paste it below. Repeat for each calendar you want (yours, your partner&apos;s, the family one).</li>
        </ol>
        <p className="item-meta">
          Treat that link like a password: anyone who has it can see the calendar. Friday keeps it private and only
          reads from it. Changes in Google can take a few minutes to show up here. Apple (iCloud) and Outlook
          &ldquo;publish calendar&rdquo; links work too.
        </p>
      </details>

      <form onSubmit={handleSubmit} className="fc-feed-form">
        <Field label="Name">
          <input
            className="input"
            type="text"
            required
            maxLength={80}
            value={name}
            placeholder="Matt's work, Family..."
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Secret iCal address" wide>
          <input
            className="input"
            type="url"
            required
            value={url}
            placeholder="https://calendar.google.com/calendar/ical/.../private-.../basic.ics"
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
        <Field label="Color">
          <div className="fc-feed-colors" role="radiogroup" aria-label="Color">
            {FEED_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                className={`fc-feed-swatch${color === c ? " fc-feed-swatch--on" : ""}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </Field>
        <div className="record-actions">
          <button className="btn" type="submit" disabled={saving}>
            {saving ? "Checking..." : "Add calendar"}
          </button>
          <button type="button" className="btn-link" onClick={onClose}>
            done
          </button>
        </div>
      </form>
    </div>
  );
};

export default CalendarFeeds;
