"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import api from "../api/client";
import type { Household, PartnerInvite } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import { getErrorMessage } from "../lib/errors";

// "Your partner" on Profile: who else is in the household, or an invite for them
// (supabase/partner-invites.sql). The invite is emailed, and its link can also be
// shared or copied, to text it instead.

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const PartnerCard = () => {
  const { user } = useAuth();
  const [household, setHousehold] = useState<Household | null>(null);
  const [invite, setInvite] = useState<PartnerInvite | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "problem" } | null>(null);

  useEffect(() => {
    api.household.get().then(setHousehold).catch(() => setHousehold(null));
    api.household.invite
      .get()
      .then(setInvite)
      .catch(() => setInvite(null));
  }, []);

  const partner = household?.members.find((m) => m.user_id !== user?.id);

  const send = async (to: string, theirName: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.household.invite.create(to, theirName);
      setInvite(result.invite);
      setMessage(
        result.emailed
          ? { text: `Invite emailed to ${result.invite.email}.`, tone: "ok" }
          : {
              text: `The invite is ready, but the email didn't send (${result.emailError}). Share the link below instead.`,
              tone: "problem",
            }
      );
    } catch (err) {
      setMessage({ text: getErrorMessage(err), tone: "problem" });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (email.trim()) send(email.trim(), name.trim());
  };

  const copyLink = async () => {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite.signup_url);
      setMessage({ text: "Link copied. Paste it into a text to them.", tone: "ok" });
    } catch {
      setMessage({ text: invite.signup_url, tone: "ok" });
    }
  };

  // The iPhone share sheet (Messages, etc.) where there is one; copying otherwise.
  const shareLink = async () => {
    if (!invite) return;
    if (!navigator.share) return copyLink();
    try {
      await navigator.share({ title: "Join our household on Friday", url: invite.signup_url });
    } catch {
      // Closed the share sheet: nothing to do.
    }
  };

  const cancel = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api.household.invite.cancel();
      setInvite(null);
      setMessage({ text: "Invite cancelled. Its link no longer works.", tone: "ok" });
    } catch (err) {
      setMessage({ text: getErrorMessage(err), tone: "problem" });
    } finally {
      setBusy(false);
    }
  };

  const status = message && (
    <p className={`partner-message${message.tone === "problem" ? " partner-message--problem" : ""}`}>{message.text}</p>
  );

  let body;
  if (household === null && invite === undefined) {
    body = <p className="profile-empty">Loading…</p>;
  } else if (partner) {
    body = (
      <p className="partner-text">
        <strong>{partner.full_name || "Your partner"}</strong> is in your household. You both see and edit
        everything, except what either of you locks.
      </p>
    );
  } else if (invite) {
    body = (
      <>
        <p className="partner-text">
          Invited <strong>{invite.name || invite.email}</strong>
          {invite.name && invite.email ? ` (${invite.email})` : ""} on {shortDate(invite.created_at)}. The link
          works once, until {shortDate(invite.expires_at)}.
        </p>
        {status}
        <div className="partner-actions">
          <button type="button" className="btn" onClick={shareLink} disabled={busy}>
            Share link
          </button>
          <button type="button" className="profile-configure-btn" onClick={copyLink} disabled={busy}>
            Copy link
          </button>
          {invite.email && (
            <button
              type="button"
              className="profile-configure-btn"
              onClick={() => send(invite.email!, invite.name ?? "")}
              disabled={busy}
            >
              Email it again
            </button>
          )}
          <button type="button" className="btn-link" onClick={cancel} disabled={busy}>
            Cancel invite
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <form className="partner-form" onSubmit={handleSubmit}>
        <p className="partner-text">
          Invite your partner to share this household. They get the full app: the week, childcare, dinners, the
          house and your lists. Anything either of you locks stays private.
        </p>
        <div className="partner-fields">
          <input
            className="input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Their first name"
            aria-label="Their first name"
            autoComplete="off"
            maxLength={80}
          />
          <input
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Their email"
            aria-label="Their email"
            autoComplete="off"
            required
          />
          <button className="btn" type="submit" disabled={busy || !email.trim()}>
            {busy ? "Sending…" : "Send invite"}
          </button>
        </div>
        {status}
      </form>
    );
  }

  return (
    <div className="profile-card profile-card--wide">
      <div className="profile-section-header">
        <h2 className="profile-section-title">Your partner</h2>
      </div>
      {body}
    </div>
  );
};

export default PartnerCard;
