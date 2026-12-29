"use client";

import { AuthProvider } from "@/contexts/AuthContext";
import ThemeSync from "@/components/ThemeSync";
import type { UserProfile } from "@/contexts/AuthContext";
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";

type ProvidersProps = {
  children: ReactNode;
  initialUser: User | null;
  initialProfile: UserProfile;
};

export default function Providers({
  children,
  initialUser,
  initialProfile,
}: ProvidersProps) {
  return (
    <AuthProvider initialUser={initialUser} initialProfile={initialProfile}>
      <ThemeSync />
      {children}
    </AuthProvider>
  );
}
