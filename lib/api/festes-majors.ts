import { cache } from "react";
import { connection } from "next/server";
import type {
  FestaMajorCalendar,
  FestaMajorPageData,
} from "types/festa-major";
import type { FestaDetailResponseDTO } from "types/api/festa";
import {
  buildFestaMajorTownFromFestes,
  isTownIndexableFromEditions,
  summarizeFestesCalendar,
  editionsBySeason,
  pickFestaHubSeason,
} from "@utils/festa-major-hub";
import {
  countIndexableTowns,
  MIN_INDEXABLE_REGION_TOWNS,
} from "@utils/festa-major-calendar";
import { getPlaceTypeAndLabelCached } from "@utils/location-helpers";
import { madridTodayYmd } from "@lib/dates";
import { festaMajorPath } from "@utils/festa-major-paths";
import { getFestaBySlugCached, getFestesCached } from "./festes";

/** The Madrid date. Callers render by it, so read it after connection(). */
async function currentToday(): Promise<string> {
  await connection();
  return madridTodayYmd();
}

// Editions in [year - 2, year + 1]: the 2-year indexing hysteresis needs the
// back years and the year switch needs the announced one, in ONE request.
const editionRange = (year: number): { from: string; to: string } => ({
  from: `${year - 2}-01-01`,
  to: `${year + 1}-12-31`,
});

/** The Catalonia-wide calendar. null when the backend failed. */
export const fetchFestaMajorCalendar = cache(
  async (): Promise<FestaMajorCalendar | null> => {
    const today = await currentToday();
    const year = Number(today.slice(0, 4));
    try {
      const editions = await getFestesCached(editionRange(year));
      return summarizeFestesCalendar(editions, year, today);
    } catch {
      // Reported where it was thrown (getFestesCached); here it has lost its message.
      return null;
    }
  },
);

/** A /festa-major/<place> page. Deduped per request (metadata and page). */
export const fetchFestaMajorPage = cache(
  async (slug: string): Promise<FestaMajorPageData> => {
    // Postpone the prerender here: otherwise the place lookup starts, hits
    // its own connection() and logs the prerender's rejection as an error.
    await connection();
    const today = madridTodayYmd();
    const currentYear = Number(today.slice(0, 4));
    const [place, editions] = await Promise.all([
      getPlaceTypeAndLabelCached(slug),
      getFestesCached({ place: slug, ...editionRange(currentYear) }).catch(
        () => null,
      ),
    ]);
    const base: FestaMajorPageData = {
      place: {
        slug,
        label: place.label,
        type: place.type === "region" ? "region" : "town",
        regionSlug: place.regionSlug ?? null,
        regionLabel: place.regionLabel ?? null,
      },
      currentYear,
      today,
      town: null,
      festes: [],
      region: null,
      available: editions !== null,
      indexable: false,
      canonicalPath: festaMajorPath(slug),
    };
    if (!editions) return base;

    if (base.place.type === "region") {
      const region = summarizeFestesCalendar(editions, currentYear, today);
      return {
        ...base,
        region,
        indexable: countIndexableTowns(region) >= MIN_INDEXABLE_REGION_TOWNS,
      };
    }

    // Fetch every act of the seasons the hub shows (shown + announced). One
    // detail call per festa edition; cached per festa slug.
    const bySeason = editionsBySeason(editions);
    const choice = pickFestaHubSeason(bySeason, currentYear, today);
    const wanted = [...bySeason.entries()]
      .filter(([season]) => season >= choice.year)
      .flatMap(([, seasonEditions]) => seasonEditions);
    let detailFailed = false;
    const details = await Promise.all(
      wanted.map((edition) =>
        getFestaBySlugCached(edition.festaSlug, edition.editionId, slug).catch(
          () => {
            detailFailed = true;
            return null;
          },
        ),
      ),
    );
    const editionDetails = new Map<number, FestaDetailResponseDTO>();
    for (const detail of details) {
      if (detail?.edition) editionDetails.set(detail.edition.id, detail);
    }
    // A total detail outage is an unavailable page, not a fake empty programme.
    if (wanted.length > 0 && detailFailed && editionDetails.size === 0) {
      return { ...base, available: false };
    }
    const { town, festes } = buildFestaMajorTownFromFestes({
      editions,
      editionDetails,
      currentYear,
      today,
    });
    return {
      ...base,
      town,
      festes,
      indexable: isTownIndexableFromEditions(editions, currentYear),
    };
  },
);

/** One festa edition with its acts, for the /e/[slug] same-day block. */
export function getFestaEditionForEvent(
  festaSlug: string,
  festaEditionId: number,
  placeSlug?: string,
): Promise<FestaDetailResponseDTO | null> {
  return getFestaBySlugCached(festaSlug, festaEditionId, placeSlug);
}
