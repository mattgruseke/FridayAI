"use client";

import { useEffect, useState } from "react";
import { siteConfig } from "@/config/site";
import api from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { applyAppearance, DEFAULT_APPEARANCE, readSavedAppearance, saveAppearanceLocally } from "@/lib/theme";
import type { Appearance } from "@/lib/theme";

const accents = siteConfig.accentThemes;

// Profile → Appearance. A change applies at once, is kept in this browser, and is
// saved to the account so every page and device uses it (src/lib/theme.ts).
export function useTheme() {
  const { user } = useAuth();
  const [appearance, setAppearance] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [saveFailed, setSaveFailed] = useState(false);

  // What's applied right now, after hydration.
  useEffect(() => {
    setAppearance(readSavedAppearance());
  }, []);

  const change = (next: Appearance) => {
    setAppearance(next);
    applyAppearance(next);
    saveAppearanceLocally(next);
    if (!user) return;
    api.profile
      .update({ appearance: next })
      .then(() => setSaveFailed(false))
      .catch(() => setSaveFailed(true));
  };

  const setDarkMode = (dark: boolean) => change({ ...appearance, dark });

  const setAccent = (accent: string) => {
    if (accents.some((t) => t.id === accent)) change({ ...appearance, accent });
  };

  return { darkMode: appearance.dark, setDarkMode, accent: appearance.accent, setAccent, accents, saveFailed };
}
