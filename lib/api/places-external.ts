import { fetchWithHmac } from "./fetch-wrapper";
import { fetchBackendJsonResult } from "./detail-external";
import { getApiUrl } from "@utils/api-helpers";
import type { PlaceResponseDTO } from "types/api/place";
import type { SafeFetchResult } from "types/fetch";
import { parsePlace, parsePlaces } from "lib/validation/place";

// IMPORTANT: Do NOT add `next: { revalidate }` to external fetches.
// This creates a separate cache entry for every unique URL.
// Use `cache: "no-store"` (fetchWithHmac default) to avoid unbounded cache growth.
// Internal API routes handle caching via Cache-Control headers instead.

const MAX_PLACE_SLUG_LENGTH = 80;
const MIN_NON_HYPHENATED_SUSPICIOUS_LENGTH = 18;
const NULL_PLACEHOLDER_TOKEN = /(?:^|-)null(?:$|-)/;

export function isSuspiciousPlaceSlug(rawSlug: string): boolean {
  const slug = rawSlug.trim().toLowerCase();
  if (slug.length === 0) return true;

  // Hard safety limits (avoid pathological upstream calls)
  if (slug.length > MAX_PLACE_SLUG_LENGTH) return true;

  // Only allow canonical-ish slug characters for backend lookups
  if (!/^[a-z0-9-]+$/.test(slug)) return true;

  // Bots often try very long, hyphen-less concatenations.
  // Canonical multi-word places should be hyphenated.
  if (!slug.includes("-") && slug.length >= MIN_NON_HYPHENATED_SUSPICIOUS_LENGTH)
    return true;

  // Obvious placeholder-ish values ("nulles" is a real town in Alt Camp)
  if (slug.includes("undefined") || NULL_PLACEHOLDER_TOKEN.test(slug))
    return true;

  return false;
}

export async function fetchPlaceBySlugExternal(
  slug: string,
  { signal }: Pick<RequestInit, "signal"> = {}
): Promise<PlaceResponseDTO | null> {
  // "catalunya" is a frontend-only SEO concept, not a real place in the backend
  // Return null early to avoid unnecessary API calls
  // Bot-style slugs never reach the backend.
  if (slug === "catalunya" || isSuspiciousPlaceSlug(slug)) {
    return null;
  }

  const api = getApiUrl();
  try {
    const encodedSlug = encodeURIComponent(slug);
    // No `next: { revalidate }` - uses no-store to avoid cache explosion
    const res = await fetchWithHmac(`${api}/places/${encodedSlug}`, { signal });
    if (res.status === 404) {
      // Place definitively doesn't exist - return null to signal not found
      return null;
    }
    if (!res.ok) {
      // Other HTTP errors (500, etc.) - throw to distinguish from 404
      console.error("fetchPlaceBySlugExternal:", slug, "HTTP", res.status);
      throw new Error(`Failed to fetch place ${slug}: HTTP ${res.status}`);
    }
    const json = await res.json();
    const place = parsePlace(json);
    // An invalid 200 is a failure, not "not found": throw so it is not cached.
    if (!place) throw new Error(`Invalid place payload for ${slug} (HTTP 200)`);
    return place;
  } catch (error) {
    // Network errors or other exceptions - rethrow to distinguish from 404
    // Only log if it's not already an Error with message (to avoid double logging)
    if (error instanceof Error && error.message.includes("HTTP")) {
      throw error; // Re-throw HTTP errors
    }
    console.error("fetchPlaceBySlugExternal:", slug, "failed", error);
    throw new Error(`Network error fetching place ${slug}: ${error}`, {
      cause: error,
    });
  }
}

// globalKey of the place-list cache that lib/api/places.ts and proxy.ts share.
// Here, not in utils/constants.ts, so the proxy bundle doesn't pull in
// next-intl and the locale labels with it.
export const PLACES_LIST_CACHE_KEY = "places:aggregated";

// skipConnection: for the startup warm-up (instrumentation.ts), which runs
// outside a request, where connection() throws.
export async function fetchPlacesAggregatedExternalResult({
  signal,
  skipConnection,
}: Pick<RequestInit, "signal"> & { skipConnection?: boolean } = {}): Promise<
  SafeFetchResult<PlaceResponseDTO[]>
> {
  const api = getApiUrl();
  const endpoints: Array<{ path: string; type: "REGION" | "CITY" }> = [
    { path: "/places/regions", type: "REGION" },
    { path: "/places/cities", type: "CITY" },
  ];
  // Both endpoints must succeed so a partial list is never cached or served.
  const results = await Promise.all(
    endpoints.map(({ path, type }) =>
      fetchBackendJsonResult<PlaceResponseDTO[]>(
        `${api}${path}`,
        (json) => {
          if (!Array.isArray(json)) return null;
          const placesWithType = json.map((place: unknown) => ({
            ...(place as Record<string, unknown>),
            type,
          }));
          const places = parsePlaces(placesWithType);
          // parsePlaces returns [] for an invalid payload; only a real [] is empty.
          if (placesWithType.length > 0 && places.length === 0) return null;
          return places;
        },
        `fetchPlacesAggregatedExternal (${path})`,
        { signal, skipConnection },
      ),
    ),
  );
  const failed = results.find((result) => !result.data);
  if (failed) {
    return {
      data: null,
      error: failed.error,
      status: failed.status ?? 502,
    };
  }
  const map = new Map<string, PlaceResponseDTO>();
  for (const result of results) {
    for (const p of result.data!) {
      if (!map.has(p.slug)) map.set(p.slug, p);
    }
  }
  return { data: Array.from(map.values()), error: null, status: 200 };
}

export async function fetchPlacesAggregatedExternal(
  options: Pick<RequestInit, "signal"> & { skipConnection?: boolean } = {},
): Promise<PlaceResponseDTO[]> {
  const result = await fetchPlacesAggregatedExternalResult(options);
  if (!result.data) {
    throw Object.assign(
      result.error ?? new Error("fetchPlacesAggregatedExternal: failed"),
      { status: result.status ?? 502 },
    );
  }
  return result.data;
}
