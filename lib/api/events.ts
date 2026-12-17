import { cache } from "react";
import { connection } from "next/server";
import { captureException } from "@sentry/nextjs";
import { formatMegabytes } from "@utils/constants";
import { getValidAccessToken } from "@utils/auth-cookies";
import { fetchWithHmac } from "./fetch-wrapper";
import { decodeSafeJwtClaims } from "./users-external";
import {
  buildEventsQuery,
  getApiUrl,
  isApiUrlConfigured,
  emptyPagedResponse,
} from "@utils/api-helpers";
import { slugifySegment } from "@utils/string-helpers";
import { eventsTag, eventsCategorizedTag, eventTag } from "@lib/cache/tags";
import { eventDetailCache } from "@lib/cache/event-detail-cache";
import type { ServerReaderOptions } from "types/api/internal";
import { cacheLife, cacheTag } from "next/cache";
import { getErrorStatus } from "@utils/error-status";
import { markEventReadFailed } from "./event-outage";
import { reportCachedReadFailure } from "./report-cached-read";
import { parseCategorizedEvents, parsePagedEvents } from "@lib/validation/event";
import {
  fetchCategorizedEventsExternal,
  fetchEventBySlug as fetchEventBySlugExternal,
  fetchEventsExternalResult,
} from "./events-external";
import { getSanitizedErrorMessage } from "@utils/api-error-handler";
import {
  EVENT_IMAGE_UPLOAD_TOO_LARGE_ERROR,
  MAX_TOTAL_UPLOAD_BYTES,
} from "@utils/constants";
import { getCreateEventHttpAlertLevel } from "@utils/publica-analytics";
import {
  PUBLISH_ALERT_IMMEDIATE,
  PUBLISH_ALERT_TAG,
} from "@utils/sentry-helpers";
import { filterActiveEvents } from "@utils/event-helpers";
import {
  ListEvent,
  EventSummaryResponseDTO,
  AdEvent,
  CategorizedEvents,
  EventDetailResponseDTO,
  EventUpdateRequestDTO,
  EventCreateRequestDTO,
  PagedResponseDTO,
  E2EEventExtras,
  GlobalWithE2EStore,
} from "types/api/event";
import { FetchEventsParams } from "types/event";
import type { UploadImageResponse } from "types/upload";
import { isE2ETestMode } from "@utils/env";
import { UploadImageResponseSchema } from "@lib/validation/upload";

const getE2EGlobal = (): GlobalWithE2EStore => globalThis as GlobalWithE2EStore;

const e2eEventsStore = isE2ETestMode
  ? (getE2EGlobal().__E2E_EVENTS__ ??
    (getE2EGlobal().__E2E_EVENTS__ = new Map<string, EventDetailResponseDTO>()))
  : null;

/**
 * Shared guard for authenticated endpoints: validates API URL and auth cookie.
 * `forceRefresh` renews a token the backend already rejected.
 */
export async function requireAuth({
  forceRefresh = false,
}: { forceRefresh?: boolean } = {}): Promise<{ apiUrl: string; authToken: string }> {
  if (!isApiUrlConfigured()) {
    throw new Error(
      "NEXT_PUBLIC_API_URL is not set — refusing to run mutation against default production URL",
    );
  }
  const authToken = await getValidAccessToken({ forceRefresh });
  if (!authToken) {
    const err = Object.assign(new Error("Authentication required"), {
      status: 401,
      authSource: "session",
    });
    throw err;
  }
  return { apiUrl: getApiUrl(), authToken };
}

const ensureImageWithinLimit = (imageFile: File, maxBytes = MAX_TOTAL_UPLOAD_BYTES) => {
  if (imageFile.size > maxBytes) {
    console.warn(
      `ensureImageWithinLimit: image ${formatMegabytes(
        imageFile.size,
      )}MB exceeds limit ${formatMegabytes(maxBytes)}MB`,
    );
    throw new Error(EVENT_IMAGE_UPLOAD_TOO_LARGE_ERROR);
  }
};

async function fetchEventsInternal(
  params: FetchEventsParams,
): Promise<PagedResponseDTO<EventSummaryResponseDTO>> {
  const { data, error } = await fetchEventsExternalResult(params);
  if (data) return data;
  captureException(error ?? new Error("fetchEvents: no data"), {
    tags: { section: "events-fetch", fallback: "external-fetch-failed" },
    extra: { params },
  });
  return emptyPagedResponse(params.page ?? 0, params.size ?? 12);
}

export const fetchEvents = cache(fetchEventsInternal);

// fetchEvents is not cached (no-store, so each query does not get its own
// fetch-cache entry), and every listing render waits for the backend. This
// reader caches one events page per query
// (no locale in it) in the shared cache handler. It throws on failure so an
// error is never cached; fetchEventsCached then falls back to fetchEvents.
const CACHED_EVENTS_TIMEOUT_MS = 8000;

async function getCachedEventsPage(
  query: string,
): Promise<PagedResponseDTO<EventSummaryResponseDTO>> {
  "use cache";
  cacheTag(eventsTag);
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  return reportCachedReadFailure(
    async () => {
      const res = await fetchWithHmac(`${getApiUrl()}/events?${query}`, {
        skipConnection: true,
        timeout: CACHED_EVENTS_TIMEOUT_MS,
      });
      if (!res.ok) throw new Error(`getCachedEventsPage: HTTP ${res.status}`);
      const page = parsePagedEvents(await res.json());
      if (!page) throw new Error("getCachedEventsPage: invalid payload");
      return page;
    },
    {
      tags: { section: "events-fetch", fallback: "cached-read-failed" },
      extra: { query },
    },
  );
}

export async function fetchEventsCached(
  params: FetchEventsParams,
): Promise<PagedResponseDTO<EventSummaryResponseDTO>> {
  // performance.now(), not Date.now(): a clock read before the cached read
  // blocks the listing's prerender under cacheComponents. It only times it.
  const startedAt = performance.now();
  try {
    return await getCachedEventsPage(buildEventsQuery(params).toString());
  } catch {
    // The failure is reported in getCachedEventsPage; here it has lost its
    // message. Errors thrown inside "use cache" also reach us without their
    // type in production, so detect a timeout by the time spent. A retry would
    // only time out again and double the wait on each fallback stage.
    if (performance.now() - startedAt >= CACHED_EVENTS_TIMEOUT_MS) {
      return emptyPagedResponse(params.page ?? 0, params.size ?? 12);
    }
    return fetchEvents(params);
  }
}

export async function fetchEventBySlug(
  fullSlug: string,
  options: ServerReaderOptions = {},
): Promise<EventDetailResponseDTO | null> {
  if (isE2ETestMode && e2eEventsStore?.has(fullSlug)) {
    return e2eEventsStore.get(fullSlug) ?? null;
  }
  // Keep the request-time signal fetchWithHmac gives on a cache miss so a
  // warm cache cannot change what Next prerenders; callers inside "use cache"
  // pass skipConnection: true because connection() throws there. Keep this
  // outside try/catch so Next's prerender dynamic rejection propagates cleanly
  // and never increments the outage circuit breaker.
  if (!options.skipConnection) await connection();
  try {
    const event = await eventDetailCache(fullSlug, () =>
      fetchEventBySlugExternal(fullSlug, { skipConnection: true }),
    );
    if (!event) {
      console.warn(
        `fetchEventBySlug: Event not found (404) for slug: ${fullSlug}`,
      );
      return null;
    }
    return event;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(
      `Error fetching event by slug for ${fullSlug}:`,
      errorMessage,
    );
    // A 4xx is about this URL, not the backend: it never counts as an outage.
    const status = getErrorStatus(error);
    if (status === undefined || status >= 500) markEventReadFailed(fullSlug);
    // Transient failure: re-throw for cached metadata readers so the error is
    // not cached as a null (a real 404/400 returned above, which is fine to cache).
    if (options.throwOnError) {
      throw error instanceof Error ? error : new Error(errorMessage);
    }
    return null;
  }
}

export async function fetchEventBySlugWithStatus(fullSlug: string): Promise<{
  event: EventDetailResponseDTO | null;
  notFound: boolean;
}> {
  if (isE2ETestMode && e2eEventsStore?.has(fullSlug)) {
    return { event: e2eEventsStore.get(fullSlug) ?? null, notFound: false };
  }

  await connection();
  try {
    const event = await eventDetailCache(fullSlug, () =>
      fetchEventBySlugExternal(fullSlug, { skipConnection: true }),
    );
    if (!event) {
      console.warn(
        `fetchEventBySlugWithStatus: Event not found (404) for slug: ${fullSlug}`,
      );
      return { event: null, notFound: true };
    }
    return { event, notFound: false };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(
      `Error fetching event by slug for ${fullSlug}:`,
      errorMessage,
    );
    return { event: null, notFound: false };
  }
}

// Cached reader for the event page and its metadata: calls the external
// backend wrapper directly (through the shared in-process eventDetailCache)
// with skipConnection: true so both stay prerenderable under cacheComponents
// without looping back through our own Cloudflare/origin /api/events/[slug].
export async function getCachedEventBySlug(
  slug: string,
): Promise<EventDetailResponseDTO | null> {
  "use cache";
  // cacheComponents: metadata must read CACHED data to be prerenderable. React
  // cache() is only request memoization, so a revalidated fetch under it still
  // counts as runtime I/O → no static shell → PPR resume mismatch. "use cache"
  // marks it cached; skipConnection keeps connection() out (forbidden here).
  cacheTag(eventsTag, eventTag(slug));
  const event = await fetchEventBySlug(slug, {
    skipConnection: true,
    throwOnError: true,
  });
  if (!event) {
    // Genuine 404 (or malformed 400 slug): cache briefly so a newly-created
    // event isn't stuck on "not found" metadata for hours. "minutes" not
    // "seconds" — seconds is a PPR dynamic hole and would re-break the static
    // shell.
    cacheLife("minutes");
    return null;
  }
  cacheLife("hours");
  return event;
}

export async function updateEventById(
  id: string,
  data: EventUpdateRequestDTO,
): Promise<EventDetailResponseDTO> {
  const { apiUrl, authToken } = await requireAuth();

  const response = await fetchWithHmac(
    `${apiUrl}/events/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(data),
      skipBodySigning: true,
    },
  );
  if (!response.ok) {
    const errorText = await response.text();
    console.error("updateEventById: error response:", errorText);
    throw new Error(
      `HTTP error! status: ${response.status}, body: ${errorText}`,
    );
  }
  return response.json();
}

export async function deleteEventById(id: string): Promise<void> {
  const { apiUrl, authToken } = await requireAuth();

  const response = await fetchWithHmac(
    `${apiUrl}/events/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
      skipBodySigning: true,
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error("deleteEventById: error response:", errorText);
    throw new Error(
      `HTTP error! status: ${response.status}, body: ${errorText}`,
    );
  }
}

/**
 * POST /events is multipart: an `event` part (JSON, must be typed
 * application/json or the backend answers 415) and an optional `imageFile`.
 * fetch sets the multipart Content-Type with its boundary; never set it here.
 */
export function buildCreateEventFormData(
  data: EventCreateRequestDTO,
  imageFile?: File | null,
): FormData {
  const formData = new FormData();
  formData.append(
    "event",
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  if (imageFile) {
    formData.append("imageFile", imageFile);
  }
  return formData;
}

export async function createEvent(
  data: EventCreateRequestDTO,
  imageFile?: File | null,
  e2eExtras?: E2EEventExtras,
  draftId?: string,
): Promise<EventDetailResponseDTO> {
  if (imageFile) {
    ensureImageWithinLimit(imageFile);
  }

  if (isE2ETestMode && e2eEventsStore) {
    return createE2EEvent(data, imageFile, e2eExtras);
  }

  const captureCreateEventFailure = (error: unknown, failureKind: string) =>
    captureException(error, {
      tags: {
        section: "events-mutation",
        endpoint: "createEvent",
        failureKind,
        [PUBLISH_ALERT_TAG]: PUBLISH_ALERT_IMMEDIATE,
        ...(draftId ? { draft_id: draftId } : {}),
      },
    });

  let auth: { apiUrl: string; authToken: string };
  try {
    auth = await requireAuth();
  } catch (error) {
    if (getErrorStatus(error) !== 401) {
      captureCreateEventFailure(error, "auth-config");
    }
    throw error;
  }

  let response: Response;
  try {
    response = await fetchWithHmac(`${auth.apiUrl}/events`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${auth.authToken}`,
      },
      body: buildCreateEventFormData(data, imageFile),
    });
  } catch (error) {
    captureCreateEventFailure(error, "network");
    throw error;
  }

  if (!response.ok) {
    const errorText = await response.text().catch(() => "<unreadable>");
    // 2026-07-26 round-5 diagnostic: mirror getAuthenticatedUserExternal so
    // server-side logs (and Sentry) expose the redacted JWT iss/aud/exp/sub
    // the backend actually rejected. Lets us tell "stale audience" (401) from
    // "profile incomplete" (403) without a second round-trip.
    const safeClaims = decodeSafeJwtClaims(auth.authToken);
    const publishAlert = getCreateEventHttpAlertLevel(response.status);
    // The backend error body can echo back submitted event fields (title,
    // description, url, ...) in validation messages, or leak internal
    // details in an unexpected failure — keep the raw body in the
    // server-side console.error below, but don't forward it to Sentry
    // (a third-party service). Status + length are enough to diagnose from
    // there; the full body is still one grep away in the app's own logs.
    captureException(
      new Error(`createEvent: HTTP ${response.status}`),
      {
        tags: {
          section: "events-mutation",
          endpoint: "createEvent",
          httpStatus: String(response.status),
          ...(draftId ? { draft_id: draftId } : {}),
          ...(publishAlert ? { [PUBLISH_ALERT_TAG]: publishAlert } : {}),
        },
        extra: {
          status: response.status,
          bodyLength: errorText.length,
          accessTokenClaims: safeClaims,
        },
      },
    );
    // 2026-07-26 round-10 (mirror of uploadEventImage): surface the
    // WWW-Authenticate header so Spring's resource-server rejection reason
    // (RFC 6750) is one-grep root-caused. The body's empty on resource-server
    // failures; the header names invalid_token / insufficient_scope / etc.
    console.error(
      `createEvent: HTTP ${response.status} \u2014 body=${errorText.slice(0, 200)} \u2014 www-authenticate=${response.headers.get("www-authenticate") ?? "<none>"} \u2014 access_token=${safeClaims}`,
    );
    // Attach `.status` so callers (actions.ts) can distinguish 401 (stale
    // Bearer) from 403 (profileCompleted gate) and route accordingly.
    const err = Object.assign(
      new Error(`HTTP error! status: ${response.status}, body: ${errorText}`),
      { status: response.status },
    );
    throw err;
  }

  try {
    return await response.json();
  } catch (error) {
    captureCreateEventFailure(error, "invalid-json");
    throw error;
  }
}

/** PUT /events/{uuid}/image — replaces the cover. Owner or admin only. */
export async function replaceEventImage(
  eventId: string,
  imageFile: File,
): Promise<UploadImageResponse> {
  ensureImageWithinLimit(imageFile);
  if (isE2ETestMode) {
    return { url: `https://example.com/${imageFile.name}`, publicId: "e2e-image" };
  }
  const { apiUrl, authToken } = await requireAuth();

  const formData = new FormData();
  formData.append("imageFile", imageFile);
  const response = await fetchWithHmac(
    `${apiUrl}/events/${encodeURIComponent(eventId)}/image`,
    {
      method: "PUT",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: formData,
    },
  );
  if (!response.ok) {
    const errorText = await response.text().catch(() => "<unreadable>");
    console.error(
      `replaceEventImage: HTTP ${response.status} -- body=${errorText.slice(0, 200)}`,
    );
    if (response.status === 413) {
      throw new Error(EVENT_IMAGE_UPLOAD_TOO_LARGE_ERROR);
    }
    throw Object.assign(
      new Error(`HTTP error! status: ${response.status}`),
      { status: response.status },
    );
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch (cause) {
    throw new Error("Event image replace returned an invalid response", { cause });
  }
  const parsed = UploadImageResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Event image replace returned an invalid response", { cause: parsed.error });
  }
  return parsed.data;
}

/** DELETE /events/{uuid}/image — removes the cover (imageUrl becomes null). */
export async function deleteEventImage(eventId: string): Promise<void> {
  if (isE2ETestMode) return;
  const { apiUrl, authToken } = await requireAuth();

  const response = await fetchWithHmac(
    `${apiUrl}/events/${encodeURIComponent(eventId)}/image`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${authToken}` },
      skipBodySigning: true,
    },
  );
  if (!response.ok) {
    const errorText = await response.text().catch(() => "<unreadable>");
    console.error(
      `deleteEventImage: HTTP ${response.status} -- body=${errorText.slice(0, 200)}`,
    );
    throw Object.assign(
      new Error(`HTTP error! status: ${response.status}`),
      { status: response.status },
    );
  }
}

function createE2EEvent(
  data: EventCreateRequestDTO,
  imageFile: File | null | undefined,
  extras?: E2EEventExtras,
): EventDetailResponseDTO {
  const slug = `e2e-event-${Date.now()}`;
  const safeCityId = data.cityId || 1;
  const safeRegionId = data.regionId || 1;

  const fallbackCity = extras?.city ?? {
    id: safeCityId,
    name: `Ciutat ${safeCityId}`,
    slug: slugifySegment(`ciutat-${safeCityId}`),
    latitude: 41.3851,
    longitude: 2.1734,
    postalCode: "08001",
    rssFeed: null,
    enabled: true,
  };

  const fallbackRegion = extras?.region ?? {
    id: safeRegionId,
    name: `Region ${safeRegionId}`,
    slug: slugifySegment(`regio-${safeRegionId}`),
  };

  const fallbackProvince = extras?.province ?? {
    id: fallbackRegion.id,
    name: fallbackRegion.name,
    slug: fallbackRegion.slug,
  };

  const categories =
    extras?.categories && extras.categories.length > 0
      ? extras.categories
      : data.categories.map((id, index) => ({
          id,
          name: `Categoria ${id || index + 1}`,
          slug: `categoria-${id || index + 1}`,
        }));

  const event: EventDetailResponseDTO = {
    id: slug,
    hash: `hash-${slug}`,
    slug,
    title: data.title,
    isPromoted: false,
    url: data.url,
    description: data.description,
    imageUrl: imageFile ? `https://example.com/${imageFile.name}` : null,
    startDate: data.startDate,
    startTime: data.startTime,
    endDate: data.endDate,
    endTime: data.endTime,
    location: data.location,
    price: data.price,
    visits: 0,
    origin: "MANUAL",
    ...(extras?.owner ? { owner: extras.owner } : {}),
    city: fallbackCity,
    region: fallbackRegion,
    province: fallbackProvince,
    categories,
    relatedEvents: [],
    metaTitle: data.title,
    metaDescription: data.description,
  };

  e2eEventsStore?.set(slug, event);
  return event;
}

/**
 * Fetch events categorized by category straight from the backend (no-store
 * fallback; `/` uses `getCategorizedEventsCached`).
 */
export async function fetchCategorizedEvents(
  maxEventsPerCategory?: number,
): Promise<CategorizedEvents> {
  try {
    const data = await fetchCategorizedEventsExternal(maxEventsPerCategory);
    if (Object.keys(data).length > 0) {
      return data;
    }
    console.error("fetchCategorizedEvents: validation failed or empty");
  } catch (e) {
    console.error(
      "fetchCategorizedEvents: external fetch failed:",
      getSanitizedErrorMessage(e),
    );
  }
  return isE2ETestMode ? buildE2EFallbackCategorizedEvents() : {};
}

// Cached wrapper to deduplicate categorized events within the same request
// Mirrors existing pattern used for events/news slugs
export const getCategorizedEvents = cache(fetchCategorizedEvents);

async function getCachedCategorizedEvents(
  maxEventsPerCategory?: number,
): Promise<CategorizedEvents> {
  "use cache";
  cacheTag(eventsTag, eventsCategorizedTag);
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  return reportCachedReadFailure(
    async () => {
      const params = new URLSearchParams();
      if (maxEventsPerCategory !== undefined) {
        params.append("maxEventsPerCategory", String(maxEventsPerCategory));
      }
      const url = `${getApiUrl()}/events/categorized${params.toString() ? `?${params}` : ""}`;
      const res = await fetchWithHmac(url, {
        skipConnection: true,
        timeout: CACHED_EVENTS_TIMEOUT_MS,
      });
      if (!res.ok) {
        throw new Error(`getCachedCategorizedEvents: HTTP ${res.status}`);
      }
      const data = parseCategorizedEvents(await res.json());
      if (!data || Object.keys(data).length === 0) {
        throw new Error("getCachedCategorizedEvents: invalid or empty payload");
      }
      return data;
    },
    {
      tags: {
        section: "events-categorized-fetch",
        fallback: "cached-read-failed",
      },
      extra: { maxEventsPerCategory },
    },
  );
}

export async function fetchCategorizedEventsCached(
  maxEventsPerCategory?: number,
): Promise<CategorizedEvents> {
  const startedAt = performance.now();
  try {
    return await getCachedCategorizedEvents(maxEventsPerCategory);
  } catch {
    if (performance.now() - startedAt >= CACHED_EVENTS_TIMEOUT_MS) {
      return isE2ETestMode ? buildE2EFallbackCategorizedEvents() : {};
    }
    return fetchCategorizedEvents(maxEventsPerCategory);
  }
}

export const getCategorizedEventsCached = cache(fetchCategorizedEventsCached);

function buildE2EFallbackCategorizedEvents(): CategorizedEvents {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const placeholderEvent: EventSummaryResponseDTO = {
    id: "e2e-fallback",
    hash: "e2e-fallback",
    slug: "e2e-fallback",
    title: "Esdeveniment de prova E2E",
    isPromoted: false,
    url: "https://example.com",
    description: "Esdeveniment de prova per a E2E.",
    imageUrl: "https://via.placeholder.com/800x600",
    startDate: now.toISOString(),
    startTime: null,
    endDate: tomorrow.toISOString(),
    endTime: null,
    location: "Barcelona",
    visits: 0,
    origin: "MANUAL",
    city: {
      id: 1,
      name: "Barcelona",
      slug: "barcelona",
      latitude: 41.3851,
      longitude: 2.1734,
      postalCode: "08001",
      rssFeed: null,
      enabled: true,
    },
    region: { id: 1, name: "Barcelona", slug: "barcelona" },
    province: { id: 1, name: "Barcelona", slug: "barcelona" },
    categories: [
      {
        id: 1,
        name: "música",
        slug: "musica",
      },
    ],
  };

  return {
    musica: [placeholderEvent],
  };
}

/**
 * Filter out past events from an array of events.
 * Delegates to the shared filterActiveEvents helper to keep logic aligned.
 */
export function filterPastEvents(
  events: EventSummaryResponseDTO[],
): EventSummaryResponseDTO[] {
  return filterActiveEvents(events);
}

/**
 * Insert ads at deterministic positions in the event list.
 * Uses fixed spacing instead of Math.random() to ensure the component tree
 * is identical across renders — required for cacheComponents (RSC resumption).
 */
function insertAdsDeterministic(
  events: EventSummaryResponseDTO[],
  ads: AdEvent[],
  spacing = 5,
  startFrom = 3,
): ListEvent[] {
  const result: ListEvent[] = [...events];

  ads.forEach((ad, i) => {
    // Fixed position: startFrom + i * spacing, adjusted for prior insertions
    const index = startFrom + i * (spacing + 1);
    if (index <= result.length) {
      result.splice(index, 0, ad);
    }
  });

  return result;
}

export function insertAds(
  events: EventSummaryResponseDTO[],
  adFrequencyRatio = 4, // 1 ad per 4 events, matching old behavior
): ListEvent[] {
  if (!events.length) {
    return [];
  }

  // Create ad events similar to old implementation
  const numberOfAds = Math.ceil(events.length / adFrequencyRatio);
  const ads: AdEvent[] = Array.from(
    { length: numberOfAds },
    (_, i) =>
      ({
        isAd: true,
        id: `ad-${i}`,
        images: [],
        location: "",
        slug: "",
      }) as AdEvent,
  );

  return insertAdsDeterministic(events, ads);
}

// Re-export for backward compatibility
export type { E2EEventExtras } from "types/api/event";
