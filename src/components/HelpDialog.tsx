"use client";

// Help & support, opened from the bottom of the sidebar or the phone menu: What's new,
// Roadmap, Share feedback (the feedback window) and Contact support (an email).

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import FeedbackDialog from "./FeedbackDialog";
import Icon, { IconTile } from "./Icon";
import type { IconName } from "./Icon";
import "./HelpDialog.css";

const SUPPORT_EMAIL = "hello@meetfridayai.com";

type Row = { icon: IconName; tone: string; title: string; blurb: string };

const WHATS_NEW: Row = { icon: "zap", tone: "#E8B931", title: "What's new", blurb: "Catch up on the latest improvements" };
const ROADMAP: Row = { icon: "map", tone: "#6BAF5B", title: "Roadmap", blurb: "See what we're building next" };
const FEEDBACK: Row = { icon: "pencil", tone: "#5BB8D6", title: "Share feedback", blurb: "Tell us what to fix or build next" };
const CONTACT: Row = { icon: "message", tone: "#9B6BE0", title: "Contact support", blurb: "Email us. A real person writes back" };

const RowBody = ({ row }: { row: Row }) => (
  <>
    <IconTile name={row.icon} tone={row.tone} size={20} />
    <span className="help-row-text">
      <span className="help-row-title">{row.title}</span>
      <span className="help-row-blurb">{row.blurb}</span>
    </span>
    <span className="help-row-arrow">
      <Icon name="arrowRight" size={18} />
    </span>
  </>
);

export default function HelpDialog({ onClose }: { onClose: () => void }) {
  const [feedback, setFeedback] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Drawn at the end of the page, so nothing on it (the sticky sidebar or header) can
  // sit on top of it.
  if (feedback) return createPortal(<FeedbackDialog onClose={onClose} />, document.body);

  return createPortal(
    <div className="fb-overlay" onMouseDown={onClose}>
      <div
        className="help-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="help-head">
          <h2 id="help-title" className="help-title">
            Help &amp; support
          </h2>
          <button type="button" className="help-close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={20} />
          </button>
        </div>
        <Link href="/whats-new" className="help-row" onClick={onClose}>
          <RowBody row={WHATS_NEW} />
        </Link>
        <Link href="/roadmap" className="help-row" onClick={onClose}>
          <RowBody row={ROADMAP} />
        </Link>
        <button type="button" className="help-row" onClick={() => setFeedback(true)}>
          <RowBody row={FEEDBACK} />
        </button>
        <a className="help-row" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Friday support")}`} onClick={onClose}>
          <RowBody row={CONTACT} />
        </a>
      </div>
    </div>,
    document.body
  );
}
