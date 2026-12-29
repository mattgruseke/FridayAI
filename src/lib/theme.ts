// Dark mode and the accent color. Server-safe: the root layout imports the init
// script from here; the client hook is in src/hooks/useTheme.ts and the
// re-apply-on-every-page guard is src/components/ThemeSync.tsx.
//
// Where the choice lives: on the person's account (user_profiles.appearance,
// supabase/appearance.sql) so every device and the iPhone home-screen app agree,
// with a copy in this browser's storage for signed-out pages and the first paint.
import { siteConfig } from "@/config/site";

export const DARK_KEY = "darkMode";
export const ACCENT_KEY = "colorTheme";
const accents = siteConfig.accentThemes;

export type Appearance = { dark: boolean; accent: string };

export const DEFAULT_APPEARANCE: Appearance = { dark: siteConfig.defaultDarkMode, accent: accents[0].id };

// A stored value, or null if it isn't one we recognize.
export const parseAppearance = (value: unknown): Appearance | null => {
  if (!value || typeof value !== "object") return null;
  const { dark, accent } = value as Record<string, unknown>;
  if (typeof dark !== "boolean" || typeof accent !== "string") return null;
  if (!accents.some((t) => t.id === accent)) return null;
  return { dark, accent };
};

// ── Browser only ──

export const readSavedAppearance = (): Appearance => {
  try {
    const d = localStorage.getItem(DARK_KEY);
    const a = localStorage.getItem(ACCENT_KEY);
    return {
      dark: d === null ? DEFAULT_APPEARANCE.dark : d !== "false",
      accent: a && accents.some((t) => t.id === a) ? a : DEFAULT_APPEARANCE.accent,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
};

export const saveAppearanceLocally = ({ dark, accent }: Appearance) => {
  try {
    localStorage.setItem(DARK_KEY, String(dark));
    localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    // Storage unavailable (private mode etc.): it still applies for this visit.
  }
};

export const applyAppearance = ({ dark, accent }: Appearance) => {
  document.body.classList.toggle("dark-mode", dark);
  const hex = accents.find((t) => t.id === accent)?.hex ?? accents[0].hex;
  document.body.style.setProperty("--accent", hex);
};

// Runs inline before first paint (see src/app/layout.tsx) so the theme applies on
// every page, including the auth pages, without a flash. When the signed-in
// account has a saved choice it wins, and is copied to this browser's storage.
export const themeInitScript = (account?: unknown) => {
  const saved = parseAppearance(account);
  return `(function(){try{
var s=${JSON.stringify(saved)};
if(s){localStorage.setItem(${JSON.stringify(DARK_KEY)},String(s.dark));localStorage.setItem(${JSON.stringify(ACCENT_KEY)},s.accent);}
var d=localStorage.getItem(${JSON.stringify(DARK_KEY)});
var dark=s?s.dark:d===null?${siteConfig.defaultDarkMode}:d!=="false";
if(dark)document.body.classList.add("dark-mode");
var a=${JSON.stringify(Object.fromEntries(accents.map((t) => [t.id, t.hex])))};
var id=s?s.accent:localStorage.getItem(${JSON.stringify(ACCENT_KEY)});
if(id&&a[id])document.body.style.setProperty("--accent",a[id]);
}catch(e){}})();`;
};
