"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useAuth } from "@components/hooks/useAuth";
import { getAuthAccountId } from "@lib/auth/account-id";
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
  const { user, refetchUser } = useAuth();
  const [checkedAccount, setCheckedAccount] = useState<string | null>();
  const [unverified, setUnverified] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useLayoutEffect(() => {
    let pending: ReturnType<typeof refetchUser> | undefined;
    const check = () => {
      if (pending) return;
      setCheckedAccount(undefined);
      const request = refetchUser();
      pending = request;
      void request.then((checked) => {
        if (pending !== request) return;
        pending = undefined;
        setUnverified(checked === "unverified");
        if (checked !== "unverified") {
          setCheckedAccount(checked ? getAuthAccountId(checked) : null);
        }
      });
    };
    const hide = () => {
      pending = undefined;
      // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- The browser can freeze a cached page as soon as pagehide returns.
      flushSync(() => setCheckedAccount(undefined));
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") check();
      else hide();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && document.visibilityState === "visible") check();
    };

    // eslint-disable-next-line @eslint-react/set-state-in-effect -- Hide a restored report before the browser paints it.
    if (document.visibilityState === "visible") check();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      pending = undefined;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [owner, refetchUser, attempt]);

  if (unverified) return <ProfileStatsError onRetry={() => setAttempt((n) => n + 1)} />;

  const activeAccount = user ? getAuthAccountId(user) : null;
  if (checkedAccount !== undefined && (checkedAccount !== owner || activeAccount !== owner)) {
    return <ProfileStatsAuthGate redirectTo={redirectTo} />;
  }

  return (
    <div
      className={`flex flex-col gap-section-y-sm ${checkedAccount === undefined ? "invisible" : ""}`}
    >
      {children}
    </div>
  );
}
