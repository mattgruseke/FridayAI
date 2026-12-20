import { requireUser } from "@/lib/auth";
import { feedEvents, feedStore } from "@/lib/calendarFeeds";
import { isRealDate, jsonResponse } from "@/lib/recordStore";

const MAX_RANGE_DAYS = 400;

const validTimeZone = (tz: string | null) => {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
};

// GET /api/calendar/feeds/events?from=YYYY-MM-DD&to=YYYY-MM-DD&tz=America/New_York
// → { events, failed }: every subscribed calendar's events in that range.
export async function GET(request: Request) {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if (!isRealDate(from) || !isRealDate(to) || from > to) return jsonResponse({ message: "Invalid date range" }, 400);
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_RANGE_DAYS) {
    return jsonResponse({ message: "That date range is too long" }, 400);
  }
  const timeZone = validTimeZone(params.get("tz"));

  const feeds = await feedStore.list(user!.id);
  const results = await Promise.allSettled(feeds.map((feed) => feedEvents(feed, from, to, timeZone)));
  return jsonResponse({
    events: results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
    failed: results.flatMap((r, i) =>
      r.status === "rejected"
        ? [{ feed_id: feeds[i].id, message: (r.reason as Error)?.message || "Couldn't read that calendar" }]
        : []
    ),
  });
}
