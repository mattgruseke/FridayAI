import { requireUser } from "@/lib/auth";
import { feedStore, maskFeed, parseFeed } from "@/lib/calendarFeeds";
import { jsonResponse, recordRoutes } from "@/lib/recordStore";

// Subscribed outside calendars. The links are secrets, so they go in but never come
// back out: GET and POST answer with just the link's host.
const routes = recordRoutes(feedStore, parseFeed, undefined, { lockable: true });

export async function GET() {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;
  try {
    return jsonResponse((await feedStore.list(user!.id)).map(maskFeed));
  } catch (err) {
    return jsonResponse({ message: (err as Error).message || "Something went wrong" }, 500);
  }
}

export async function POST(request: Request) {
  const res = await routes.POST(request);
  if (res.status !== 201) return res;
  return jsonResponse(maskFeed(await res.json()), 201);
}

export const { DELETE } = routes;
