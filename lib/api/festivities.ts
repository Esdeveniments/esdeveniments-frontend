import { cache } from "react";
import { connection } from "next/server";
import type {
  FestivityPageData,
  FestivitySeasons,
  FestivitySlug,
} from "types/festivity";
import { madridTodayYmd } from "@lib/dates";
import {
  buildFestivityPageData,
  getFestivityType,
  seasonYearOf,
} from "@utils/festivity";
import { toPlacedAct } from "@utils/festa-major-hub";
import type { FestivityListItem } from "types/festivity";
import { getFestivityCollectionCached } from "./festes";

// Keyed by primitives only. One backend read per collection: event_festivity
// owns membership now, so there are no term fan-outs and no partial reads -
// failures are never cached (the cached reader rethrows).
async function getFestivitySeasons(
  slug: FestivitySlug,
  seasonYear: number,
): Promise<FestivitySeasons> {
  const collection = await getFestivityCollectionCached(slug, seasonYear);
  return {
    current: collection.current,
    previous: collection.previous
      .map(toPlacedAct)
      .filter((act): act is FestivityListItem => act !== null),
  };
}

/** A /<festivity> page. Deduped per request (metadata, page and sitemap). */
export const fetchFestivityPage = cache(
  async (slug: FestivitySlug): Promise<FestivityPageData> => {
    // The season depends on today, so read the clock after connection().
    await connection();
    const today = madridTodayYmd();
    const seasonYear = seasonYearOf(getFestivityType(slug), today);
    let seasons: FestivitySeasons | null = null;
    try {
      seasons = await getFestivitySeasons(slug, seasonYear);
    } catch {
      // Reported in the cached reader; here the error has lost its message.
    }
    return buildFestivityPageData({ slug, seasons, seasonYear, today });
  },
);
