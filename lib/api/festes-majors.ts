import { cache } from "react";
import { connection } from "next/server";
import { cacheLife, cacheTag } from "next/cache";
import { captureMessage } from "@sentry/nextjs";
import type {
  FestaMajorAct,
  FestaMajorCalendar,
  FestaMajorPageData,
  FestaMajorPlaceYears,
  FestaMajorPlacedAct,
  FestaMajorYearActs,
} from "types/festa-major";
import { FESTA_MAJOR_TERM } from "@utils/constants";
import { toFestaMajorAct, yearRange } from "@utils/festa-major";
import { addDaysYmd } from "@utils/date-helpers";
import { buildFestaMajorPageData, toPlacedAct } from "@utils/festa-major-hub";
import {
  isDecemberLookahead,
  summarizeTowns,
} from "@utils/festa-major-calendar";
import { getPlaceTypeAndLabelCached } from "@utils/location-helpers";
import { madridTodayYmd } from "@lib/dates";
import { eventsTag, placeTag } from "@lib/cache/tags";
import { fetchAllEventPagesExternal } from "./events-external";
import { reportCachedReadFailure } from "./report-cached-read";

// Festa major acts are events whose title says "festa major". A town needs a
// request or a few a year, the biggest regions (Maresme, Vallès Oriental, ~245
// acts) about 21, all of Catalonia about 95 (≈1,300 acts in 2026).
const MAX_PLACE_REQUESTS = 40;
const MAX_CATALONIA_REQUESTS = 150;
const MAX_CATALONIA_LOOKAHEAD_REQUESTS = 15;
const MAX_PLACE_LOOKAHEAD_REQUESTS = 5;
const TIMEOUT_MS = 8000;

/**
 * Every festa major act in a date range (in a place, or all of Catalonia).
 * Throws on any failed request. A read cut short by the cap is kept (not
 * thrown: errors aren't cached, so every visit would refetch) and reported,
 * so the cap can be raised.
 */
async function fetchRangeActs(
  place: string | undefined,
  range: { from: string; to: string },
  maxRequests: number,
  labelYear: number,
): Promise<FestaMajorYearActs> {
  const { events, complete } = await fetchAllEventPagesExternal(
    { place, term: FESTA_MAJOR_TERM, ...range },
    { maxRequests, timeout: TIMEOUT_MS },
  );
  if (!complete) {
    captureMessage("festa major read cut short", {
      level: "warning",
      tags: { section: "festes-majors" },
      extra: { place: place ?? "catalunya", year: labelYear, maxRequests },
    });
  }
  const acts = events
    .map(toPlacedAct)
    .filter((act): act is FestaMajorPlacedAct => act !== null);
  return { acts, complete };
}

const fetchYearActs = (
  place: string | undefined,
  year: number,
  maxRequests: number,
): Promise<FestaMajorYearActs> =>
  fetchRangeActs(place, yearRange(year), maxRequests, year);

const januaryRange = (year: number): { from: string; to: string } => ({
  from: `${year}-01-01`,
  to: `${year}-01-31`,
});

async function getPlaceActs(
  place: string,
  year: number,
): Promise<FestaMajorYearActs> {
  "use cache";
  cacheTag(eventsTag, placeTag(place));
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  return reportCachedReadFailure(
    () => fetchYearActs(place, year, MAX_PLACE_REQUESTS),
    { tags: { section: "festes-majors" }, extra: { place, year } },
  );
}

// About 150 backend calls per rebuild (plus ~15 for the December January
// lookahead), so it isn't tagged with `events` (every publish would rebuild
// it) and refreshes in the background every 6 hours, or every hour while it
// is cut short.
async function getCataloniaCalendar(
  currentYear: number,
  includeNextJanuary: boolean,
): Promise<FestaMajorCalendar> {
  "use cache";
  const calendar = await reportCachedReadFailure(
    async () => {
      const [current, previous, next] = await Promise.all([
        fetchYearActs(undefined, currentYear, MAX_CATALONIA_REQUESTS),
        fetchYearActs(undefined, currentYear - 1, MAX_CATALONIA_REQUESTS),
        includeNextJanuary
          ? fetchRangeActs(
              undefined,
              januaryRange(currentYear + 1),
              MAX_CATALONIA_LOOKAHEAD_REQUESTS,
              currentYear + 1,
            ).catch(() => ({ acts: [], complete: true }))
          : Promise.resolve({ acts: [], complete: true }),
      ]);
      return summarizeTowns(
        current.acts,
        previous.acts,
        currentYear,
        current.complete && previous.complete,
        next.acts,
      );
    },
    {
      tags: { section: "festes-majors" },
      extra: { place: "catalunya", year: currentYear },
    },
  );
  cacheLife(
    calendar.complete
      ? { stale: 3600, revalidate: 21600, expire: 172800 }
      : { stale: 300, revalidate: 3600, expire: 86400 },
  );
  return calendar;
}

/** The Madrid date. Callers render by it, so read it after connection(). */
async function currentToday(): Promise<string> {
  await connection();
  return madridTodayYmd();
}

/** December-only: next January's acts of a place, for the lookahead. */
async function getPlaceNextJanuaryActs(
  place: string,
  nextYear: number,
): Promise<FestaMajorYearActs> {
  "use cache";
  cacheTag(eventsTag, placeTag(place));
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  return reportCachedReadFailure(
    () =>
      fetchRangeActs(
        place,
        januaryRange(nextYear),
        MAX_PLACE_LOOKAHEAD_REQUESTS,
        nextYear,
      ),
    { tags: { section: "festes-majors" }, extra: { place, year: nextYear } },
  );
}

/**
 * This and last year's acts of a town or region; build views with
 * buildTownData / summarizeTowns. null when the backend failed, which is not
 * the same as no acts. Deduped per request (metadata and page).
 */
export const fetchFestaMajorPlace = cache(
  async (place: string): Promise<FestaMajorPlaceYears | null> => {
    const year = Number((await currentToday()).slice(0, 4));
    try {
      const [current, previous] = await Promise.all([
        getPlaceActs(place, year),
        getPlaceActs(place, year - 1),
      ]);
      return {
        year,
        current: current.acts,
        previous: previous.acts,
        complete: current.complete && previous.complete,
      };
    } catch {
      // Reported where it was thrown (getPlaceActs); here it has lost its message.
      return null;
    }
  },
);

/** The Catalonia-wide calendar. null when the backend failed. */
export const fetchFestaMajorCalendar = cache(
  async (): Promise<FestaMajorCalendar | null> => {
    const today = await currentToday();
    const year = Number(today.slice(0, 4));
    try {
      return await getCataloniaCalendar(year, isDecemberLookahead(today));
    } catch {
      // Reported where it was thrown (getCataloniaCalendar); here it has lost its message.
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
    const [place, fetchedYears, next] = await Promise.all([
      getPlaceTypeAndLabelCached(slug),
      fetchFestaMajorPlace(slug),
      isDecemberLookahead(today)
        ? getPlaceNextJanuaryActs(slug, currentYear + 1).catch(() => null)
        : Promise.resolve(null),
    ]);
    const years =
      fetchedYears && next
        ? { ...fetchedYears, next: next.acts }
        : fetchedYears;
    return buildFestaMajorPageData({
      place: {
        slug,
        label: place.label,
        type: place.type === "region" ? "region" : "town",
        regionSlug: place.regionSlug ?? null,
        regionLabel: place.regionLabel ?? null,
      },
      years,
      currentYear,
      today,
    });
  },
);

const MAX_DAY_BLOCK_REQUESTS = 3;
const DAY_BLOCK_TIMEOUT_MS = 2000;

/** Festa major acts starting on the festa day or the next calendar day, for the /e/[slug] block; shared across all acts and locales of that day. Callers filter to their own festa day. */
export async function getFestaDayActs(
  place: string,
  festaDay: string,
): Promise<{ acts: FestaMajorAct[]; complete: boolean }> {
  "use cache";
  cacheTag(eventsTag, placeTag(place));
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  return reportCachedReadFailure(
    async () => {
      const { events, complete } = await fetchAllEventPagesExternal(
        {
          place,
          term: FESTA_MAJOR_TERM,
          from: festaDay,
          to: addDaysYmd(festaDay, 1),
        },
        { maxRequests: MAX_DAY_BLOCK_REQUESTS, timeout: DAY_BLOCK_TIMEOUT_MS },
      );
      const acts = events
        .map(toFestaMajorAct)
        .filter((act): act is FestaMajorAct => act !== null);
      return { acts, complete };
    },
    { tags: { section: "festes-majors" }, extra: { place, festaDay } },
  );
}
