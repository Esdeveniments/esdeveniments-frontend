"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@i18n/routing";
import useSWR from "swr";

import Button from "@components/ui/common/button";
import { SPRITE_ICON } from "@components/ui/common/IconSprite";
import { sendGoogleEvent } from "@utils/analytics";
import useTrackedCta from "@components/hooks/useTrackedCta";
import { queueFavoriteRequest } from "@utils/favorites-queue";
import { useAuth } from "@components/hooks/useAuth";
import { readOptInToken } from "@lib/for-you/opt-in";
import {
  GUEST_FAVORITE_SAVED_EVENT,
  markFavoritesChanged,
} from "@utils/favorites-events";
import type { FavoriteButtonProps } from "types/props";
import { captureException } from "@sentry/nextjs";
// Not @utils/constants: keep this client import dependency-free — see
// utils/favorites-limits.ts.
import { MAX_FAVORITES_AUTHENTICATED } from "@utils/favorites-limits";

const FAVORITES_SWR_KEY = "favorites:list";

function parseMaxFavorites(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const maybe = (payload as Record<string, unknown>).maxFavorites;
  return typeof maybe === "number" ? maybe : null;
}

function isMaxReachedPayload(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  return (payload as Record<string, unknown>).error === "MAX_FAVORITES_REACHED";
}

export default function FavoriteButton({
  eventSlug,
  eventId,
  categorySlug,
  placeSlug,
  initialIsFavorite,
  labels,
  className = "",
}: FavoriteButtonProps) {
  const [isFavorite, setIsFavorite] = useState(initialIsFavorite);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  // One beat per tap that fills the heart; never on mount or when the shared
  // favorites list syncs this button.
  const [isBeating, setIsBeating] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const t = useTranslations("Components.FavoriteButton");
  const { ref: ctaRef, trackClick } = useTrackedCta<HTMLDivElement>("favorite_button");

  const { data: favoritesData, mutate: mutateFavorites } = useSWR<
    { ok: true; favorites: string[] } | { ok: false; error: string }
  >(
    FAVORITES_SWR_KEY,
    async () => {
      const res = await fetch("/api/favorites", { method: "GET" });
      if (!res.ok) throw new Error("Failed to fetch favorites");
      return res.json() as Promise<
        { ok: true; favorites: string[] } | { ok: false; error: string }
      >;
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      dedupingInterval: 30_000,
    }
  );

  // Adopt the shared favorites list when it changes, except while our own
  // toggle is in flight (react.dev: "Adjusting some state when a prop changes").
  const [syncedFavorites, setSyncedFavorites] = useState<{
    data: typeof favoritesData | null;
    slug: string;
  }>({ data: null, slug: eventSlug });
  if (syncedFavorites.data !== favoritesData || syncedFavorites.slug !== eventSlug) {
    setSyncedFavorites({ data: favoritesData, slug: eventSlug });
    if (!isPending && favoritesData?.ok === true) {
      setIsFavorite(favoritesData.favorites.includes(eventSlug));
    }
  }

  const ariaLabel = isFavorite ? labels.remove : labels.add;

  return (
    <div ref={ctaRef} className="relative">
      <Button
        type="button"
        variant="ghost"
        className={["group", className || "h-button w-button p-0"].join(" ")}
        aria-label={ariaLabel}
        aria-pressed={isFavorite}
        disabled={isPending}
        data-favorite-button
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();

          trackClick();
          setLimitMessage(null);
          // Per a tu: the opt-in this tap starts under. A save that lands
          // after the visitor turned the feature off is dropped. The flag is
          // compared here without the helper, so a build without it drops the
          // reader.
          const forYouToken =
            process.env.NEXT_PUBLIC_FOR_YOU_PREVIEW === "1"
              ? readOptInToken()
              : null;
          const nextIsFavorite = !isFavorite;
          setIsFavorite(nextIsFavorite);
          setIsBeating(nextIsFavorite);

          if (
            nextIsFavorite &&
            isAuthenticated &&
            favoritesData?.ok === true &&
            favoritesData.favorites.length >= MAX_FAVORITES_AUTHENTICATED
          ) {
            setIsFavorite(!nextIsFavorite);
            setIsBeating(false);
            sendGoogleEvent("favorites_limit_reached", {
              action: "add",
              max_favorites: MAX_FAVORITES_AUTHENTICATED,
              event_slug: eventSlug,
              event_id: eventId,
            });
            setLimitMessage(t("maxReached", { max: MAX_FAVORITES_AUTHENTICATED }));
            return;
          }

          startTransition(async () => {
            try {
              const response = await queueFavoriteRequest(() =>
                fetch("/api/favorites", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    eventSlug,
                    eventId,
                    shouldBeFavorite: nextIsFavorite,
                  }),
                })
              );

              if (!response.ok) {
                const payload = (await response.json().catch(() => null)) as unknown;
                if (response.status === 409 && isMaxReachedPayload(payload)) {
                  const max = parseMaxFavorites(payload);
                  sendGoogleEvent("favorites_limit_reached", {
                    action: "add",
                    max_favorites: max,
                    event_slug: eventSlug,
                    event_id: eventId,
                  });
                  setLimitMessage(t("maxReached", { max: max ?? "" }));
                  setIsFavorite(!nextIsFavorite);
                  setIsBeating(false);
                  return;
                }

                throw new Error("Failed to update favorites");
              }

              const payload = (await response.json().catch(() => null)) as unknown;
              if (
                payload &&
                typeof payload === "object" &&
                "favorites" in payload &&
                Array.isArray((payload as { favorites?: unknown }).favorites)
              ) {
                // Guest cookie branch echoes the canonical list — adopt it.
                const favorites = (payload as { favorites: unknown[] }).favorites
                  .filter((value): value is string => typeof value === "string")
                  .map((value) => value.trim())
                  .filter(Boolean);

                mutateFavorites({ ok: true, favorites }, { revalidate: false });
              } else {
                // Authed branch returns `{ ok: true }` only (one less round
                // trip per toggle). Keep cross-instance SWR consumers in
                // sync by updating the cache locally with the same change
                // the backend just persisted.
                mutateFavorites(
                  (current) => {
                    if (!current || current.ok !== true) return current;
                    const set = new Set(current.favorites);
                    if (nextIsFavorite) set.add(eventSlug);
                    else set.delete(eventSlug);
                    return { ok: true, favorites: Array.from(set) };
                  },
                  { revalidate: false }
                );
              }

              // An unsave needs no category: the card's may be gone.
              if (forYouToken && eventId && (!nextIsFavorite || categorySlug)) {
                void import("@lib/for-you/history").then(
                  ({ recordForYouSave, recordForYouUnsave }) => {
                    if (nextIsFavorite) {
                      recordForYouSave(forYouToken, {
                        id: eventId,
                        category: categorySlug,
                        town: placeSlug,
                      });
                    } else {
                      recordForYouUnsave(forYouToken, eventId);
                    }
                  },
                );
              }

              const analyticsEventName = nextIsFavorite
                ? "favorite_add"
                : "favorite_remove";

              sendGoogleEvent(analyticsEventName, {
                event_slug: eventSlug,
                event_id: eventId,
                category_slug: categorySlug || undefined,
                place_slug: placeSlug || undefined,
              });

              // Guest just saved a favorite (kept in the cookie until they
              // log in). Nudge them — once per session — to sign in so it
              // syncs. The session-level FavoriteLoginNudge owns the UI and
              // the once-per-session guard; we only emit the signal.
              if (nextIsFavorite && !isAuthenticated) {
                window.dispatchEvent(new Event(GUEST_FAVORITE_SAVED_EVENT));
              }

              // On /preferits, reflect removals immediately. Elsewhere, keep
              // the toggle lightweight and let /preferits refresh when shown.
              if (/\/preferits(\/|$)/.test(window.location.pathname)) {
                router.refresh();
              } else {
                markFavoritesChanged();
              }
            } catch (error: unknown) {
              captureException(error, {
                tags: { feature: "favorites" },
                extra: {
                  event_slug: eventSlug,
                  event_id: eventId,
                  next_is_favorite: nextIsFavorite,
                },
              });
              setIsFavorite(!nextIsFavorite);
              setIsBeating(false);
            }
          });
        }}
      >
        <svg
          className={`h-6 w-6 text-primary transition-[transform,color] duration-200 group-hover:scale-[1.06] group-active:scale-[0.96] ${isFavorite && isBeating ? "animate-heartBeat" : ""}`}
          onAnimationEnd={() => setIsBeating(false)}
          aria-hidden="true"
        >
          <use href={`#${isFavorite ? SPRITE_ICON.heartSolid : SPRITE_ICON.heartOutline}`} />
        </svg>
      </Button>

      {limitMessage && (
        <div
          role="status"
          aria-live="polite"
          className="absolute right-0 top-full mt-1 w-56 rounded-input border border-border bg-background p-2 body-small text-foreground/80"
        >
          {limitMessage}
        </div>
      )}
    </div>
  );
}
