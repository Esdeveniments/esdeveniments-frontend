"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  AuthContextInternal,
  AuthSessionState,
  AuthCheckResult,
  AuthUser,
} from "types/auth";
import { useLocale } from "next-intl";
import { createExternalStore } from "@lib/context/external-store";
import { SIGNED_IN_HINT_KEY } from "@utils/constants";

export const AuthContext = createContext<AuthContextInternal | undefined>(
  undefined,
);

async function loadUser(signal: AbortSignal): Promise<AuthCheckResult> {
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let resolveRetry: ((retry: boolean) => void) | undefined;
  const waitBeforeRetry = () =>
    new Promise<boolean>((resolve) => {
      resolveRetry = resolve;
      retryTimer = setTimeout(() => resolve(!signal.aborted), 1500);
    });
  const cleanupRetry = () => {
    if (retryTimer) clearTimeout(retryTimer);
    resolveRetry?.(false);
  };
  signal.addEventListener("abort", cleanupRetry);

  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch("/api/auth/me", {
          credentials: "include",
          signal,
        });
        if (res.ok) {
          const data = await res.json();
          return (data?.user as AuthUser | null) ?? null;
        }
        // Cancel error bodies so Chromium marks the response stream finished.
        await res.body?.cancel().catch(() => {});
        if (res.status !== 503) return null;
      } catch {
        // One retry on a transient failure, including a 503 from Logto.
      }
      if (attempt > 0 || signal.aborted || !(await waitBeforeRetry())) {
        return "unverified";
      }
    }
  } finally {
    signal.removeEventListener("abort", cleanupRetry);
  }
}

// Hydrates the session from the HttpOnly cookie via /api/auth/me, then exposes
// redirect-based sign-in / logout. Tokens live in cookies, never in JS.
// The session lives in a store, not in the context value: see
// lib/context/external-store.ts. useAuth() reads it.
export function AuthProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [session] = useState(() =>
    createExternalStore<AuthSessionState>({ user: null, hydrated: false }),
  );
  const latestRequestRef = useRef<{
    controller: AbortController;
    result: Promise<AuthCheckResult>;
  } | null>(null);
  const refetchUser = useCallback(async (): Promise<AuthCheckResult> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const request = {
      controller,
      result: loadUser(controller.signal)
        .then((checked) => {
          if (latestRequestRef.current?.controller === controller) {
            session.set({
              user: checked === "unverified" ? session.get().user : checked,
              hydrated: true,
            });
          }
          return checked;
        })
        .finally(() => clearTimeout(timeout)),
    };
    const previous = latestRequestRef.current;
    latestRequestRef.current = request;
    previous?.controller.abort();

    // A caller whose check was superseded must wait for the newer answer.
    let active = request;
    while (true) {
      const checked = await active.result;
      const latest = latestRequestRef.current;
      if (!latest) return "unverified";
      if (active === latest) return checked;
      active = latest;
    }
  }, [session]);

  useEffect(() => {
    if (!latestRequestRef.current) void refetchUser();
    return () => {
      const previous = latestRequestRef.current;
      latestRequestRef.current = null;
      previous?.controller.abort();
    };
  }, [refetchUser]);

  const signIn = useCallback((redirectTo?: string) => {
    const query = new URLSearchParams({ locale });
    if (redirectTo) query.set("redirect", redirectTo);
    window.location.assign(`/api/auth/sign-in?${query}`);
  }, [locale]);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(SIGNED_IN_HINT_KEY);
    } catch {
      // Storage blocked: the navbar corrects the hint once auth loads.
    }
    window.location.assign("/api/auth/sign-out");
  }, []);

  const value = useMemo<AuthContextInternal>(
    () => ({ session, signIn, logout, refetchUser }),
    [session, signIn, logout, refetchUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
