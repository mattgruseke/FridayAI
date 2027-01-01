import { NextResponse } from "next/server";
import { normalizeLink } from "@/config/meals";
import { requireUser } from "@/lib/auth";
import { importRecipe } from "@/lib/recipeImport";

export const maxDuration = 15;

const MESSAGES = {
  empty: "There is no information for this link in the description",
  blocked: "Couldn't open that link. You can still fill the meal in yourself.",
};

// POST /api/meals/import { url } — reads the recipe at a link, for filling in the meal
// form. Nothing is saved here.
export async function POST(request: Request) {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  const link = typeof body?.url === "string" && body.url.length <= 2000 ? normalizeLink(body.url) : null;
  if (!link) return NextResponse.json({ message: "That link doesn't look like a web address" }, { status: 400 });

  const result = await importRecipe(link);
  return result.ok
    ? NextResponse.json(result.recipe)
    : NextResponse.json({ message: MESSAGES[result.reason] }, { status: 422 });
}
