"use client";

import { useEffect, useState } from "react";
import api from "../api/client";
import type { HouseholdMember } from "../api/client";
import { firstName } from "../config/membership";
import type { Person } from "../config/tasks";
import { useAuth } from "../contexts/AuthContext";

// Who a task can be given to: you first, then your partner. Empty for a household of one,
// and if the household can't be loaded, so nothing about people shows.
export const usePeople = (): Person[] => {
  const { user } = useAuth();
  const [members, setMembers] = useState<HouseholdMember[]>([]);

  useEffect(() => {
    api.household
      .get()
      .then((household) => setMembers(household.members))
      .catch(() => {});
  }, []);

  if (!user || members.length < 2) return [];
  return members
    .map((m) => {
      const isMe = m.user_id === user.id;
      return { id: m.user_id, isMe, name: firstName(m.full_name) ?? (isMe ? "Me" : "Your partner") };
    })
    .sort((a, b) => Number(b.isMe) - Number(a.isMe));
};
