"use client";

import { useEffect, useState } from "react";
import type { NavGroup } from "@/config/site";

// Which sidebar sections (House, Lists...) are open. Shared by the desktop sidebar and
// the phone menu. A section you haven't touched starts open only if you're on one of its
// pages; once you open or close one, that's remembered on this device.

const KEY = "friday.nav.open";

export const isActivePath = (pathname: string, href: string) =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

export function useNavGroups(pathname: string) {
  const [saved, setSaved] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (value && typeof value === "object") setSaved(value);
    } catch {
      // ignore: sections just use their defaults
    }
  }, []);

  const isOpen = (group: NavGroup) => {
    if (!group.label) return true;
    return saved[group.label] ?? group.items.some((item) => isActivePath(pathname, item.href));
  };

  const toggle = (group: NavGroup) => {
    if (!group.label) return;
    const next = { ...saved, [group.label]: !isOpen(group) };
    setSaved(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage unavailable: still toggles for this visit
    }
  };

  return { isOpen, toggle };
}
