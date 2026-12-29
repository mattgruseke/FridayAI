"use client";

// Puts dark mode and the accent color back on every page change. The before-paint
// script in src/lib/theme.ts sets them, but React doesn't know about them: if a page
// is ever redrawn from scratch in the browser (a server/browser mismatch does that),
// they're stripped off <body> and the page turns light. This restores them.

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { applyAppearance, readSavedAppearance } from "@/lib/theme";

export default function ThemeSync() {
  const pathname = usePathname();

  useEffect(() => {
    applyAppearance(readSavedAppearance());
  }, [pathname]);

  return null;
}
