"use client";

// The admin Waitlist page (/admin/waitlist): everyone who asked for an invite, with
// a one-click Invite button, and every account, with a button to resend the
// confirmation email to anyone who hasn't confirmed. Data: /api/admin/*.

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { WAITLIST_USES } from "@/config/waitlist";
import "./AdminWaitlist.css";

type WaitlistEntry = {
  id: string;
  name: string | null;
  email: string;
  uses: string[];
  created_at: string;
  invited_at: string | null;
  invite_code: string | null;
  joined_at: string | null;
  confirmed_at: string | null;
};

type Account = {
  email: string;
  full_name: string | null;
  invite_code_used: string | null;
  created_at: string;
  confirmed_at: string | null;
  last_sign_in_at: string | null;
};

type Notice = { kind: "success" | "error"; text: string };

const date = (value: string | null) =>
  value ? new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

const useLabel = (id: string) => WAITLIST_USES.find((u) => u.id === id)?.label ?? id;

const statusOf = (entry: WaitlistEntry) => {
  if (entry.confirmed_at) return { label: "Joined", className: "aw-status--joined" };
  if (entry.joined_at) return { label: "Signed up, not confirmed", className: "aw-status--pending" };
  if (entry.invited_at) return { label: `Invited ${date(entry.invited_at)}`, className: "aw-status--invited" };
  return { label: "Waiting", className: "aw-status--waiting" };
};

const post = async (url: string, body: object) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
};

export default function AdminWaitlist() {
  const { isAdmin } = useAuth();
  const [waitlist, setWaitlist] = useState<WaitlistEntry[] | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/waitlist");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't load the waitlist.");
      setWaitlist(data.waitlist);
      setAccounts(data.accounts);
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load the waitlist.");
    }
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  const invite = async (entry: WaitlistEntry) => {
    const again = entry.invited_at ? " again" : "";
    if (!window.confirm(`Send ${entry.name || entry.email} an invite${again}? They'll get an email with a sign-up link and a personal code.`)) return;
    setBusy(entry.id);
    setNotice(null);
    try {
      const data = await post("/api/admin/invite", { id: entry.id });
      setNotice(
        data.emailed
          ? { kind: "success", text: `Invite sent to ${entry.email} (code ${data.code}).` }
          : {
              kind: "error",
              text: `Code ${data.code} was created, but the email didn't send: ${data.emailError} Send them this link yourself: ${data.signupUrl}`,
            }
      );
      await load();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Couldn't send the invite." });
    } finally {
      setBusy(null);
    }
  };

  const resendConfirmation = async (email: string) => {
    setBusy(email);
    setNotice(null);
    try {
      await post("/api/admin/resend-confirmation", { email });
      setNotice({ kind: "success", text: `Confirmation email sent again to ${email}.` });
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Couldn't resend it." });
    } finally {
      setBusy(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="aw">
        <h1 className="page-title">Waitlist</h1>
        <p className="page-sub">This page is only for Friday&apos;s admins.</p>
      </div>
    );
  }

  const waiting = waitlist?.filter((e) => !e.invited_at && !e.joined_at).length ?? 0;
  const unconfirmed = accounts.filter((a) => !a.confirmed_at);

  return (
    <div className="aw">
      <div className="page-head">
        <h1 className="page-title">Waitlist</h1>
        <p className="page-sub">
          {waitlist
            ? `${waitlist.length} ${waitlist.length === 1 ? "person" : "people"} on the list, ${waiting} waiting for an invite.`
            : "Loading..."}
        </p>
      </div>

      {notice && (
        <div className={`aw-notice aw-notice--${notice.kind}`} role="status">
          {notice.text}
          <button className="btn-link" onClick={() => setNotice(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
      {loadError && <div className="aw-notice aw-notice--error">{loadError}</div>}

      <section className="aw-section">
        {waitlist?.length === 0 && <p className="page-sub">No one has joined the waitlist yet.</p>}
        <ul className="aw-list">
          {waitlist?.map((entry) => {
            const status = statusOf(entry);
            return (
              <li key={entry.id} className="aw-row">
                <div className="aw-main">
                  <div className="aw-name">
                    {entry.name || "(no name)"} <span className="aw-email">{entry.email}</span>
                  </div>
                  <div className="aw-meta">
                    Joined {date(entry.created_at)}
                    {entry.invite_code && <> · Code {entry.invite_code}</>}
                  </div>
                  {entry.uses.length > 0 && (
                    <div className="aw-uses">
                      {entry.uses.map((u) => (
                        <span key={u} className="aw-use">
                          {useLabel(u)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="aw-actions">
                  <span className={`aw-status ${status.className}`}>{status.label}</span>
                  {!entry.joined_at && (
                    <button className="btn" disabled={busy === entry.id} onClick={() => invite(entry)}>
                      {busy === entry.id ? "Sending..." : entry.invited_at ? "Invite again" : "Invite"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="aw-section">
        <h2 className="aw-heading">Accounts</h2>
        <p className="page-sub">
          Everyone who has signed up. {unconfirmed.length > 0 &&
            `${unconfirmed.length} haven't confirmed their email yet, so they can't log in.`}
        </p>
        <ul className="aw-list">
          {accounts.map((account) => (
            <li key={account.email} className="aw-row">
              <div className="aw-main">
                <div className="aw-name">
                  {account.full_name || account.email.split("@")[0]}{" "}
                  <span className="aw-email">{account.email}</span>
                </div>
                <div className="aw-meta">
                  Signed up {date(account.created_at)}
                  {account.invite_code_used && <> · Code {account.invite_code_used}</>}
                  {account.last_sign_in_at && <> · Last in {date(account.last_sign_in_at)}</>}
                </div>
              </div>
              <div className="aw-actions">
                {account.confirmed_at ? (
                  <span className="aw-status aw-status--joined">Confirmed</span>
                ) : (
                  <>
                    <span className="aw-status aw-status--pending">Not confirmed</span>
                    <button
                      className="btn"
                      disabled={busy === account.email}
                      onClick={() => resendConfirmation(account.email)}
                    >
                      {busy === account.email ? "Sending..." : "Resend confirmation"}
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
