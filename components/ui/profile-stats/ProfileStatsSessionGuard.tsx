"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@components/hooks/useAuth";
import ProfileStatsAuthGate from "./ProfileStatsAuthGate";

// A report can outlive its session. Next keeps the previous page mounted and
// hidden, so Back shows the same instance again with no request, after a
// logout or an account switch in another tab. The guard checks /api/auth/me
// each time it becomes visible (mount, every re-show and a tab returning to
// the foreground), keeps the report
// invisible until the answer is in, and shows it only if that answer is the
// account the server rendered it for (`owner`). It never reads the owner from
// the auth store: another page's check can move the store to a new account
// first. Invisible, not a skeleton, so the page keeps its height.
export default function ProfileStatsSessionGuard({
  owner,
  children,
}: {
  owner: string;
  children: ReactNode;
}) {
  const { user, refetchUser } = useAuth();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    let latest = 0;
    const check = () => {
      const run = ++latest;
      void refetchUser().then(() => {
        if (active && run === latest) setChecked(true);
      });
    };
    // A tab can come back to the foreground after another account signed in
    // from a second tab: no route change, so nothing else would ask again.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setChecked(false);
      check();
    };
    check();
    document.addEventListener("visibilitychange", onVisible);
    // Runs when the page is hidden too, so a re-show starts unverified.
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      setChecked(false);
    };
  }, [refetchUser]);

  const sameAccount = !!user && (user.logtoId ?? user.id) === owner;
  if (checked && !sameAccount) return <ProfileStatsAuthGate />;

  return (
    <div
      className={`flex flex-col gap-section-y ${checked ? "" : "invisible"}`}
    >
      {children}
    </div>
  );
}
