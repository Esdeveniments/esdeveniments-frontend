import type { ByDateOption, DateRangeShortcut } from "types/common";
import type { CategorySummaryResponseDTO } from "types/api/category";
import type { PriceFilterValue } from "types/url-filters";
import { DEFAULT_LOCALE, type AppLocale } from "types/i18n";
// Not messages/*.json: client components import this file, and that would
// ship all three locale files to the browser. See scripts/generate-locale-labels.mjs.
import localeLabels from "../i18n/locale-labels.generated.json";
// Re-exported (not declared here) so existing @utils/constants consumers
// keep working unchanged. Declared in their own dependency-free module so a
// client component can import just the number — see utils/favorites-limits.ts.
export { MAX_FAVORITES, MAX_FAVORITES_AUTHENTICATED } from "./favorites-limits";

export const MAX_RESULTS = 15;
export const AUTH_SESSION_MAX_AGE = 60 * 60 * 24 * 30;
/** Logto token endpoint timeout. The refresh claim lease is derived from it. */
export const LOGTO_TOKEN_TIMEOUT_MS = 10_000;

/** Number of days within which news articles are considered "fresh". */
export const NEWS_FRESHNESS_DAYS = 7;
// News lists: one featured card + a full 3x3 grid per page. Fixed, so every
// page has a single URL (`?page=N`) and one cache entry.
export const NEWS_PAGE_SIZE = 10;
// Cities with news, shown as chips; all of them fit one request.
export const NEWS_CITIES_LIMIT = 100;
// News article event rows: excerpt length and venue label length (some
// multi-venue strings run to ~150 chars).
export const NEWS_EVENT_EXCERPT_MAX_LENGTH = 220;
export const EVENT_VENUE_LABEL_MAX_LENGTH = 60;
// Event descriptions longer than this fold on mobile behind "Llegeix més". Each
// line break counts as a full mobile line, so a list of short lines folds too.
export const EVENT_DESCRIPTION_FOLD_CHARS = 400;
export const EVENT_DESCRIPTION_LINE_CHARS = 45;
// Desktop lines are about twice as wide. The threshold sits well above the
// desktop clamp height (lg:max-h-96), so "Llegeix més" always hides real text.
export const EVENT_DESCRIPTION_DESKTOP_FOLD_CHARS = 2400;
export const EVENT_DESCRIPTION_DESKTOP_LINE_CHARS = 90;

// Sent by /api/image-proxy to council sites. Their WAFs reject undici's default
// "undici" and an empty User-Agent (CloudFront in front of stasusanna.cat,
// vic.cat, badalona.cat; lesquirol.cat and paeria.cat block an empty one), but
// accept this honest bot string. A spoofed Googlebot or a bare "Mozilla/5.0"
// is rejected, so keep this exact shape.
export const IMAGE_PROXY_USER_AGENT =
  "Mozilla/5.0 (compatible; EsdevenimentsBot/1.0; +https://www.esdeveniments.cat)";

/** Milliseconds in one day (24 * 60 * 60 * 1000). */
export const MS_PER_DAY = 86_400_000;

/** Days after an event ends before its page is noindexed (crawl budget). */
export const EXPIRED_EVENT_NOINDEX_DAYS = 60;

/** Canonical timezone for all date operations in this app. */
export const TIMEZONE_MADRID = "Europe/Madrid";

// IndexNow (Bing, Yandex, Seznam…) key. Public by design: search engines
// verify it at /<key>.txt (public/), so it is not a secret.
export const INDEXNOW_KEY = "f47260be292a3281b5da5b89815e6ed4";

// Festa major hubs: /festa-major/<place> and the /festes-majors calendar.
export const FESTA_MAJOR_SEGMENT = "festa-major";
export const FESTES_MAJORS_SEGMENT = "festes-majors";
/** Anchor of a town hub's programme. */
export const FESTA_MAJOR_PROGRAMME_ID = "programa";
/** Title text the backend matches (LIKE on the lowercased title). */
export const FESTA_MAJOR_TERM = "festa major";
/** A hub with fewer acts is thin: noindex, and kept out of sitemaps and links. */
export const FESTA_MAJOR_MIN_INDEXABLE_ACTS = 5;
/** A Nadal collection (/fires-de-nadal…) needs events in this many towns to be indexed. */
export const FESTIVITY_MIN_INDEXABLE_TOWNS = 5;
/** Unfiltered town listings with fewer upcoming events show the inline organizer publish CTA. */
export const THIN_TOWN_EVENT_THRESHOLD = 5;
/** 0-based index in the listing grid after which CommunityStrip renders (after row 2 on 3-col desktop, between Ad #0 at 3 and Ad #1 at 9). */
export const COMMUNITY_STRIP_LIST_AFTER_INDEX = 6;
/**
 * server-festa-major-sitemap.xml waits this long for its reads. A cold read
 * (after a deploy purges everything, or once a quiet festivity's cache entry
 * expires) is ~300 backend calls and took 78 s in production, far past what a
 * crawler waits; after the budget the sitemap lists only the calendar.
 */
export const FESTA_SITEMAP_READ_BUDGET_MS = 8000;
export const NEWS_FEED_READ_BUDGET_MS = 8000;

// Year range for sitemap/archive pages validation
export const MIN_VALID_YEAR = 2000;
export const MAX_VALID_YEAR = 2100;
// Keep safely under common CDN/body limits
export const MAX_TOTAL_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB target
export const PUBLISH_DRAFT_VERSION = 1;
export const PUBLISH_DRAFT_FENCE_VERSION = 1;
export const PUBLISH_DRAFT_TTL_MS = 7 * MS_PER_DAY;
export const PUBLISH_DRAFT_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
export const PUBLISH_DRAFT_AUTOSAVE_DELAY_MS = 600;
export const PUBLISH_RESUME_TTL_MS = 60 * 60 * 1000;
export const PUBLISH_RESUME_STORAGE_KEY = "publish-resume-v1";
export const PUBLISH_RESUME_PATH = "/publica?resume=1";
export const POSTER_SCAN_INTENT_STORAGE_KEY = "poster-scan-intent-v1";
export const POSTER_SCAN_INTENT_TTL_MS = 30 * 60 * 1000;
export const POST_PUBLISH_UPSELL_STORAGE_PREFIX = "esdeveniments:post_publish_upsell:";
export const POST_PUBLISH_UPSELL_TTL_MS = 60 * 60 * 1000;
export const PUBLISH_DRAFT_MAX_FORM_BYTES = 64 * 1024;
export const PUBLISH_DRAFT_MAX_COUNT = 5;
// Backend GET /api/events rejects size > 100 (400 Validation failed).
export const BACKEND_EVENTS_MAX_PAGE_SIZE = 100;
// Sitemap chunking: places per chunk to keep response sizes manageable
export const SITEMAP_PLACES_PER_CHUNK = 100;
// Events per /sitemap-events/N.xml chunk (capped at backend's max page size;
// 100 events × 3 locales = ~300 <url> entries per chunk)
export const SITEMAP_EVENTS_PER_CHUNK = BACKEND_EVENTS_MAX_PAGE_SIZE;
// Minimum event count for a place to get full date/category expansion in sitemap.
// Places below this threshold only get the base /[place] URL to avoid
// submitting thin/empty filtered pages that waste crawl budget.
//
// Tuned 2026-05-18 (10 → 40) from empirical GSC URL Inspection data:
// places with 11–13 events expanded into filter pages that Google refused as
// near-duplicates (69–100% event overlap with parent), bucketing them as
// "Crawled — currently not indexed". With parent page-size=12, only places
// with ≥40 events have enough depth for date/category filters to render a
// distinct subset of the parent.
export const SITEMAP_MIN_EVENTS_FOR_EXPANSION = 40;
// SSR page size for place listings. Expandable places (regions, catalunya,
// towns >= SITEMAP_MIN_EVENTS_FOR_EXPANSION) ship a richer first page so
// Googlebot indexes substantively unique content; thin places stay small to
// avoid amplifying fallback-content duplication. Used by app/[locale]/[place]/
// (and its [byDate]/[category] sub-pages) and matched by client pagination
// initialSize so "Load more" doesn't refetch already-rendered events.
export const SSR_EVENTS_SIZE_EXPANDABLE = 30;
export const SSR_EVENTS_SIZE_THIN = 12;
// Number of top categories to include in place sitemap expansion
export const SITEMAP_TOP_CATEGORIES_COUNT = 5;
export const EVENT_IMAGE_UPLOAD_TOO_LARGE_ERROR =
  "event_image_upload_too_large";
export const FORMDATA_PARSE_ERROR_SUBSTRING = "failed to parse body as formdata";
export const MAX_ORIGINAL_FILE_BYTES = 25 * 1024 * 1024; // Guardrail to avoid massive browser uploads (compression handles the rest)
// Any image: a JPEG/PNG-only list greys out WebP and blank-MIME photos in
// some Android galleries; prepareImageForUpload converts whatever the browser
// decodes. HEIC isn't named because iOS then hands over the HEIC instead of
// converting it to JPEG, and Chrome can't decode it.
export const IMAGE_UPLOAD_ACCEPT = "image/*";
// Sponsor banners go to Cloudinary; a JPEG/PNG under this is sent unchanged.
export const MAX_SPONSOR_IMAGE_BYTES = 5 * 1024 * 1024;
// Avatars show at 80 px; 1024 covers retina and any later larger slot.
export const MAX_AVATAR_BYTES = MAX_TOTAL_UPLOAD_BYTES;
export const AVATAR_MAX_DIMENSION = 1024;
export const AVATAR_MIN_DIMENSION = 256;
// Server-side Sharp target max edge for AI poster vision extraction.
export const POSTER_AI_MAX_DIMENSION = 1280;

export const BYTES_PER_MEGABYTE = 1024 * 1024;

export const formatMegabytesLabel = (bytes: number): string => {
  const value = bytes / BYTES_PER_MEGABYTE;
  return Number.isInteger(value) ? value.toString() : value.toFixed(1);
};

export const formatMegabytes = (bytes: number): string =>
  (bytes / BYTES_PER_MEGABYTE).toFixed(2);

export const MAX_UPLOAD_LIMIT_LABEL = formatMegabytesLabel(
  MAX_TOTAL_UPLOAD_BYTES,
);

export const MAX_ORIGINAL_LIMIT_LABEL = formatMegabytesLabel(
  MAX_ORIGINAL_FILE_BYTES,
);

const constantsLabelsByLocale: Record<AppLocale, any> = localeLabels.constants;

const defaultConstantsLabels = constantsLabelsByLocale[DEFAULT_LOCALE];

// Localized constants (sync for server components/tests) – default to Catalan
export const DAY_NAMES: string[] = defaultConstantsLabels.days as string[];
export const MONTH_NAMES: string[] = defaultConstantsLabels.months as string[];
export const MONTHS_URL: string[] =
  defaultConstantsLabels.monthsUrl as string[];
export function getDayNames(locale: AppLocale = DEFAULT_LOCALE): string[] {
  return (constantsLabelsByLocale[locale] ?? defaultConstantsLabels)
    .days as string[];
}

export function getMonthNames(locale: AppLocale = DEFAULT_LOCALE): string[] {
  return (constantsLabelsByLocale[locale] ?? defaultConstantsLabels)
    .months as string[];
}

export function getShortDayNames(locale: AppLocale = DEFAULT_LOCALE): string[] {
  return (constantsLabelsByLocale[locale] ?? defaultConstantsLabels)
    .daysShort as string[];
}

export function getShortMonthNames(
  locale: AppLocale = DEFAULT_LOCALE,
): string[] {
  return (constantsLabelsByLocale[locale] ?? defaultConstantsLabels)
    .monthsShort as string[];
}

export function getMonthUrlNames(locale: AppLocale = DEFAULT_LOCALE): string[] {
  return (constantsLabelsByLocale[locale] ?? defaultConstantsLabels)
    .monthsUrl as string[];
}

// Legacy category constants removed - API is now the source of truth

export const BYDATES: ByDateOption[] = [
  { value: "avui", labelKey: "today" },
  { value: "dema", labelKey: "tomorrow" },
  { value: "cap-de-setmana", labelKey: "weekend" },
  { value: "setmana", labelKey: "week" },
];

/**
 * Date range shortcuts that compute from/to dates client-side.
 * These populate from/to query params instead of byDate URL segments.
 */
function toYMD(d: Date): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: TIMEZONE_MADRID,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${day}`;
}

/** Create a Date representing "now" in Madrid local time (avoids wrong day at tz boundaries). */
export function nowInMadrid(): Date {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: TIMEZONE_MADRID,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === "year")?.value);
  const m = Number(parts.find((p) => p.type === "month")?.value) - 1;
  const d = Number(parts.find((p) => p.type === "day")?.value);
  return new Date(y, m, d, 12, 0, 0);
}

export const DATE_RANGE_SHORTCUTS: DateRangeShortcut[] = [
  {
    labelKey: "nextWeek",
    getRange: () => {
      const today = nowInMadrid();
      const dayOfWeek = today.getDay(); // 0=Sun
      const daysUntilNextMon = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
      const nextMon = new Date(today);
      nextMon.setDate(today.getDate() + daysUntilNextMon);
      const nextSun = new Date(nextMon);
      nextSun.setDate(nextMon.getDate() + 6);
      return { from: toYMD(nextMon), to: toYMD(nextSun) };
    },
  },
  {
    labelKey: "thisMonth",
    getRange: () => {
      const today = nowInMadrid();
      const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { from: toYMD(today), to: toYMD(lastDay) };
    },
  },
  {
    labelKey: "nextMonth",
    getRange: () => {
      const today = nowInMadrid();
      const firstDay = new Date(today.getFullYear(), today.getMonth() + 1, 1);
      const lastDay = new Date(today.getFullYear(), today.getMonth() + 2, 0);
      return { from: toYMD(firstDay), to: toYMD(lastDay) };
    },
  },
];

/**
 * Maps date slugs to their corresponding translation label keys.
 * Used for consistent date label resolution across the application.
 */
export const dateFunctions: { [key: string]: string } = {
  avui: "today",
  dema: "tomorrow",
  setmana: "week",
  "cap-de-setmana": "weekend",
};

/**
 * Type-safe helper to get date label key from slug.
 * Reuses dateFunctions to avoid duplication.
 */
export function getDateLabelKey(
  slug: string,
): "today" | "tomorrow" | "week" | "weekend" | undefined {
  const key = dateFunctions[slug];
  if (
    key === "today" ||
    key === "tomorrow" ||
    key === "week" ||
    key === "weekend"
  ) {
    return key;
  }
  return undefined;
}

export const DISTANCES: number[] = [5, 10, 25, 50, 100];

/**
 * Default filter value representing "all" (no filter applied)
 * Used for both category and date filters throughout the application
 */
export const DEFAULT_FILTER_VALUE = "tots";

/** Drops internal `"tots"` sentinel so callers only receive real filter slugs. */
export const omitDefaultFilterValue = (
  slug?: string | null,
): string | undefined =>
  slug && slug !== DEFAULT_FILTER_VALUE ? slug : undefined;

/** `?price=` URL value → backend `GET /events?free=` value. */
export const PRICE_FILTER_FREE_PARAM: Record<PriceFilterValue, boolean> = {
  gratis: true,
  pagament: false,
};

/**
 * Dynamic category support functions
 * These functions use dynamic categories when available, fallback to static
 */

/**
 * Get category names mapping from dynamic categories (API is source of truth)
 * @param categories - Dynamic categories from API
 * @returns Record mapping category slugs to display names
 */
export function getDynamicCategoryNamesMap(
  categories?: CategorySummaryResponseDTO[],
): Record<string, string> {
  if (categories && categories.length > 0) {
    // Create mapping from dynamic categories: slug -> name
    return categories.reduce(
      (acc, category) => {
        acc[category.slug] = category.name;
        return acc;
      },
      {} as Record<string, string>,
    );
  }

  // Return empty object if no categories available
  return {};
}

/**
 * Get search terms subset from dynamic categories (API is source of truth)
 * @param categories - Dynamic categories from API
 * @returns Array of category names for search
 */
export function getDynamicSearchTermsSubset(
  categories?: CategorySummaryResponseDTO[],
): string[] {
  if (categories && categories.length > 0) {
    // Return first 4 category names for search subset
    return categories.slice(0, 4).map((cat) => cat.name);
  }

  // Return empty array if no categories available
  return [];
}

/**
 * Check if we should use dynamic categories
 * This can be enhanced with feature flags in the future
 */
export function shouldUseDynamicCategories(): boolean {
  // For now, always try to use dynamic categories when available
  // Can be enhanced with environment variables or feature flags
  return true;
}

// Time tolerance constants for HMAC timestamp validation
// Configurable timestamp tolerances via environment variablesexport
export const FIVE_MINUTES_IN_MS = parseInt(
  process.env.HMAC_PAST_TOLERANCE_MS || "300000",
  10,
); // 5 minutes tolerance for past timestamps
export const ONE_MINUTE_IN_MS = parseInt(
  process.env.HMAC_FUTURE_TOLERANCE_MS || "60000",
  10,
); // 1 minute tolerance for future timestamps to account for clock skew

/**
 * DOS protection: limits on query parameters
 * These constants are used consistently across middleware and URL utilities
 * to prevent denial-of-service attacks via malicious query parameters.
 *
 * Since middleware runs first and validates/rejects requests, these limits
 * should be enforced at the edge. Internal utilities can use the same limits
 * for defensive validation and truncation.
 */
export const MAX_QUERY_STRING_LENGTH = 2048; // Total query string length
export const MAX_QUERY_PARAMS = 50; // Maximum number of query parameters
export const MAX_PARAM_VALUE_LENGTH = 500; // Maximum length of individual parameter value
export const MAX_PARAM_KEY_LENGTH = 100; // Maximum length of individual parameter key
export const MAX_TOTAL_VALUE_LENGTH = 10000; // Maximum total length of all parameter values combined (for truncation scenarios)

/**
 * Popular places for sponsor place selector quick-select chips
 * Centralized here for potential reuse in other sponsor-related components
 */
export const SPONSOR_POPULAR_PLACES = [
  { slug: "barcelona", name: "Barcelona", type: "town" as const },
  { slug: "girona", name: "Girona", type: "town" as const },
  { slug: "tarragona", name: "Tarragona", type: "town" as const },
  { slug: "lleida", name: "Lleida", type: "town" as const },
  { slug: "mataro", name: "Mataró", type: "town" as const },
  { slug: "sabadell", name: "Sabadell", type: "town" as const },
] as const;

/**
 * Sponsor banner image recommendations and validation thresholds.
 * These are soft guidelines - we don't block uploads, just warn users.
 * Banner displays at: mobile 100px height, desktop 120px height.
 * Recommended aspect ratio ~5:1 (width:height) for best visual results.
 */
export const SPONSOR_BANNER_IMAGE = {
  /** Recommended width in pixels for crisp display */
  RECOMMENDED_WIDTH: 728,
  /** Recommended height in pixels (5:1 aspect ratio) */
  RECOMMENDED_HEIGHT: 150,
  /** Minimum width before quality warning */
  MIN_WIDTH: 400,
  /** Minimum height before quality warning */
  MIN_HEIGHT: 80,
  /** Maximum width (larger is wasteful) */
  MAX_WIDTH: 2000,
  /** Maximum height (taller images waste space) */
  MAX_HEIGHT: 600,
  /** Ideal aspect ratio (width/height) */
  IDEAL_ASPECT_RATIO: 5,
  /** Acceptable aspect ratio range */
  MIN_ASPECT_RATIO: 3,
  MAX_ASPECT_RATIO: 8,
} as const;

/**
 * Color-coded category badge classes for event cards.
 * Single neutral badge style for category labels.
 * Keeps visual focus on event content — competitors (Eventbrite, Meetup,
 * Dice, Time Out) all use monochrome/neutral category indicators.
 */
export const CATEGORY_BADGE_COLOR = "bg-muted text-foreground-strong";
// "See all" link next to a section heading (home categories, latest news).
export const SEE_ALL_LINK_CLASS =
  "flex-center gap-1 body-small text-primary hover:text-primary/80 transition-interactive whitespace-nowrap";

// Keeps AdSense vignettes off in-app links. On a client-side navigation the
// vignette closes after Next has scrolled the new page to the top, then
// restores the previous page's scroll position onto it. AdSense reads this
// attribute on the clicked <a> only, never on its ancestors.
// https://support.google.com/adsense/answer/17016693
export const NO_VIGNETTE_LINK_ATTRS = {
  "data-google-vignette": "false",
} as const;

// Inline <head> script that turns off React's SSR reveal throttle. React 19.2
// sets `$RT` on the first frame after the shell, then holds every streamed
// boundary until `$RT + 300 ms` (`$RC` in react-dom-server). Our shell paints
// the navbar and a skeleton, so content that is ready sooner waited up to
// 300 ms: LCP -170 to -250 ms without it, same CLS and TBT
// (docs/performance/baselines.md, 2026-11-05). While `$RT` reads as
// undefined, `$RC` reveals on the next animation frame, still batching
// boundaries that arrive in the same frame. A hidden tab runs no animation
// frames, so there `$RT` keeps React's value and its setTimeout path.
// test/react-reveal-throttle.test.ts fails if React changes this contract.
export const REVEAL_THROTTLE_OFF_SCRIPT =
  '(function(){var t;Object.defineProperty(window,"$RT",{get:function(){return document.hidden?t:void 0},set:function(v){t=v}})})();';

// The navbar reserves room for the avatar or for the "Entra" button while
// auth loads. This inline <head> script marks <html data-signed-in> before
// the first paint when this browser showed the avatar last time (NavbarClient
// stores the key; logout clears it), so the slot already has the right width.
// It's wrong only on the first page after a login: one shift, then it's right.
export const SIGNED_IN_HINT_KEY = "esdeveniments:signed-in";
export const SIGNED_IN_HINT_SCRIPT = `try{if(localStorage.getItem("${SIGNED_IN_HINT_KEY}"))document.documentElement.setAttribute("data-signed-in","")}catch(e){}`;

export const NEWS_RETRY_AFTER_SECONDS = 30;
export const NO_STORE_CACHE_CONTROL = "private, no-store";

export const PUBLIC_API_VERSION = "1";

// Our entry in the official MCP Registry (cat.esdeveniments/esdeveniments).
export const MCP_REGISTRY_URL =
  "https://registry.modelcontextprotocol.io/v0.1/servers?search=cat.esdeveniments%2Fesdeveniments";

// Fair-use read limit we publish for the public API. /mcp enforces its own limit, below.
export const PUBLIC_RATE_LIMIT_PER_MINUTE = 60;
export const PUBLIC_RATE_LIMIT_TEXT = `Fair use: stay under ${PUBLIC_RATE_LIMIT_PER_MINUTE} requests per minute per IP on the public API.`;

// Shared host IPs (Anthropic, OpenAI) carry many users, so /mcp allows more
// per IP than the public API and adds a cap for the whole container.
export const MCP_RATE_LIMIT_PER_MINUTE = 240;
export const MCP_RATE_LIMIT_TOTAL_PER_MINUTE = 900;
export const MCP_RATE_LIMIT_TEXT = `Fair use: up to ${MCP_RATE_LIMIT_PER_MINUTE} requests per minute per IP and ${MCP_RATE_LIMIT_TOTAL_PER_MINUTE} per minute in total. /mcp enforces both with HTTP 429 and a Retry-After header.`;

export const MCP_PROTOCOL_VERSION = "2025-11-25";

export const MCP_APP_SDK_VERSION = "2.0.4";
export const MCP_APP_BUNDLE_PATH = `/static/ext-apps-v${MCP_APP_SDK_VERSION}/app-with-deps.js`;
export const MCP_CARD_SEARCH_URI = "ui://esdeveniments-cat/events-search/v1";
export const MCP_CARD_DETAIL_URI = "ui://esdeveniments-cat/event-detail/v1";
export const MCP_CARD_MIME_TYPE = "text/html;profile=mcp-app";

export const CLAUDE_CONNECTOR_DIRECTORY_URL =
  "https://claude.ai/directory/esdeveniments-cat";
export const CHATGPT_PLUGIN_DIRECTORY_URL =
  "https://chatgpt.com/plugins/plugin_asdk_app_6b1854b13f6881918fceca008f883f2b";

// OpenAI domain-verification token served at /.well-known/openai-apps-challenge.
export const OPENAI_APPS_CHALLENGE_TOKEN =
  "Md7_obvbfHttKa9F0E9D4xWqDFOipCjpfYSXeZRHNkQ";
