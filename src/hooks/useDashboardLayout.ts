"use client";

import { useEffect, useRef, useState } from "react";
import api from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { DEFAULT_LAYOUT, normalizeLayout } from "@/config/dashboard";
import type { DashboardLayout } from "@/config/dashboard";

// Your Dashboard layout: saved on your profile, so it follows you between phone and
// computer (each partner has their own), and on this device too in case the profile
// can't save it.

const KEY = "friday.dashboard";

export function useDashboardLayout() {
  const { userProfile } = useAuth();
  const [layout, setLayoutState] = useState<DashboardLayout>(DEFAULT_LAYOUT);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let fromDevice: unknown = null;
    try {
      fromDevice = JSON.parse(localStorage.getItem(KEY) ?? "null");
    } catch {
      // ignore
    }
    setLayoutState(normalizeLayout(userProfile?.dashboard ?? fromDevice));
    // Only on first load: after that, this page's own changes are the latest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Applies at once; saves a moment later, so dragging several rows is one save.
  const setLayout = (next: DashboardLayout) => {
    setLayoutState(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api.profile.update({ dashboard: next }).catch(() => {});
    }, 600);
  };

  return { layout, setLayout };
}
