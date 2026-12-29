"use client";

// "What this page is for": a short note at the top of a page (text in
// src/config/pageGuides.ts). It's open on the first visit; once closed it folds down
// to a small link that opens it again. Closed or open is remembered per page, on
// this device.

import { useEffect, useState } from "react";
import { PAGE_GUIDES } from "@/config/pageGuides";
import type { PageGuideId } from "@/config/pageGuides";
import Icon from "./Icon";
import "./PageGuide.css";

const keyFor = (id: PageGuideId) => `friday:guide:${id}`;

export default function PageGuide({ id, flush = false }: { id: PageGuideId; flush?: boolean }) {
  // null until localStorage is read, so the server and first render agree.
  const [open, setOpen] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      setOpen(localStorage.getItem(keyFor(id)) !== "closed");
    } catch {
      setOpen(true);
    }
  }, [id]);

  const set = (next: boolean) => {
    setOpen(next);
    try {
      if (next) localStorage.removeItem(keyFor(id));
      else localStorage.setItem(keyFor(id), "closed");
    } catch {
      // Private browsing: it just won't be remembered.
    }
  };

  if (open === null) return null;
  const guide = PAGE_GUIDES[id];
  const className = `page-guide${flush ? " page-guide--flush" : ""}`;

  if (!open) {
    return (
      <div className={className}>
        <button type="button" className="page-guide-reopen" onClick={() => set(true)}>
          <Icon name="info" size={14} />
          What&apos;s this page for?
        </button>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="page-guide-card" role="note">
        <Icon name="info" size={16} />
        <p className="page-guide-text">
          <strong>{guide.lead}</strong> {guide.body}
        </p>
        <button type="button" className="page-guide-close" onClick={() => set(false)} aria-label="Hide this note">
          <Icon name="close" size={14} />
        </button>
      </div>
    </div>
  );
}
