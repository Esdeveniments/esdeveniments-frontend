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
  AuthUser,
} from "types/auth";
import { useLocale } from "next-intl";
import { createExternalStore } from "@lib/context/external-store";
import { SIGNED_IN_HINT_KEY } from "@utils/constants";

export const AuthContext = createContext<AuthContextInternal | undefined>(
  undefined,
);

// Hydrates the session from the HttpOnly cookie via /api/auth/me, then exposes
// redirect-based sign-in / logout. Tokens live in cookies, never in JS.
// The session lives in a store, not in the context value: see
// lib/context/external-store.ts. useAuth() reads it.
export function AuthProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [session] = useState(() =>
    createExternalStore<AuthSessionState>({ user: null, hydrated: false }),
  );
  const setUser = useCallback(
    (user: AuthUser | null) =>
      session.set({ hydrated: session.get().hydrated, user }),
    [session],
  );

  // Fetches /api/auth/me once and resolves `next(user | null)`. Shared by the
  // mount-time hydration effect and `refetchUser()` (called after a profile/
  // avatar PATCH so `profileCompleted`/`username`/`avatarUrl` update without a
  // full page reload — `user` here lives only in this provider's state, so
  // nothing else re-fetches it on our behalf).
  const load = useCallback(
    async (
      next: (user: AuthUser | null) => void,
      signal: AbortSignal,
    ): Promise<void> => {
      let retryTimer: ReturnType<typeof setTimeout> | undefined;
      let resolveRetry: ((retry: boolean) => void) | undefined;
      // /api/auth/me returns 503 on a transient Logto outage while preserving
      // the session cookies. Retry once before resolving to unauthenticated
      // so a brief blip doesn't flip the UI to logged-out.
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
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await fetch("/api/auth/me", {
              credentials: "include",
              signal,
            });
            // 503 = transient Logto outage (cookies preserved server-side).
            if (res.status === 503 && attempt === 0) {
              await res.body?.cancel().catch(() => {});
              if (await waitBeforeRetry()) continue;
              next(null);
              return;
            }
            if (!res.ok) {
              // Cancel unconsumed error bodies (e.g. 401 on anonymous visits) so
              // Chromium marks the HTTP stream finished instead of holding
              // Network.loadingFinished open until GC (45s Lighthouse timeout).
              await res.body?.cancel().catch(() => {});
              next(null);
              return;
            }
            const data = await res.json();
            next((data?.user as AuthUser | null) ?? null);
            return;
          } catch {
            // Network blip / offline: retry once before giving up, but never
            // after an abort (timeout or unmount).
            if (attempt === 0 && !signal.aborted) {
              if (await waitBeforeRetry()) continue;
            }
            next(null);
            return;
          }
        }
        next(null);
      } finally {
        signal.removeEventListener("abort", cleanupRetry);
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    let settled = false;
    // `settled` is set on unmount so we never setState after unmount; a timeout
    // abort still resolves to unauthenticated (settled is false), so a hanging
    // /me can't trap the UI in the loading state.
    const finish = (next: AuthUser | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      session.set({ user: next, hydrated: true });
    };
    const timeout = setTimeout(() => controller.abort(), 10_000);
    void load(finish, controller.signal);
    return () => {
      settled = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [load, session]);

  // Re-fetches /api/auth/me and replaces `user` with the result, after a
  // successful profile/avatar mutation. Shares `load()` with the hydration
  // effect, so it inherits the same one-retry-on-503/network-blip behavior —
  // not a deliberate choice for this call site, just what the shared
  // function does. Mirrors the hydration effect's abort timeout too: without
  // one, a stalled /api/auth/me here would leave `await refetchUser()`
  // (e.g. EditProfileForm's onSubmit) pending forever, keeping its submit
  // button stuck in "saving" state.
  // Only the newest call writes: an older /api/auth/me answer that lands late
  // would otherwise put a previous account back in the store.
  const latestRefetch = useRef(0);
  const refetchUser = useCallback(async (): Promise<void> => {
    const run = ++latestRefetch.current;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      await load((user) => {
        if (run === latestRefetch.current) setUser(user);
      }, controller.signal);
    } finally {
      clearTimeout(timeout);
    }
  }, [load, setUser]);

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
