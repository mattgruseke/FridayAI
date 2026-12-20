"use client";

import type { Ownership } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import "./Lock.css";

// The lock: everything in a household is shared unless whoever added it locks it.
// The database enforces it (supabase/private-items.sql); this is just the button.

const LockIcon = ({ locked, size = 14 }: { locked: boolean; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1.5" />
    {locked ? <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /> : <path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.7" />}
  </svg>
);

// Only the person who added something can lock or unlock it. Rows from local mode
// or from before households have no user_id: they're yours.
export const useCanLock = () => {
  const { user } = useAuth();
  return (row: Ownership) => !row.user_id || row.user_id === user?.id;
};

export const LockButton = ({
  locked,
  onToggle,
  disabled,
  withLabel,
}: {
  locked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  withLabel?: boolean;
}) => (
  <button
    type="button"
    className={`lock-button${locked ? " lock-button--on" : ""}${withLabel ? " lock-button--labeled" : ""}`}
    aria-pressed={locked}
    aria-label={locked ? "Private: only you can see this. Click to share." : "Shared with your household. Click to make private."}
    title={locked ? "Private: only you can see this" : "Shared with your household. Click to make private."}
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation();
      onToggle();
    }}
  >
    <LockIcon locked={locked} />
    {withLabel && <span>{locked ? "Private" : "Shared"}</span>}
  </button>
);

// The small lock shown on a locked item's title.
export const LockBadge = ({ row }: { row: Ownership }) =>
  row.is_private ? (
    <span className="lock-badge" title="Private: only you can see this" aria-label="Private">
      <LockIcon locked size={12} />
    </span>
  ) : null;
