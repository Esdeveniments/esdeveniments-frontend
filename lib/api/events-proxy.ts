import { createKeyedCache } from "@lib/api/cache";
import { PROXY_LIST_TTL_MS, PROXY_TIMEOUT_MS } from "@lib/api/proxy-list";
import { isApiUrlConfigured } from "@utils/api-helpers";
import { isExpiredEventDates } from "@utils/event-helpers";
import {
  isTownIndexableFromEditions,
  FESTA_MAJOR_KIND,
  festaEditionRange,
} from "@utils/festa-major-hub";
import { madridTodayYmd } from "@lib/dates";
import { fetchEventBySlug } from "./events-external";
import { fetchFestesExternal } from "./festes-external";

// An expired act stays expired, so an answer can be kept as long as the lists.
const { cache: expiredFestaActTownCache } = createKeyedCache<string | null>(
  PROXY_LIST_TTL_MS,
  { maxEntries: 5000 },
);

// The hub check is per town, not per event: one editions list a TTL.
const { cache: townHubIndexableCache } = createKeyedCache<boolean>(
  PROXY_LIST_TTL_MS,
  { maxEntries: 500 },
);

/**
 * Whether the town's festa hub is indexable (2-year hysteresis). Fails open:
 * a backend error leaves the hub indexable so the redirect behaves as before.
 */
function isTownFestaHubIndexableForProxy(town: string): Promise<boolean> {
  return townHubIndexableCache(town, async (key) => {
    const year = Number(madridTodayYmd().slice(0, 4));
    const editions = await fetchFestesExternal(
      {
        place: String(key),
        ...festaEditionRange(year),
        kind: FESTA_MAJOR_KIND,
      },
      { signal: AbortSignal.timeout(PROXY_TIMEOUT_MS) },
    ).catch(() => null);
    return editions === null || isTownIndexableFromEditions(editions, year);
  });
}

/**
 * The town whose festa major hub an expired festa act moves to. Null when the
 * event isn't one, is cancelled, isn't expired or is deleted, when its hub has
 * too few acts to consolidate into, and when the backend fails or is slow.
 */
export async function getExpiredFestaActTown(
  slug: string,
): Promise<string | null> {
  if (!isApiUrlConfigured()) return null;
  return expiredFestaActTownCache(slug, async (key) => {
    const event = await fetchEventBySlug(String(key), {
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    }).catch(() => null);
    const town = event?.city?.slug;
    const isFestaAct = Boolean(event?.festaSlug && event.festaEditionId);
    if (
      !town ||
      !isFestaAct ||
      event.cancelled ||
      !isExpiredEventDates(event)
    ) {
      return null;
    }
    // A hub that can't stand alone has nothing to consolidate into: the
    // generic act page stays indexed instead of 301ing to a thin hub.
    return (await isTownFestaHubIndexableForProxy(town)) ? town : null;
  });
}
