"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useAuth } from "@components/hooks/useAuth";
import ProfileStatsAuthGate from "./ProfileStatsAuthGate";

// A report can outlive its session. Next keeps the previous page mounted and
// hidden, so Back shows the same instance again with no request, after a
// logout or an account switch in another tab. The guard checks /api/auth/me
// each time it becomes visible (mount and every re-show) and keeps the report
// invisible until the answer is in. The account the store held when the check
// started owns what is on screen: the report was rendered for that session.
// Invisible, not a skeleton, so the page keeps its height and nothing shifts.
export default function ProfileStatsSessionGuard({
  children,
}: {
  children: ReactNode;
}) {
  const { user, isLoading, refetchUser } = useAuth();
  // null until the check ends. `owner` is the account the store held when it
  // started; undefined means auth was still hydrating, so any signed-in
  // account is accepted.
  const [verdict, setVerdict] = useState<{
    owner: string | null | undefined;
  } | null>(null);
  const readOwner = useEffectEvent(() =>
    isLoading ? undefined : (user?.id ?? null),
  );

  useEffect(() => {
    let active = true;
    const owner = readOwner();
    void refetchUser().then(() => {
      if (active) setVerdict({ owner });
    });
    // Runs when the page is hidden too, so a re-show starts unverified.
    return () => {
      active = false;
      setVerdict(null);
    };
  }, [refetchUser]);

  const sameAccount =
    verdict?.owner === undefined || user?.id === verdict.owner;
  if (verdict && (!user || !sameAccount)) return <ProfileStatsAuthGate />;

  return (
    <div
      className={`flex flex-col gap-section-y ${verdict ? "" : "invisible"}`}
    >
      {children}
    </div>
  );
}
