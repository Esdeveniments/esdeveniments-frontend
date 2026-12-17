import type { EventSummaryResponseDTO } from "types/api/event";
import type { HomepageCurationTier } from "types/common";
import { hasCardImage } from "@utils/event-helpers";

const EXCLUDED_SHOWCASE_CATEGORY_SLUGS = new Set(["serveis-municipals"]);
const SCRAPER_BOILERPLATE_RE = /\bdades del lloc\b/i;
const MAX_CLEAN_TITLE_LENGTH = 100;
const POPULAR_MIN_VISITS = 10;
const MIN_CATEGORY_SECTION_EVENTS = 3;

function isAllCapsTitle(title: string): boolean {
  const letters = title.match(/\p{L}/gu);
  if (!letters || letters.length < 12) return false;
  const upperCount = letters.filter(
    (char) => char === char.toUpperCase() && char !== char.toLowerCase(),
  ).length;
  return upperCount / letters.length >= 0.7;
}

export function isShowcaseExcludedCategory(
  event: EventSummaryResponseDTO,
): boolean {
  if (!event.categories?.length) return false;
  return event.categories.some((cat) =>
    EXCLUDED_SHOWCASE_CATEGORY_SLUGS.has((cat.slug || "").toLowerCase()),
  );
}

export function hasCleanShowcaseTitle(title: string | null | undefined): boolean {
  const trimmed = (title || "").trim();
  if (!trimmed || trimmed.length > MAX_CLEAN_TITLE_LENGTH) return false;
  if (SCRAPER_BOILERPLATE_RE.test(trimmed)) return false;
  return !isAllCapsTitle(trimmed);
}

export function classifyHomepageEventTier(
  event: EventSummaryResponseDTO,
): HomepageCurationTier {
  if (isShowcaseExcludedCategory(event)) return 3;
  if (hasCardImage(event) && hasCleanShowcaseTitle(event.title)) return 1;
  return 2;
}

function compareWithinTier(
  a: EventSummaryResponseDTO,
  b: EventSummaryResponseDTO,
): number {
  const imgDiff = Number(hasCardImage(b)) - Number(hasCardImage(a));
  if (imgDiff !== 0) return imgDiff;
  return 0;
}

export function selectPopularHomepageEvents(
  categorizedEvents: Record<string, EventSummaryResponseDTO[]>,
  limit = 8,
): EventSummaryResponseDTO[] {
  const seen = new Set<string>();
  const deduped: EventSummaryResponseDTO[] = [];

  for (const events of Object.values(categorizedEvents)) {
    for (const event of events) {
      if (seen.has(event.id)) continue;
      seen.add(event.id);
      deduped.push(event);
    }
  }

  return deduped
    .sort((a, b) => {
      const tierDiff =
        classifyHomepageEventTier(a) - classifyHomepageEventTier(b);
      if (tierDiff !== 0) return tierDiff;

      const imgDiff = compareWithinTier(a, b);
      if (imgDiff !== 0) return imgDiff;

      const aPopular = a.visits >= POPULAR_MIN_VISITS ? 1 : 0;
      const bPopular = b.visits >= POPULAR_MIN_VISITS ? 1 : 0;
      if (bPopular !== aPopular) return bPopular - aPopular;

      return b.visits - a.visits;
    })
    .slice(0, limit);
}

export function selectCategoryHomepageEvents(
  events: EventSummaryResponseDTO[],
  excludeIds: ReadonlySet<string>,
  limit = 5,
): EventSummaryResponseDTO[] {
  const unique = events.filter((event) => !excludeIds.has(event.id));
  const pool =
    unique.length >= MIN_CATEGORY_SECTION_EVENTS || unique.length === events.length
      ? unique
      : [
          ...unique,
          ...events.filter((event) => excludeIds.has(event.id)),
        ];

  return pool
    .map((event, index) => ({
      event,
      index,
      tier: classifyHomepageEventTier(event),
      isDuplicate: excludeIds.has(event.id) ? 1 : 0,
    }))
    .sort((a, b) => {
      if (a.isDuplicate !== b.isDuplicate) return a.isDuplicate - b.isDuplicate;
      if (a.tier !== b.tier) return a.tier - b.tier;
      const imgDiff = compareWithinTier(a.event, b.event);
      if (imgDiff !== 0) return imgDiff;
      return a.index - b.index;
    })
    .slice(0, limit)
    .map(({ event }) => event);
}
