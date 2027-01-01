import { NextResponse } from "next/server";
import type { RecipeImport } from "@/api/client";
import { linkSource, normalizeLink } from "@/config/meals";
import { requireUser } from "@/lib/auth";
import { importRecipe } from "@/lib/recipeImport";
import type { ImportFailure } from "@/lib/recipeImport";

export const maxDuration = 15;

// Shown above a box for pasting the recipe's text instead.
const failureMessage = (reason: ImportFailure, link: string) => {
  if (reason === "empty") return "There is no information for this link in the description";
  const next = "Copy the ingredients and directions, paste them below, and Friday will sort them for you.";
  return reason === "refused"
    ? `${linkSource(link)} doesn't let apps read its recipes automatically. ${next}`
    : `Couldn't open that link. Check it's right, or use the recipe's text: ${next.charAt(0).toLowerCase()}${next.slice(1)}`;
};

// POST /api/meals/import { url } — reads the recipe at a link, for filling in the meal
// form. Nothing is saved here. A page we can't use is a normal answer, not an error.
export async function POST(request: Request) {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  const link = typeof body?.url === "string" && body.url.length <= 2000 ? normalizeLink(body.url) : null;
  if (!link) return NextResponse.json({ message: "That link doesn't look like a web address" }, { status: 400 });

  const result = await importRecipe(link);
  return NextResponse.json<RecipeImport>(
    result.ok ? result : { ok: false, message: failureMessage(result.reason, link) }
  );
}
