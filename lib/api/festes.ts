import { cacheLife, cacheTag } from "next/cache";
import { eventsTag, placeTag } from "@lib/cache/tags";
import type {
  FestaDetailResponseDTO,
  FestaEditionSummaryDTO,
  FestivityCollectionResponseDTO,
  FetchFestesParams,
} from "types/api/festa";
import type { FestivitySlug } from "types/festivity";
import {
  fetchFestaBySlugExternal,
  fetchFestesExternal,
  fetchFestivityCollectionExternal,
} from "./festes-external";
import { reportCachedReadFailure } from "./report-cached-read";

/**
 * Public festa edition summaries. A town listing is tagged with its place so
 * an event publish expires it; the Catalonia-wide read refreshes in the
 * background every 6 hours instead (a 947-town listing can't be tied to every
 * event tag).
 */
export async function getFestesCached(
  params: FetchFestesParams = {},
): Promise<FestaEditionSummaryDTO[]> {
  "use cache";
  if (params.place) cacheTag(eventsTag, placeTag(params.place));
  cacheLife(
    params.place
      ? { stale: 300, revalidate: 3600, expire: 86400 }
      : { stale: 3600, revalidate: 21600, expire: 172800 },
  );
  return reportCachedReadFailure(() => fetchFestesExternal(params), {
    tags: { section: "festes" },
    extra: { ...params },
  });
}

/** One festa with its editions and the chosen edition's acts. */
export async function getFestaBySlugCached(
  slug: string,
  editionId?: number,
  placeSlug?: string,
): Promise<FestaDetailResponseDTO | null> {
  "use cache";
  cacheTag(eventsTag, ...(placeSlug ? [placeTag(placeSlug)] : []));
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  return reportCachedReadFailure(
    () => fetchFestaBySlugExternal(slug, { editionId }),
    { tags: { section: "festes" }, extra: { slug, editionId } },
  );
}

/** One seasonal collection's current and previous season events. */
export async function getFestivityCollectionCached(
  slug: FestivitySlug,
  seasonYear: number,
): Promise<FestivityCollectionResponseDTO> {
  "use cache";
  cacheTag(eventsTag);
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  return reportCachedReadFailure(
    () => fetchFestivityCollectionExternal(slug, seasonYear),
    { tags: { section: "festivities" }, extra: { slug, seasonYear } },
  );
}
