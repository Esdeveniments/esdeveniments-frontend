import { GoogleAnalyticsEvent, WindowWithGtag } from "../types/common";
import type { SearchContext, SearchOutcome, SearchSuggestion } from "../types/search";
import { omitDefaultFilterValue } from "./constants";
import { isE2ETestMode } from "./env";
import { stripLocalePrefix } from "./i18n-routing";
import { isProductionHost } from "./production-host";

export const sendGoogleEvent = (
  event: string,
  obj: GoogleAnalyticsEvent
): void => {
  if (isE2ETestMode) return;
  ensureGtag()?.gtag("event", event, obj);
};

// Fallback grace window in Consent Mode v2 default. With Basic Consent Mode
// (#875), gtag.js loads only after `adsAllowed` is true (so the granted update
// is already queued in `dataLayer` before gtag.js runs); `wait_for_update`
// remains as a safety buffer if consent updates arrive right as gtag.js boots.
export const CONSENT_WAIT_FOR_UPDATE_MS = 1000;

// Consent Mode v2 baseline, pushed once by ensureGtag() below. Exported so
// test/analytics.test.ts can assert against it without duplicating the
// literal.
export const CONSENT_MODE_DEFAULTS = {
  ad_user_data: "denied",
  ad_personalization: "denied",
  ad_storage: "denied",
  analytics_storage: "denied",
  wait_for_update: CONSENT_WAIT_FOR_UPDATE_MS,
} as const;

// Funding Choices (Google CMP) loader. The URL uses the AdSense publisher ID
// without the "ca-" prefix.
const FUNDING_CHOICES_PUB_ID =
  process.env.NEXT_PUBLIC_GOOGLE_ADS?.replace(/^ca-/, "") ?? "";
export const FUNDING_CHOICES_SRC = FUNDING_CHOICES_PUB_ID
  ? `https://fundingchoicesmessages.google.com/i/${FUNDING_CHOICES_PUB_ID}?ers=1`
  : "";

/**
 * Installs the gtag dataLayer-queueing shim if it isn't there yet, so
 * `sendGoogleEvent` calls that fire before GoogleScripts' own `lazyOnload`
 * scripts run (e.g. on a hard navigation, like the OIDC callback landing)
 * don't silently no-op. Safe to call anywhere: it only ever queues into
 * `dataLayer` — whether that queue ever reaches Google still depends on
 * GoogleScripts' existing prod-host/consent gating for the real gtag.js load.
 *
 * Pushes the Consent Mode v2 denied default in the same guarded branch as
 * the shim install, mirroring GoogleScripts' inline GTAG_SHIM script (see
 * its comment there) - so whichever of the two runs first is the only one
 * that pushes the default, guaranteeing it's queued before any event either
 * side sends, without ever double-pushing it.
 */
export const ensureGtag = (): WindowWithGtag | null => {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithGtag;
  win.dataLayer = win.dataLayer || [];

  if (typeof win.gtag !== "function") {
    win.gtag = function gtag() {
      win.dataLayer.push(arguments);
    };
    win.gtag("consent", "default", CONSENT_MODE_DEFAULTS);
    // gtag.js drops events queued before 'config', so config goes in right
    // after the default instead of waiting for the lazyOnload scripts.
    const gaId = process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS;
    if (gaId && isProductionHost(win.location.hostname)) {
      win.gtag("js", new Date());
      win.gtag("config", gaId);
    }
  }

  return win;
};

// Remembers that this browser sent a user_id, so a later anonymous page load
// (after logout, which is a full redirect) clears it with null.
const USER_ID_SET_KEY = "ga_user_id_set";

/**
 * GA4 User-ID: set the opaque auth id when signed in, send null after a
 * sign-out, send nothing for visitors who never signed in (per Google's
 * user-id guide). Never pass an email or username here.
 */
export const setAnalyticsUserId = (userId: string | null): void => {
  if (isE2ETestMode) return;
  const win = ensureGtag();
  if (!win) return;
  try {
    if (userId) {
      win.gtag("set", { user_id: userId });
      localStorage.setItem(USER_ID_SET_KEY, "1");
    } else if (localStorage.getItem(USER_ID_SET_KEY)) {
      win.gtag("set", { user_id: null });
      localStorage.removeItem(USER_ID_SET_KEY);
    }
  } catch {
    // Storage disabled: the user_id (if any) was still set above.
  }
};

// GA4 drops event param values longer than 100 characters.
const MAX_SEARCH_TERM_LENGTH = 100;

/** Normalizes a typed search for the `search_term` param. */
export const toSearchTermParam = (term: string): string =>
  term.trim().replace(/\s+/g, " ").toLowerCase().slice(0, MAX_SEARCH_TERM_LENGTH);

/** A typed place name opened its place page (also a `place` search outcome). */
export const sendPlaceRedirectGA = (
  context: SearchContext,
  term: string,
  placeSlug: string,
): void => {
  sendGoogleEvent("search_place_redirect", {
    context,
    search_term: toSearchTermParam(term),
    matched_place: placeSlug,
    place_slug: placeSlug,
  });
  sendSearchOutcomeGA(context, "place", { placeSlug });
};

/**
 * A picked search suggestion. No typed text and no username: either can hold
 * personal data.
 */
export const sendSuggestionSelectGA = (
  context: SearchContext,
  type: SearchSuggestion["type"],
  position: number,
  queryLength: number,
): void =>
  sendGoogleEvent("search_suggestion_select", {
    context,
    type,
    position,
    query_length: queryLength,
  });

/** Where a search ended up: the success metric for search suggestions. */
export const sendSearchOutcomeGA = (
  context: SearchContext,
  outcome: SearchOutcome,
  slugs?: { placeSlug?: string; categorySlug?: string },
): void => {
  pendingAbandon = null;
  const placeSlug = slugs?.placeSlug || undefined;
  const categorySlug = omitDefaultFilterValue(slugs?.categorySlug);
  sendGoogleEvent("search_outcome", {
    context,
    outcome,
    ...(placeSlug ? { place: placeSlug, place_slug: placeSlug } : {}),
    ...(categorySlug ? { category_slug: categorySlug } : {}),
  });
};

// Set while a suggestion list has been shown and no search followed. Closing
// the list isn't giving up (Esc then Enter still searches), so `abandoned` is
// sent only when the user leaves. Any outcome or submit clears it, from any
// component (the hero CTA submits outside the search box).
let pendingAbandon: {
  context: SearchContext;
  placeSlug?: string;
  categorySlug?: string;
} | null = null;

export const markSuggestionsShown = (
  context: SearchContext,
  placeSlug?: string,
  categorySlug?: string,
): void => {
  pendingAbandon = { context, placeSlug, categorySlug };
};

/** Sends `abandoned` if a shown list got no search; call when the user leaves. */
export const flushAbandonedSearch = (): void => {
  if (pendingAbandon) {
    sendSearchOutcomeGA(pendingAbandon.context, "abandoned", {
      placeSlug: pendingAbandon.placeSlug,
      categorySlug: pendingAbandon.categorySlug,
    });
  }
};

// A submitted text search waits here until its listing loads, so only searches
// the user sent (not shared ?search= links) report events_results/events_zero.
// Module state survives client navigations, which is how searches navigate.
let pendingTextSearch: { term: string; context: SearchContext } | null = null;

export const markTextSearchSubmitted = (
  context: SearchContext,
  term: string,
): void => {
  pendingAbandon = null;
  pendingTextSearch = term.trim()
    ? { term: toSearchTermParam(term), context }
    : null;
};

/** Sends the events outcome once, if `search` is the last submitted search. */
export const sendTextSearchOutcomeGA = (
  search: string,
  resultsCount: number,
  placeSlug?: string,
  categorySlug?: string,
): void => {
  if (pendingTextSearch?.term !== toSearchTermParam(search)) return;
  sendSearchOutcomeGA(
    pendingTextSearch.context,
    resultsCount > 0 ? "events_results" : "events_zero",
    { placeSlug, categorySlug },
  );
  pendingTextSearch = null;
};

/** Last path segment of a shared URL (the event slug), never the title. */
export const getShareItemId = (url: string): string => {
  try {
    const segments = new URL(url, "https://www.esdeveniments.cat").pathname
      .split("/")
      .filter(Boolean);
    return segments.at(-1) ?? "";
  } catch {
    return "";
  }
};

const PROMOTE_PATH_RE = /^\/e\/[^/]+\/promote(?:\/|$)/;
const AD_FREE_PREFIXES = ["/patrocina", "/publica"] as const;

/**
 * Commercial checkout, sponsorship, and event-submission pages never show
 * third-party AdSense ads: running Auto Ads on /patrocina, /e/[slug]/promote,
 * or /publica clashes with our own paid offers and event-supply forms.
 */
export const isAdFreePath = (pathname: string | null | undefined): boolean => {
  if (!pathname) return false;
  const { pathnameWithoutLocale } = stripLocalePrefix(pathname);
  return (
    pathnameWithoutLocale === "/" ||
    AD_FREE_PREFIXES.some(
      (prefix) =>
        pathnameWithoutLocale === prefix ||
        pathnameWithoutLocale.startsWith(`${prefix}/`)
    ) ||
    PROMOTE_PATH_RE.test(pathnameWithoutLocale)
  );
};
