import { NextResponse } from "next/server";
import { normalizeLink } from "@/config/meals";
import { requireUser } from "@/lib/auth";
import { readMediaLink } from "@/lib/mediaLink";

export const maxDuration = 15;

// POST /api/media/link { url } — the title of a video, article or episode at a link, for
// filling in the add box. Nothing is saved here. A page that won't say is a normal answer:
// the title comes back null and the person types it.
export async function POST(request: Request) {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  const link = typeof body?.url === "string" && body.url.length <= 2000 ? normalizeLink(body.url) : null;
  if (!link) return NextResponse.json({ message: "That link doesn't look like a web address" }, { status: 400 });
  return NextResponse.json(await readMediaLink(link));
}
