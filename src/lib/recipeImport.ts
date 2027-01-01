// Reads a recipe from a link, without AI. Most cooking sites publish the recipe as data
// inside the page (schema.org Recipe, the same thing Google reads). Instagram and TikTok
// only have the caption, so a recipe that's just spoken or shown in the video isn't there.

import type { RecipeDraft } from "@/api/client";
import type { MealCuisine } from "@/config/meals";
import { numberedSteps, parseIngredients, recipeFromText } from "@/config/recipeText";
import { fetchPublicPage, PageStatusError } from "@/lib/safeFetch";

// "refused" means the site turned us away, "unreachable" that the page didn't open for
// some other reason, and "empty" that it opened and had no recipe in it.
export type ImportFailure = "refused" | "unreachable" | "empty";
export type ImportResult = { ok: true; recipe: RecipeDraft } | { ok: false; reason: ImportFailure };

// Login or payment needed, forbidden, too many requests, or blocked for legal reasons.
const REFUSED = [401, 402, 403, 429, 451];

// For the server log: which sites turn us away, and how. Only the site's name, never the
// link or who pasted it.
const failed = (reason: ImportFailure, host: string, detail: string): ImportResult => {
  console.warn(`Recipe link ${reason}: ${host} (${detail})`);
  return { ok: false, reason };
};

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", deg: "°", frac12: "½", frac14: "¼", frac34: "¾",
  ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", eacute: "é", egrave: "è",
  ntilde: "ñ", times: "×", bull: "•",
};

const decode = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+\d*));/gi, (whole, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

// Some sites escape twice, so "&amp;#39;" needs two passes.
export const plain = (value: unknown) =>
  typeof value === "string" || typeof value === "number"
    ? decode(decode(String(value)).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim()
    : "";

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : value == null ? [] : [value]);

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null;

// ─── Recipe sites ─────────────────────────────────────────────────────────────

const parseJson = (text: string): unknown => {
  for (const attempt of [text, text.replace(/[\u0000-\u001f]+/g, " ")]) {
    try {
      return JSON.parse(attempt);
    } catch {
      // Raw line breaks inside the text are a common mistake; the second try drops them.
    }
  }
  return null;
};

const findRecipe = (node: unknown, depth = 0): Json | null => {
  if (!isObject(node) || depth > 8) return null;
  if (!Array.isArray(node) && asList(node["@type"]).some((t) => /(?:^|\/)Recipe$/.test(String(t)))) return node;
  for (const value of Object.values(node)) {
    const found = findRecipe(value, depth + 1);
    if (found) return found;
  }
  return null;
};

// Steps come as one block of text, a list, or sections that each hold a list.
const readSteps = (value: unknown, depth = 0): string[] => {
  if (depth > 4) return [];
  return asList(value).flatMap((step) => {
    if (typeof step === "string") {
      return decode(step)
        .split(/\n+|<\/(?:p|li|div)>|<br\s*\/?>/i)
        .map((line) => plain(line).replace(/^\d{1,2}[.)]\s+/, ""))
        .filter(Boolean);
    }
    if (!isObject(step)) return [];
    if (step.itemListElement) return readSteps(step.itemListElement, depth + 1);
    const text = plain(step.text) || plain(step.name);
    return text ? [text] : [];
  });
};

// "PT1H30M" → 90
const readMinutes = (value: unknown) => {
  const match = plain(value).match(/^P(?:(\d+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:[\d.]+S)?)?$/i);
  if (!match) return null;
  const minutes = Math.round(Number(match[1] ?? 0) * 1440 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0));
  return minutes > 0 && minutes <= 2880 ? minutes : null;
};

const readServings = (value: unknown) => {
  const count = Number(asList(value).map((v) => plain(v).match(/\d+/)?.[0]).find(Boolean));
  return count >= 1 && count <= 100 ? count : null;
};

const CUISINES: [RegExp, MealCuisine][] = [
  [/italian/i, "italian"],
  [/mexican|tex-?mex/i, "mexican"],
  [/indian(?!a)/i, "indian"],
  [/asian|chinese|japanese|thai|korean|vietnamese|filipino|malaysian|indonesian/i, "asian"],
  [/mediterranean|greek|turkish|lebanese|middle eastern|moroccan|israeli/i, "mediterranean"],
  [/american|southern|cajun|creole/i, "american"],
];

const readCuisine = (value: unknown) => {
  const text = asList(value).map(plain).join(" ");
  return CUISINES.find(([rule]) => rule.test(text))?.[1] ?? null;
};

const fromSite = (html: string): RecipeDraft | null => {
  for (const [, block] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const recipe = findRecipe(parseJson(block.replace(/^\s*(?:<!--|\/\/<!\[CDATA\[)|(?:-->|\/\/\]\]>)\s*$/g, "")));
    if (!recipe) continue;
    const prep = readMinutes(recipe.prepTime);
    const total = readMinutes(recipe.totalTime);
    const cook = readMinutes(recipe.cookTime) ?? (total != null && total > (prep ?? 0) ? total - (prep ?? 0) : null);
    return {
      name: plain(recipe.name).slice(0, 120) || null,
      cuisine: readCuisine(recipe.recipeCuisine),
      prep_minutes: prep,
      cook_minutes: cook,
      servings: readServings(recipe.recipeYield),
      ingredients: parseIngredients(asList(recipe.recipeIngredient ?? recipe.ingredients).map(plain)),
      notes: numberedSteps(readSteps(recipe.recipeInstructions)),
    };
  }
  return null;
};

// ─── Instagram and TikTok ─────────────────────────────────────────────────────

export const metaContent = (html: string, property: string) => {
  const tag = html.match(new RegExp(`<meta[^>]+(?:property|name)="${property}"[^>]*>`, "i"))?.[0];
  const content = tag?.match(/\bcontent="([^"]*)"/i)?.[1];
  return content == null ? null : decode(content);
};

// null means Instagram didn't show us the post; "" means it has no caption.
const instagramCaption = (html: string) => {
  const description = metaContent(html, "og:description");
  if (!description) return null;
  // 1,460 likes, 32 comments - someone on July 26, 2026: "The caption".
  return description.match(/^[^"“]{0,200}:\s*["“]([\s\S]*)["”]\.?\s*$/)?.[1] ?? "";
};

const tiktokCaption = (html: string) => {
  const block = html.match(/<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  let node = block ? parseJson(block) : null;
  for (const key of ["__DEFAULT_SCOPE__", "webapp.video-detail", "itemInfo", "itemStruct"]) {
    node = isObject(node) ? node[key] : null;
  }
  return isObject(node) && typeof node.desc === "string" ? node.desc : null;
};

const isOn = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

export const importRecipe = async (link: string): Promise<ImportResult> => {
  let page: { url: URL; html: string };
  try {
    page = await fetchPublicPage(link);
  } catch (err) {
    const refused = err instanceof PageStatusError && REFUSED.includes(err.status);
    const detail = err instanceof Error ? err.message : "unknown";
    return failed(refused ? "refused" : "unreachable", new URL(link).hostname, detail);
  }

  const host = page.url.hostname;
  const social = isOn(host, "instagram.com") ? instagramCaption : isOn(host, "tiktok.com") ? tiktokCaption : null;
  let recipe: RecipeDraft | null;
  if (social) {
    const caption = social(page.html);
    if (caption == null) return failed("refused", host, "no caption shown");
    recipe = recipeFromText(caption);
  } else {
    recipe = fromSite(page.html);
  }

  return recipe && (recipe.ingredients.length > 0 || recipe.notes)
    ? { ok: true, recipe }
    : failed("empty", host, recipe ? "nothing readable in it" : "no recipe data");
};
