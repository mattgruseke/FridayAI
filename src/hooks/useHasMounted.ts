"use client";

import { useEffect, useState } from "react";

// False on the server and the browser's first render, then true. Use it for anything
// that depends on the browser's clock or time zone (today's date, "Good morning"), so
// the server's page and the browser's page match. A mismatch makes React redraw the
// whole page, which used to knock dark mode off.
export function useHasMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
