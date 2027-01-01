// Turns recipe text into a meal's ingredients and steps, by plain rules: no AI. Sites
// hand over tidy ingredient lines; captions from Instagram and TikTok are free text, so
// those are a best effort that gets checked in the form before saving.

import type { MealIngredient, RecipeDraft } from "@/api/client";
import type { IngredientGroup } from "./meals";

const MAX_INGREDIENTS = 100;
const MAX_NAME = 120;
const MAX_QUANTITY = 60;
const MAX_NOTES = 10000;

// ─── Ingredient groups ───────────────────────────────────────────────────────

const words = (list: string) => new RegExp(`\\b(?:${list})(?:e?s)?\\b`, "i");

// First match wins, so "chicken broth" and "garlic powder" come before chicken and garlic.
const GROUP_RULES: [RegExp, IngredientGroup][] = [
  [words("broth|stock|bouillon|stock cube|cream of \\w+|coconut (?:milk|cream)|(?:peanut|almond|cashew) butter|egg noodle|rice noodle|(?:tomato|curry|chil[il]i?) paste|tomato (?:sauce|puree|passata)|passata|marinara|pasta sauce|salsa|tortilla|(?:crushed|canned|tinned|diced|rotel|sun-?dried) tomatoe?|(?:black|kidney|pinto|white|cannellini|butter|refried|baked) bean|chickpea|ice cream cone"), "grocery"],
  [/\b(?:gravy|stuffing|dressing)\b/i, "grocery"],
  [/\bcanned\b/i, "grocery"],
  [/\bcrushed red pepper\b|\b(?:fennel|cumin|coriander|mustard|celery|caraway) seeds?\b/i, "spices"],
  [/\b(?:garlic|onion|chil[il]i?|mustard|curry|cumin|tur?meric|ginger|cayenne|paprika|coriander)\s+(?:powder|salt|granules)\b/i, "spices"],
  [/\b(?:ground|dried|dry)\s+(?:\w+\s+)?(?:ginger|cumin|coriander|cinnamon|cloves|nutmeg|allspice|mustard|oregano|basil|thyme|parsley|rosemary|sage|dill|turmeric|cardamom|herbs)\b/i, "spices"],
  [/\b(?:black|white|cayenne|ground|cracked|lemon|sichuan)\s+pepper\b|\bpeppercorns?\b|\bsalt\b(?!ed)|\b(?:red pepper|chil[il]i?) flakes\b/i, "spices"],
  [words("vinegar|oil|flour|sugar|corn ?starch|(?:potato|tapioca) starch|cornflour|baking (?:powder|soda)|yeast|honey|maple syrup|date syrup|molasses|vanilla|(?:soy|fish|oyster|hoisin|worcestershire|hot|teriyaki) sauce|sriracha|tamari|ketchup|mustard|mayo|mayonnaise|cocoa powder|cooking spray|sesame seed|water"), "pantry"],
  [/\bsauce\b/i, "grocery"],
  [/\b(?:lemon|lime|orange) (?:juice|zest)\b|\b(?:juice|zest)\b.*\b(?:lemons?|limes?|oranges?)\b/i, "produce"],
  [words("bell pepper|jalape[nñ]o|eggplant|butternut|butter lettuce|green bean|snap pea|sweet potatoe?|cherry tomatoe?|green onion|spring onion"), "produce"],
  [words("paprika|cumin|oregano|cinnamon|nutmeg|tur?meric|cayenne|garam masala|allspice|cardamom|coriander seed|bay lea(?:f|ve)|seasoning|italian herb|mixed herb|spice mix|adobo|saffron|old bay|msg"), "spices"],
  [words("chicken|beef|pork|turkey|lamb|veal|duck|bacon|pancetta|prosciutto|ham|sausage|chorizo|salami|pepperoni|steak|brisket|mince|meatball|short rib|chuck|sirloin|salmon|tuna|cod|tilapia|halibut|fish|shrimp|prawn|scallop|crab|lobster|mussel|clam|anchov(?:y|ie)"), "meat"],
  [words("milk|buttermilk|butter|ghee|cream|half-and-half|half and half|cheese|cheddar|mozzarella|parmesan|parmigiano|parmigiano-reggiano|pecorino|feta|ricotta|provolone|gruyere|gouda|brie|halloumi|paneer|mascarpone|yogh?urt|egg|egg yolk|egg white"), "dairy"],
  [words("onion|shallot|scallion|leek|chive|garlic|ginger|tomatoe?|potatoe?|carrot|celery|cucumber|lettuce|spinach|kale|arugula|rocket|cabbage|broccoli|broccolini|cauliflower|zucchini|courgette|squash|pumpkin|mushroom|asparagu|pea|corn|avocado|pepper|chil[il]i?|lemon|lime|orange|apple|banana|berr(?:y|ie)|strawberr(?:y|ie)|blueberr(?:y|ie)|raspberr(?:y|ie)|mango|pineapple|peach|pear|grape|basil|parsley|cilantro|coriander|mint|dill|thyme|rosemary|sage|lemongras|bok choy|radish|beet|fennel|salad|sprout"), "produce"],
];

const findGroup = (text: string) => GROUP_RULES.find(([rule]) => rule.test(text))?.[1];

// What's in brackets is a side note: "chicken breast (season with salt)" is still meat.
export const guessGroup = (name: string): IngredientGroup =>
  findGroup(name.replace(/\([^)]*\)?/g, " ")) ?? findGroup(name) ?? "grocery";

// ─── One ingredient line ──────────────────────────────────────────────────────

const FRACTION = "[½⅓⅔¼¾⅕⅛⅜⅝⅞]";
const NUMBER = `(?:\\d+\\s*${FRACTION}|${FRACTION}|\\d+\\s+\\d+\\s*[/⁄]\\s*\\d+|\\d+\\s*[/⁄]\\s*\\d+|\\d+(?:[.,]\\d+)?)`;
const AMOUNT = `${NUMBER}(?:\\s*(?:-|–|—|to|or)\\s*${NUMBER})?`;
const UNIT =
  "(?:tablespoons?|tbsps?|tbs|teaspoons?|tsps?|cups?|c|fluid ounces?|fl\\.? ?oz|ounces?|oz|pounds?|lbs?|kilograms?|kgs?|grams?|gr?|millilit(?:er|re)s?|ml|lit(?:er|re)s?|l|quarts?|qts?|pints?|cloves?(?!\\s*$)|cans?|tins?|jars?|packages?|packets?|packs?|pkgs?|boxe?s?|bags?|bottles?|sticks?|slices?|heads?|bunche?s?|stalks?|sprigs?|pinche?s?|dashe?s?|handfuls?|splashe?s?|knobs?|inch(?:es)?)";
const SIZE = `(?:\\(?\\s*${NUMBER}[\\s-]?(?:fluid ounces?|ounces?|oz|grams?|g|ml|pounds?|lbs?|inch)\\.?\\s*\\)?)`;
const WORD_AMOUNT =
  "(?:(?:an?|one|two|three|half an?)\\s+)?(?:(?:small|large|big|good|generous)\\s+)?(?:handfuls?|pinche?s?|dashe?s?|splashe?s?|drizzles?|knobs?|bunch|sprigs?)";

const LEADING = new RegExp(
  `^((?:about\\s+|approx\\.?\\s+|~\\s*)?${AMOUNT}(?:\\s*${SIZE}(?![a-z]))?(?:\\s*(?:heaping|heaped|level|large|small)?\\s*${UNIT}\\.?(?![a-z'’-]))?(?:\\s*${SIZE}(?![a-z]))?(?:\\s+(?:cans?|jars?|packages?|packs?|packets?|boxe?s?|bags?|bottles?)(?![a-z]))?)(?![\\d%°])\\s*(.*)$`,
  "i"
);
const SECOND_AMOUNT = new RegExp(`^((?:/|\\+|plus|minus)\\s*${AMOUNT}\\s*${UNIT}\\.?(?![a-z]))\\s+(.*[a-z].*)$`, "i");
const WORDED = new RegExp(`^(${WORD_AMOUNT})\\s+(?:of\\s+)?(.+)$`, "i");
const TRAILING = new RegExp(`^(.+?)\\s*(?:\\s[-–—]|:)\\s*(${AMOUNT}(?:\\s*${UNIT}\\.?(?![a-z]))?(?:\\s+[a-z]+){0,3})$`, "i");

const NICE_DECIMALS: [number, string][] = [
  [0.125, "1/8"],
  [0.25, "1/4"],
  [0.333, "1/3"],
  [0.5, "1/2"],
  [0.667, "2/3"],
  [0.75, "3/4"],
];

// "0.333333 cup" → "1/3 cup", "1.5 cups" → "1 1/2 cups"; "1.3 lbs" stays as it is.
const tidyAmount = (amount: string) =>
  amount
    .replace(/(?<![\d/.,])(\d+)\.(\d+)(?![\d/])/g, (whole, int: string, decimals: string) => {
      const nice = NICE_DECIMALS.find(([value]) => Math.abs(Number(`0.${decimals}`) - value) < 0.006);
      if (!nice) return decimals.length > 2 ? String(Math.round(Number(whole) * 100) / 100) : whole;
      return int === "0" ? nice[1] : `${int} ${nice[1]}`;
    })
    // Short units, as in the starter meals: the amount box is narrow on a phone.
    .replace(/\btablespoons?\b/gi, "tbsp")
    .replace(/\bteaspoons?\b/gi, "tsp")
    .replace(/\bounces?\b/gi, "oz")
    .replace(/\bpounds?\b/gi, "lb")
    .replace(/\s+/g, " ")
    .trim();

const stripBullet = (line: string) =>
  line.replace(/^(?:[\s*•·▪◦‣●○▢□☐✔✓☑➡→>_-]|\p{Extended_Pictographic}|\uFE0F|\u200D)+/u, "").trim();

// Cut at a word, so a long line doesn't end halfway through one.
const clip = (value: string, max: number) =>
  value.length <= max ? value : value.slice(0, max + 1).replace(/\s+\S*$/, "").slice(0, max).trim();

// "1 1/2 cups flour, sifted" → 1 1/2 cups · flour, sifted
export const parseIngredient = (raw: string): MealIngredient | null => {
  const line = stripBullet(raw)
    .replace(/\(\s*[$£€]\s?[\d.]+\s*\)|,\s*[$£€]\s?[\d.]+(?=\s*\))/g, "") // what it cost the author
    .replace(/\(\s*(?:,\s*)?/g, "(")
    .replace(/\(?\(\s*(?:see )?notes?\s*\d*\s*\)\)?/gi, "")
    .replace(/\(\(([^()]*)\)\)/g, "($1)")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.)])/g, "$1")
    .trim();
  if (!line) return null;

  let quantity = "";
  let name = line;
  const lead = line.match(LEADING);
  const worded = line.match(WORDED);
  const trail = line.match(TRAILING);
  if (lead && /[a-z]/i.test(lead[2])) {
    [, quantity, name] = lead;
    // "1.5 lb / 750 g chicken", "2 tbsp + 1 tsp seasoning": the second amount is part of it.
    const more = name.match(SECOND_AMOUNT);
    if (more) {
      quantity = `${quantity} ${more[1]}`;
      name = more[2];
    }
  }
  else if (worded) [, quantity, name] = worded;
  else if (trail) [, name, quantity] = trail;

  name = name
    .replace(/^(?:of|an?|x)\s+/i, "")
    .replace(/^[\s,.:;–—-]+|[\s,.:;–—-]+$/g, "")
    .trim();
  if (!/[a-z]/i.test(name)) return null;
  if (name.split("(").length > name.split(")").length) name += ")";
  name = clip(name.charAt(0).toUpperCase() + name.slice(1), MAX_NAME);
  return { name, quantity: clip(tidyAmount(quantity), MAX_QUANTITY) || null, group: guessGroup(name) };
};

export const parseIngredients = (lines: string[]) =>
  lines
    .map(parseIngredient)
    .filter((i): i is MealIngredient => i !== null)
    .slice(0, MAX_INGREDIENTS);

export const numberedSteps = (steps: string[]) => {
  const text = steps.map((step, i) => `${i + 1}. ${step}`).join("\n");
  return text ? clipNotes(text) : null;
};

// Line breaks matter here, so cut at the last whole line that fits.
const clipNotes = (text: string) =>
  text.length <= MAX_NOTES ? text : text.slice(0, MAX_NOTES).replace(/\n[^\n]*$/, "");

// ─── Captions ─────────────────────────────────────────────────────────────────

const INGREDIENT_HEADING = /^(?:the\s+)?(?:(?:recipe\s+)?ingredients?(?:\s+list)?|what\s+you(?:['’]?ll|\s+will)?\s+need|(?:all\s+)?you(?:['’]?ll|\s+will)?\s+need|shopping\s+list)(?:\b|(?=\d))/i;
const STEP_HEADING = /^(?:the\s+)?(?:(?:cooking\s+)?(?:instructions?|directions?|method|steps|preparation)|how\s+to(?:\s+(?:make|cook|prepare)(?:\s+it)?)?|what\s+to\s+do)\s*(?:[:\-–—]|$)/i;
const COOKING_VERB =
  /^(?:preheat|heat|cook|bake|boil|simmer|fry|air\s?fry|stir|saut[eé]|sear|roast|grill|mix|whisk|combine|blend|add|pour|place|put|cut|slice|dice|chop|season|marinate|coat|toss|layer|cover|remove|transfer|drain|serve|top|garnish|sprinkle|spread|brush|drizzle|start|begin|in\s+an?|using|once|when|then|next|let|set|bring|melt|shred|assemble|finish|repeat|make|take|turn|reduce|return|fold|knead|roll|arrange|refrigerate|chill|wash|peel|prepare|line|grease)\b/i;
const JUNK =
  /\b(?:follow\s+(?:me|for|us|along|@)|save\s+(?:this|it|for)|comment\s+["“\w]|link\s+in|in\s+(?:my\s+)?bio|subscribe|tag\s+(?:a|your|someone)|share\s+(?:this|with)|dm\s+me|full\s+recipe|discount|cookbook|check\s+out|enjoy\b.{0,20}$)/i;
const NOT_FOOD = /^\W*\d[\d.,]*\s*(?:k?cals?|calories|(?:g\s+)?(?:protein|carbs?|fat|fib(?:er|re))|g\s+(?:protein|carbs?|fat)|min(?:ute)?s?|hours?|hrs?|servings?|people|million|followers|views|likes|ingredients?|minute|%|x\b)/i;
const STARTS_WITH_AMOUNT = new RegExp(`^(?:${AMOUNT}|${WORD_AMOUNT}\\s)`, "i");
const NUMBERED = /^(?:step\s*)?\d{1,2}\s*(?:[.):]|️?⃣)\s*(?=\D)/i;

// Bits of a web page that come along when someone copies a recipe off it.
const PAGE_BITS =
  /^(?:[\d/½.]+\s*x\s*)+$|^(?:cook mode|prevent (?:your )?screen|original recipe|us customary|metric|units?\b|scale\b|print|save|rate|jump to|add photo|photo|advertisement|dotdash|deselect|keep screen|local offers|oops|this recipe was developed|the ingredient list now|note that not all|step\s*\d+$)|food studios|\bphoto by\b|^[\w. ]+ \/ [\w. ]+$/i;
const AFTER_RECIPE = /^(?:(?:recipe\s+|cook['’]?s\s+)?(?:notes?|tips?)|nutrition(?:al)?(?:\s+(?:facts|info(?:rmation)?))?|reviews?|comments?|video|equipment|i made it|did you make)\b.{0,40}$/i;

const stripTags = (text: string) => text.replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, "$1");

// Some people write "Butter - 2 tbsp" instead of "2 tbsp butter". On one long line, mixing
// the two up would hand each amount to the next ingredient along.
const AMOUNT_LAST = new RegExp(`(\\s-\\s*${NUMBER}[^A-Z\\n]*?)\\s+(?=[A-Z])`, "g");
const putsAmountsLast = (text: string) =>
  new RegExp(`\\bingredients\\s*[:\\-–]?\\s+[A-Za-z][A-Za-z ]{2,40}\\s-\\s*${NUMBER}`, "i").test(text);

// TikTok hands captions over as one long line. Put the breaks back where a heading,
// bullet or numbered step clearly starts.
const restoreLines = (text: string, amountsLast: boolean) =>
  (amountsLast ? text.replace(AMOUNT_LAST, "$1\n") : text.replace(/\s+-\s+(?=\d|½|¼|¾|⅓|⅔)/g, "\n- "))
    .replace(/(?<!\b(?:the|The))\s+(?=(?:Garnish|Toppings?|Sauce|Marinade|Dressing|Optional)\s*:)/g, "\n")
    .replace(/\s+(?=(?:INGREDIENTS?|Ingredients?|INSTRUCTIONS?|Instructions?|DIRECTIONS?|Directions?|METHOD|Method|STEPS|Steps|What you(?:['’]?ll)? need|(?:All )?[Yy]ou(?:['’]?ll)? need)\s*[:\-–*•])/g, "\n")
    .replace(/\s+(?=(?:For the|To make the)\s+[\w ]{2,25}:)/g, "\n")
    .replace(/((?:For the|To make the)\s+[\w ]{2,25}:)\s+/g, "$1\n")
    .replace(/((?:^|\n)\s*(?:ingredients?|instructions?|directions?|method|steps)\s*[:\-–])\s+/gi, "$1\n")
    .replace(/\s+[*•·▪]\s*(?=\S)/g, "\n* ")
    .replace(/\s+(?=\d{1,2}[.)]\s+[A-Z])/g, "\n");

const RUN_ON_AMOUNT = new RegExp(
  `(?<=[a-z)!]\\s*)(?<!\\b(?:of|or|to|into|about|a|an|plus|and|x|for|at|by|in|the|under|over))\\s+(?=(?:${NUMBER}\\s*(?:${UNIT}(?![a-z])|[a-z])|(?:Pinch|Handful|Dash|Splash|Juice)\\s))(?!\\d+[\\d\\s/]*-?\\s?inch)`,
  "g"
);
const RUN_ON_VERB = /(?<=[a-z)])\s+(?=(?:In an?|Preheat|Cover|Bake|Mix|Cook|Combine|Season|Add|Serve|Heat|Cut|Place|View|Follow|Check|Get)\s+[a-z\d])/g;

// Inside the ingredient part of a one-line caption, "1 egg 2 cups flour" is two things.
const splitRunOn = (line: string, amountsLast: boolean) =>
  (amountsLast
    ? line
    : line.replace(/\s+-\s+(?=[A-Z\d])/g, "\n").replace(RUN_ON_VERB, "\n").replace(RUN_ON_AMOUNT, "\n")
  ).split("\n");

const splitSentences = (line: string) => line.split(/(?<=[.!])\s+(?=[A-Z])/);

const captionName = (text: string) => {
  const first = text
    .split("\n")
    .map((line) => stripBullet(line).replace(/^recipe\s*:?\s*/i, ""))
    .find((line) => /[a-z]/i.test(line) && !INGREDIENT_HEADING.test(line) && !STEP_HEADING.test(line) && !NUMBERED.test(line));
  if (!first) return null;
  const name = first
    .split(/\p{Extended_Pictographic}|(?<=[a-z)])[.!?](?:\s|$)|\s[-–—|]\s/u)[0]
    .replace(/(?<=\w\s)Recipe\s+(?=[A-Z]).*$/, "")
    .replace(/\b(?:full\s+)?recipe\s+(?:below|👇|⬇).*$/i, "")
    .replace(/[\s:,!.*-]+$/, "")
    .trim();
  return name ? clip(name, MAX_NAME) : null;
};

export type CaptionRecipe = {
  name: string | null;
  servings: number | null;
  ingredients: MealIngredient[];
  steps: string[];
};

// "Prep Time: 1 hr 10 mins" → 70. On a copied page the label and the time are often on
// separate lines.
const minutesIn = (text: string, label: string) => {
  const match = text.match(
    new RegExp(`\\b${label}(?:\\s+time)?\\s*:?\\s*(?:(\\d{1,2})\\s*h(?:ou)?rs?\\.?)?\\s*(?:(\\d{1,3})\\s*min)?`, "i")
  );
  const minutes = Number(match?.[1] ?? 0) * 60 + Number(match?.[2] ?? 0);
  return minutes > 0 && minutes <= 2880 ? minutes : null;
};

const servingsIn = (text: string) => {
  const match =
    text.match(/\b(?:serves|servings?|makes|feeds|yields?)\s*:?\s*(?:about\s+)?(\d{1,2})(?!\s*(?:g|oz|ml|cups?|cals?|min)\b)/i) ??
    text.match(/\b(\d{1,2})\s+servings?\b/i);
  const count = match ? Number(match[1]) : 0;
  return count >= 1 && count <= 100 ? count : null;
};

// `pasted` is text someone copied off a recipe page: it brings bits of the page with it,
// and may be only the ingredients, with no heading.
export const parseCaption = (caption: string, pasted = false): CaptionRecipe => {
  const text = stripTags(caption.replace(/\r\n?/g, "\n").replace(/https?:\/\/\S+/g, " ")).replace(/[ \t\u00a0]+/g, " ").trim();
  const flat = text.length > 80 && (text.match(/\n/g)?.length ?? 0) < 2;
  const amountsLast = flat && putsAmountsLast(text);
  const lines = (flat ? restoreLines(text, amountsLast) : text).split("\n");

  const labelsInCaps = pasted && (text.match(/\p{Ll}/gu)?.length ?? 0) > text.length / 2;

  const listed: string[] = [];
  const loose: string[] = []; // amounts seen before any "Ingredients" heading
  const steps: string[] = [];
  let part: "intro" | "ingredients" | "steps" = "intro";

  const addStep = (line: string) => {
    const step = line.replace(NUMBERED, "").trim();
    if (/[a-z]/i.test(step) && !(JUNK.test(step) && step.length < 160)) steps.push(step.charAt(0).toUpperCase() + step.slice(1));
  };

  const readIngredient = (line: string, bulleted: boolean) => {
    if (NOT_FOOD.test(line) || JUNK.test(line)) return;
    // A label for part of the dish: "For the sauce:", "Garnish: fresh dill"
    const label = line.match(/^([^:\d]{2,40}):\s*(.*)$/);
    if (label) {
      if (!label[2]) return;
      if (!new RegExp(`^${AMOUNT}`).test(label[2])) line = label[2];
    }
    const hasAmount = STARTS_WITH_AMOUNT.test(line);
    if (!hasAmount && !bulleted && (COOKING_VERB.test(line) || line.length > 70)) {
      part = "steps";
      return addStep(line);
    }
    listed.push(line);
  };

  for (const rawLine of lines) {
    const bulleted = /^\s*[*•·▪◦●✔✓☑-]/.test(rawLine);
    const numbered = NUMBERED.test(rawLine.trim());
    const line = numbered ? rawLine.trim() : stripBullet(rawLine);
    if (!/[\p{L}]/u.test(line)) continue;
    if (pasted && AFTER_RECIPE.test(line) && part === "steps") break;
    if (pasted && PAGE_BITS.test(line)) continue;
    // "MARINADE" is a label for part of the dish, unless everything's in capitals.
    if (labelsInCaps && part === "ingredients" && !/[\p{Ll}\d]/u.test(line) && !STEP_HEADING.test(line)) continue;
    if (pasted && part === "intro" && loose.length >= 2) part = "ingredients";

    if (INGREDIENT_HEADING.test(line) && (line.length < 60 || /^[^.]{0,40}[:\-–]/.test(line))) {
      part = "ingredients";
      // Numbers above the heading on a copied page are ratings and the like.
      if (pasted) loose.length = 0;
      // "You need: chicken, potatoes and carrots" lists them right there.
      const rest = line.match(/[:\-–]\s*(.+)$/)?.[1];
      if (!rest || /\b(?:makes|serves|servings)\b/i.test(rest)) continue;
      if (STARTS_WITH_AMOUNT.test(rest)) splitRunOn(rest, amountsLast).forEach((piece) => readIngredient(piece.trim(), false));
      else if (rest.includes(",")) {
        listed.push(...rest.split(/[.!]/)[0].split(/,\s*(?:and\s+)?|\s+and\s+/).filter((piece) => piece.trim()));
      }
      continue;
    }
    if (STEP_HEADING.test(line)) {
      part = "steps";
      const rest = line.match(/[:\-–—]\s*(.+)$/)?.[1];
      if (rest) splitSentences(rest).forEach(addStep);
      continue;
    }
    if (numbered && !(part === "ingredients" && steps.length === 0 && STARTS_WITH_AMOUNT.test(line.replace(NUMBERED, "")))) {
      part = "steps";
      addStep(line);
      continue;
    }

    if (part === "steps") {
      if (flat) splitSentences(line).forEach(addStep);
      else addStep(line);
    } else if (part === "ingredients") {
      for (const piece of flat ? splitRunOn(line, amountsLast) : [line]) {
        // Once a piece turns out to be a step, what follows it is steps too.
        if ((part as string) === "steps") splitSentences(piece).forEach(addStep);
        else readIngredient(piece.trim().replace(NUMBERED, ""), bulleted);
      }
    } else if (/^(?:for|to make) the\s.{2,30}:$/i.test(line)) {
      part = "ingredients";
    } else if (STARTS_WITH_AMOUNT.test(line) && !NOT_FOOD.test(line) && (flat || line.length <= 90)) {
      const [item, ...rest] = flat ? splitRunOn(line, amountsLast) : [line];
      if (item.length <= 90) loose.push(item);
      if (rest.length > 0 && loose.length >= 3) {
        part = "steps";
        splitSentences(rest.join(" ")).forEach(addStep);
      }
    } else if (loose.length >= 3 && COOKING_VERB.test(line)) {
      part = "steps";
      addStep(line);
    }
  }

  // A stray line starting with a number isn't a recipe; a few of them are.
  const found = listed.length > 0 ? [...loose, ...listed] : loose.length >= 3 ? loose : [];
  // Only directions, with no heading or numbers to go by.
  if (pasted && found.length === 0 && steps.length === 0) {
    lines.map(stripBullet).filter((line) => COOKING_VERB.test(line)).forEach(addStep);
  }
  // Pasted text may start straight in on the ingredients, and "1 lb beef" isn't a name.
  const start = lines.findIndex(
    (line) => INGREDIENT_HEADING.test(stripBullet(line)) || STEP_HEADING.test(stripBullet(line)) || STARTS_WITH_AMOUNT.test(stripBullet(line))
  );
  const nameLines = pasted ? lines.slice(0, Math.max(start, 0)).filter((line) => !PAGE_BITS.test(stripBullet(line))) : lines;
  return {
    name: captionName(nameLines.join("\n")),
    servings: servingsIn(text),
    ingredients: parseIngredients(found),
    steps,
  };
};

export const recipeFromText = (text: string, pasted = false): RecipeDraft => {
  const { name, servings, ingredients, steps } = parseCaption(text, pasted);
  const prep = minutesIn(text, "prep");
  const total = minutesIn(text, "total");
  const cook = minutesIn(text, "cook(?:ing)?") ?? (total != null && total > (prep ?? 0) ? total - (prep ?? 0) : null);
  return {
    name,
    cuisine: null,
    prep_minutes: prep,
    cook_minutes: cook,
    servings,
    ingredients,
    notes: numberedSteps(steps),
  };
};

// ─── Names from links ─────────────────────────────────────────────────────────

const SMALL_WORDS = ["a", "an", "and", "the", "of", "in", "on", "with", "for", "to", "or"];
const NOT_A_NAME = ["recipe", "recipes", "print", "amp", "index", "reel", "reels", "video", "watch", "food", "blog"];

// ".../recipe/23600/worlds-best-lasagna/" → "Worlds Best Lasagna". null when the address
// is only codes and numbers, as on Instagram.
export const nameFromLink = (link: string) => {
  let parts: string[];
  try {
    parts = decodeURIComponent(new URL(link).pathname).split("/").filter(Boolean).reverse();
  } catch {
    return null;
  }
  for (const part of parts) {
    const words = part
      .toLowerCase()
      .replace(/\.(?:html?|php|aspx?)$/, "")
      .replace(/^(?:\d+[-_])+|(?:[-_]\d+)+$/g, "")
      .replace(/[-_]recipes?$/, "")
      .split(/[-_\s]+/)
      .filter(Boolean);
    const readable = words.every((w) => /^(?:\p{L}+|\d{1,3})$/u.test(w)) && words.some((w) => /^\p{L}{4,}$/u.test(w));
    if (!readable || (words.length === 1 && NOT_A_NAME.includes(words[0]))) continue;
    // A lone word further back is a section of the site, like /dinner/.
    if (words.length === 1 && part !== parts[0]) continue;
    const name = words
      .map((w, i) => (i > 0 && SMALL_WORDS.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" ");
    return clip(name, MAX_NAME);
  }
  return null;
};

// The link is the surer guide, since copied text can start with anything. But when the
// two agree, the text has the proper spelling: "World's Best Lasagna".
export const pastedName = (fromText: string | null, link: string | null | undefined) => {
  const fromLink = link ? nameFromLink(link) : null;
  const letters = (name: string) => name.toLowerCase().replace(/[^\p{L}\d]/gu, "").replace(/recipe$/, "");
  return fromText && (!fromLink || letters(fromText) === letters(fromLink)) ? fromText : fromLink;
};
