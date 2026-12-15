"use client";

import type { ReactNode } from "react";
import AccountSessionGuard from "@components/ui/account/AccountSessionGuard";
import ProfileStatsAuthGate from "./ProfileStatsAuthGate";
import ProfileStatsError from "./ProfileStatsError";

export default function ProfileStatsSessionGuard({
  owner,
  redirectTo,
  children,
}: {
  owner: string;
  redirectTo?: string;
  children: ReactNode;
}) {
  return (
    <AccountSessionGuard
      owner={owner}
      authGate={<ProfileStatsAuthGate redirectTo={redirectTo} />}
      renderError={(onRetry) => <ProfileStatsError onRetry={onRetry} />}
    >
      {children}
    </AccountSessionGuard>
  );
}
