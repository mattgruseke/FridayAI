"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import api from "../api/client";
import { joinNames } from "../config/familyCalendar";
import { setupLeft } from "../config/setup";
import { useAuth } from "../contexts/AuthContext";
import { remembersSetup, rememberSetup } from "../lib/setupMemory";
import Icon from "./Icon";
import "./SetupCard.css";

// "Finish setting up" on the Dashboard, until every question in /setup has an answer or
// it's closed. A household with nothing saved yet is taken straight to setup, once.
const SetupCard = () => {
  const { user } = useAuth();
  const router = useRouter();
  const userId = user?.id;
  const [left, setLeft] = useState<string[]>([]);

  useEffect(() => {
    if (!userId || remembersSetup("card-closed", userId)) return;
    let current = true;
    Promise.all([api.planner.settings.getAll(), api.household.get().catch(() => null)])
      .then(([rows, household]) => {
        if (!current) return;
        if (rows.length === 0 && !remembersSetup("seen", userId)) {
          router.replace("/setup");
          return;
        }
        setLeft(setupLeft(rows[0] ?? null, household?.members ?? []));
      })
      // Couldn't tell, so don't nag.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [userId, router]);

  if (!userId || left.length === 0) return null;

  return (
    <section className="setup-card" aria-label="Finish setting up">
      <div className="setup-card-text">
        <strong>Finish setting up</strong>
        <span className="item-meta">Answer once and every week fills itself in. Still to do: {joinNames(left)}.</span>
      </div>
      <Link href="/setup" className="btn setup-card-go">
        Continue
      </Link>
      <button
        type="button"
        className="page-guide-close"
        aria-label="Hide this card"
        onClick={() => {
          rememberSetup("card-closed", userId);
          setLeft([]);
        }}
      >
        <Icon name="close" size={14} />
      </button>
    </section>
  );
};

export default SetupCard;
