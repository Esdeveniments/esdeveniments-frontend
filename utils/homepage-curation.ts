import type { CategorySummaryResponseDTO } from "types/api/category";
import type { EventSummaryResponseDTO, ListEvent } from "types/api/event";
import type {
  HomepageCuratedCategorySection,
  HomepageCuratedSelection,
  HomepageCurationTier,
  HomepageTerritoryItem,
} from "types/common";
import {
  MAX_CATEGORY_SECTIONS,
  PRIORITY_CATEGORY_SLUGS,
} from "@config/categories";
import {
  HOMEPAGE_CAPITALS,
  HOMEPAGE_TERRITORIES,
} from "@config/homepage-territories";
import { filterActiveEvents, hasCardImage } from "@utils/event-helpers";

const EXCLUDED_SHOWCASE_CATEGORY_SLUGS = new Set(["serveis-municipals"]);
const SCRAPER_BOILERPLATE_RE = /\bdades del lloc\b/i;
const GENERIC_PLACEHOLDER_TITLE_RE =
  /^(?:agenda|actualitat|not[ií]cies|noticias|news|activitats|esdeveniments|programaci[oó]|actes|actividades|eventos|events)$/i;
const MAX_CLEAN_TITLE_LENGTH = 100;
const POPULAR_MIN_VISITS = 10;
const MIN_CATEGORY_SECTION_EVENTS = 3;

const PRIORITY_CATEGORY_ORDER = new Map(
  PRIORITY_CATEGORY_SLUGS.map((slug, index) => [slug, index]),
);

function isAllCapsTitle(title: string): boolean {
  const letters = title.match(/\p{L}/gu);
  if (!letters || letters.length < 5) return false;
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
  if (GENERIC_PLACEHOLDER_TITLE_RE.test(trimmed)) return false;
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

export function resolveHomepageCategoryDetails(
  categoryKey: string,
  firstEvent: EventSummaryResponseDTO | undefined,
  allCategories: CategorySummaryResponseDTO[] | undefined,
): { categoryName: string; categorySlug: string } {
  const safeToLowerCase = (value: unknown): string => {
    if (typeof value !== "string" || !value) return "";
    return value.toLowerCase();
  };

  const normalizedKey = safeToLowerCase(categoryKey);

  const findMatchingCategory = (
    categories: Array<{ name?: string; slug?: string }>,
  ): { name: string; slug: string } | undefined => {
    const found = categories.find((cat) => {
      if (!cat?.name || !cat.slug) return false;
      const catName = safeToLowerCase(cat.name);
      const catSlug = safeToLowerCase(cat.slug);
      return catName === normalizedKey || catSlug === normalizedKey;
    });
    if (found?.name && found.slug) {
      return { name: found.name, slug: found.slug };
    }
    return undefined;
  };

  if (firstEvent?.categories?.length) {
    const matchingCategory = findMatchingCategory(firstEvent.categories);
    if (matchingCategory) {
      return {
        categoryName: matchingCategory.name,
        categorySlug: matchingCategory.slug,
      };
    }
    const firstValid = firstEvent.categories.find(
      (cat) => cat?.name && cat.slug,
    );
    if (firstValid) {
      return {
        categoryName: firstValid.name,
        categorySlug: firstValid.slug,
      };
    }
  }

  if (allCategories?.length) {
    const matchingCategory = findMatchingCategory(allCategories);
    if (matchingCategory) {
      return {
        categoryName: matchingCategory.name,
        categorySlug: matchingCategory.slug,
      };
    }
  }

  const safeCategory = typeof categoryKey === "string" ? categoryKey : "";
  const categoryName =
    safeCategory.length > 0
      ? safeCategory.charAt(0).toUpperCase() +
        safeCategory.slice(1).replace(/-/g, " ")
      : "";
  return {
    categoryName,
    categorySlug: safeCategory,
  };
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

export function selectHomepageCuratedSections(
  categorizedEvents: Record<string, ListEvent[]>,
  categories?: CategorySummaryResponseDTO[],
  options?: {
    popularLimit?: number;
    categoryLimit?: number;
    maxCategorySections?: number;
  },
): HomepageCuratedSelection<EventSummaryResponseDTO> {
  const popularLimit = options?.popularLimit ?? 8;
  const categoryLimit = options?.categoryLimit ?? 5;
  const maxCategorySections =
    options?.maxCategorySections ?? MAX_CATEGORY_SECTIONS;

  const activeByCategory = Object.entries(categorizedEvents).reduce(
    (acc, [category, events]) => {
      const activeEvents = filterActiveEvents(events);
      if (activeEvents.length > 0) {
        acc[category] = activeEvents;
      }
      return acc;
    },
    {} as Record<string, EventSummaryResponseDTO[]>,
  );

  const popularEvents = selectPopularHomepageEvents(
    activeByCategory,
    popularLimit,
  );
  const shownEventIds = new Set(popularEvents.map((event) => event.id));

  const candidates = Object.entries(activeByCategory).map(
    ([category, events]) => {
      const { categoryName, categorySlug } = resolveHomepageCategoryDetails(
        category,
        events[0],
        categories,
      );
      return {
        key: category,
        rawEvents: events,
        categoryName,
        categorySlug,
        normalizedSlug: categorySlug?.toLowerCase() ?? "",
      };
    },
  );

  const prioritized: typeof candidates = [];
  const other: typeof candidates = [];

  for (const section of candidates) {
    if (
      section.normalizedSlug &&
      PRIORITY_CATEGORY_ORDER.has(
        section.normalizedSlug as (typeof PRIORITY_CATEGORY_SLUGS)[number],
      )
    ) {
      prioritized.push(section);
    } else {
      other.push(section);
    }
  }

  prioritized.sort(
    (a, b) =>
      PRIORITY_CATEGORY_ORDER.get(
        a.normalizedSlug as (typeof PRIORITY_CATEGORY_SLUGS)[number],
      )! -
      PRIORITY_CATEGORY_ORDER.get(
        b.normalizedSlug as (typeof PRIORITY_CATEGORY_SLUGS)[number],
      )!,
  );

  const categorySections: HomepageCuratedCategorySection<EventSummaryResponseDTO>[] =
    [...prioritized, ...other]
      .slice(0, maxCategorySections)
      .map((section) => {
        const selectedEvents = selectCategoryHomepageEvents(
          section.rawEvents,
          shownEventIds,
          categoryLimit,
        );
        for (const event of selectedEvents) {
          shownEventIds.add(event.id);
        }
        return {
          key: section.key,
          categoryName: section.categoryName,
          categorySlug: section.categorySlug,
          events: selectedEvents,
        };
      });

  const orderedSeen = new Set<string>();
  const orderedEvents: EventSummaryResponseDTO[] = [];
  for (const event of [
    ...popularEvents,
    ...categorySections.flatMap((section) => section.events),
  ]) {
    if (orderedSeen.has(event.id)) continue;
    orderedSeen.add(event.id);
    orderedEvents.push(event);
  }

  return { popularEvents, categorySections, orderedEvents };
}

export function selectDynamicHomepageTerritories(
  categorizedEvents: Record<string, ListEvent[]>,
  fallbackTerritories: readonly HomepageTerritoryItem[] = HOMEPAGE_TERRITORIES,
  limit = 10,
): HomepageTerritoryItem[] {
  const capitalSlugs = new Set(HOMEPAGE_CAPITALS.map((item) => item.slug));
  const result: HomepageTerritoryItem[] = HOMEPAGE_CAPITALS.slice(0, limit);
  const included = new Set(result.map((item) => item.slug));

  const seenEventIds = new Set<string>();
  const regionCounts = new Map<string, { label: string; count: number }>();
  const cityCounts = new Map<string, { label: string; count: number }>();

  for (const events of Object.values(categorizedEvents)) {
    for (const event of filterActiveEvents(events)) {
      if (seenEventIds.has(event.id)) continue;
      seenEventIds.add(event.id);

      const citySlug = (event.city?.slug || "").trim().toLowerCase();
      const cityName = (event.city?.name || "").trim();
      const regionSlug = (event.region?.slug || "").trim().toLowerCase();
      const regionName = (event.region?.name || "").trim();

      if (
        regionSlug &&
        regionName &&
        regionSlug !== "catalunya" &&
        !capitalSlugs.has(citySlug)
      ) {
        const current = regionCounts.get(regionSlug);
        regionCounts.set(regionSlug, {
          label: current?.label ?? regionName,
          count: (current?.count ?? 0) + 1,
        });
      }

      if (
        citySlug &&
        cityName &&
        citySlug !== "catalunya" &&
        !capitalSlugs.has(citySlug)
      ) {
        const current = cityCounts.get(citySlug);
        cityCounts.set(citySlug, {
          label: current?.label ?? cityName,
          count: (current?.count ?? 0) + 1,
        });
      }
    }
  }

  const sortByCountDesc = (
    a: [string, { label: string; count: number }],
    b: [string, { label: string; count: number }],
  ) => b[1].count - a[1].count || a[0].localeCompare(b[0]);

  for (const [slug, info] of [...regionCounts.entries()].sort(sortByCountDesc)) {
    if (result.length >= limit) break;
    if (included.has(slug)) continue;
    included.add(slug);
    result.push({ slug, label: info.label, type: "region" });
  }

  for (const [slug, info] of [...cityCounts.entries()].sort(sortByCountDesc)) {
    if (result.length >= limit) break;
    if (included.has(slug)) continue;
    included.add(slug);
    result.push({ slug, label: info.label, type: "town" });
  }

  for (const fallback of fallbackTerritories) {
    if (result.length >= limit) break;
    if (included.has(fallback.slug)) continue;
    included.add(fallback.slug);
    result.push(fallback);
  }

  return result;
}
