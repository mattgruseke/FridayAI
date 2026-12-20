"use client";

import { useEffect, useState } from "react";
import api from "../api/client";
import type { Household } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import { formatMemberNumber, householdName, isFounding, memberYear } from "../config/membership";
import "./MembershipCard.css";

// The membership card at the top of Profile: the household's permanent number, its
// name, and the signed-in person's "member since" year. Renaming happens right here.
const MembershipCard = () => {
  const { user, fullName } = useAuth();
  const [household, setHousehold] = useState<Household | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.household
      .get()
      .then(setHousehold)
      .catch(() => setFailed(true));
  }, [fullName]);

  if (failed) return null;
  if (!household) return <div className="member-card member-card--loading" aria-hidden="true" />;

  const me = household.members.find((m) => m.user_id === user?.id);
  const name = householdName(household);

  const startEditing = () => {
    setNameInput(household.name ?? name);
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const { name: saved } = await api.household.rename(nameInput);
      setHousehold({ ...household, name: saved });
      setEditing(false);
    } catch {
      // Leave the box open so they can try again.
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="member-wrap">
      <div className="member-card" aria-label={`Friday membership card, member number ${formatMemberNumber(household.number)}`}>
        <div className="member-top">
          <span className="member-brand">Friday</span>
          {isFounding(household) && <span className="member-founding">Founding member</span>}
        </div>
        <div className="member-number">
          <span className="member-number-label">Member Number:</span> {formatMemberNumber(household.number)}
        </div>
        <div className="member-household">{name}</div>
        <div className="member-bottom">
          <span className="member-person">{me?.full_name || fullName || user?.email?.split("@")[0]}</span>
          <span className="member-since">
            <span className="member-since-label">Member since</span>
            {memberYear(me?.member_since ?? household.created_at)}
          </span>
        </div>
      </div>

      {editing ? (
        <div className="member-rename">
          <input
            className="input"
            type="text"
            maxLength={80}
            value={nameInput}
            autoFocus
            aria-label="Household name"
            onChange={(e) => setNameInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") setEditing(false);
            }}
          />
          <button className="profile-configure-btn" onClick={save} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </button>
          <button className="profile-configure-btn" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="member-rename-link" onClick={startEditing}>
          Rename household
        </button>
      )}
    </div>
  );
};

export default MembershipCard;
