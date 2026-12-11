import type { FestaMajorHubEvent } from "types/festa-major";
import type {
  DirectoryRegionOption,
  FestivityPageData,
  FestivitySeasons,
  FestivitySlug,
  FestivityType,
} from "types/festivity";
import type { AppLocale } from "types/i18n";
import type { SeoLinkItem } from "types/props";
import { FESTIVITY_SLUGS, FESTIVITY_TYPES } from "@config/festivities";
import { weekendFor } from "@lib/dates";
import { FESTIVITY_MIN_INDEXABLE_TOWNS } from "./constants";
import { addDaysYmd } from "./date-helpers";
import { compareActs } from "./festa-major";
import { toPlacedAct } from "./festa-major-hub";
import { festaMajorHubPathsFor } from "./festa-major-paths";
import { buildDirectoryRegionOptions } from "./directory-helpers";
import { resolveEventWindow } from "./event-window";
import type { EventWindowInput } from "types/event-status";

export const festivityPath = (slug: FestivitySlug): `/${FestivitySlug}` =>
  `/${slug}`;

export const getFestivityType = (slug: FestivitySlug): FestivityType =>
  FESTIVITY_TYPES.find((type) => type.slug === slug) ?? FESTIVITY_TYPES[0];

/**
 * The season a Madrid YYYY-MM-DD date belongs to: the running one until its
 * last day (7 January 2027 is Nadal 2026), then the next one.
 */
export function seasonYearOf(type: FestivityType, date: string): number {
  const year = Number(date.slice(0, 4));
  if (date <= type.window(year - 1).to) return year - 1;
  return date <= type.window(year).to ? year : year + 1;
}

/**
 * Whether site links to a type's page show on a Madrid YYYY-MM-DD date: from
 * `leadDays` before its season starts to the season's last day.
 */
export function isInFestivitySeason(type: FestivityType, date: string): boolean {
  const { from, to } = type.window(seasonYearOf(type, date));
  return date >= addDaysYmd(from, -type.leadDays) && date <= to;
}

/** The festivity types whose site links show on a Madrid YYYY-MM-DD date. */
export const inSeasonFestivities = (date: string): FestivityType[] =>
  FESTIVITY_TYPES.filter(
    (type) =>
      isInFestivitySeason(type, date) &&
      (type.showInNavBar ? type.showInNavBar(date) : true),
  );

/** Links to festivity pages, e.g. the in-season ones. */
export const seasonalFestivityLinks = (
  types: readonly FestivityType[],
  name: (type: FestivityType) => string,
): SeoLinkItem[] =>
  types.map((type) => ({ href: festivityPath(type.slug), label: name(type) }));

/** Collection pages a changed event appears on (for IndexNow). Backend
 * `festivitySlugs` own membership; nothing is guessed from titles. */
export function festivityPathsFor(
  events: readonly (
    | { festivitySlugs?: readonly string[] }
    | null
    | undefined
  )[],
): string[] {
  const paths = events.flatMap((event) =>
    (event?.festivitySlugs ?? [])
      .filter((slug): slug is FestivitySlug =>
        (FESTIVITY_SLUGS as readonly string[]).includes(slug),
      )
      .map((slug) => festivityPath(slug)),
  );
  return [...new Set(paths)];
}

/** Every hub a changed event is on (its festa major, the Nadal pages), for IndexNow. */
export const hubPathsFor = (
  events: readonly (
    | (FestaMajorHubEvent & { festivitySlugs?: readonly string[] })
    | null
    | undefined
  )[],
): string[] => [...festaMajorHubPathsFor(events), ...festivityPathsFor(events)];

/**
 * What /<festivity> shows: this season's events still to come (as cards),
 * the ones already over, and last season's towns with no date yet. `seasons`
 * null means the backend failed. Indexable with events in enough towns this
 * season or last. The reader keeps capped reads: the Reis fill 5 January past
 * one page, and esdeveniments-backend#63 keeps that day from paging complete.
 */
export function buildFestivityPageData({
  slug,
  seasons,
  seasonYear,
  today,
}: {
  slug: FestivitySlug;
  seasons: FestivitySeasons | null;
  seasonYear: number;
  today: string;
}): FestivityPageData {
  const base: FestivityPageData = {
    slug,
    seasonYear,
    year: seasonYear + getFestivityType(slug).yearOffset,
    today,
    available: seasons !== null,
    upcoming: [],
    past: [],
    pending: [],
    towns: 0,
    indexable: false,
  };
  if (!seasons) return base;

  const current = seasons.current.flatMap((event) => {
    const act = toPlacedAct(event);
    return act ? [{ event, act }] : [];
  });
  const currentTowns = new Set(current.map(({ act }) => act.citySlug));
  const previousTowns = new Set(seasons.previous.map((act) => act.citySlug));
  return {
    ...base,
    upcoming: current
      .filter(({ act }) => act.endDate >= today)
      .map(({ event }) => event),
    past: current
      .filter(({ act }) => act.endDate < today)
      .map(({ act }) => act),
    pending: seasons.previous
      .filter((act) => !currentTowns.has(act.citySlug))
      .sort(compareActs),
    towns: currentTowns.size,
    indexable:
      Math.max(currentTowns.size, previousTowns.size) >=
      FESTIVITY_MIN_INDEXABLE_TOWNS,
  };
}

/**
 * Whether an event overlaps the Friday-to-Sunday weekend `today` falls in.
 * Single-day events carry `endDate: null` and corrupt `endDate < startDate`
 * falls back to the start, matching toFestaMajorAct.
 */
export function isThisWeekend(
  event: EventWindowInput,
  today: string,
): boolean {
  const window = resolveEventWindow(event);
  if (!window) return false;
  const effectiveEnd = window.endDay ?? window.startDay;
  const { from, until } = weekendFor(today);
  const weekendFrom = from.toISOString().slice(0, 10);
  const weekendUntil = until.toISOString().slice(0, 10);
  return window.startDay <= weekendUntil && effectiveEnd >= weekendFrom;
}

export {
  normalizeRegionSlug,
  buildDirectoryRegionOptions,
  buildDirectorySearchText,
} from "./directory-helpers";

/**
 * Whether the "Quan" weekend pill is worth showing: pointless when nothing is
 * this weekend or when everything is.
 */
export const showWeekendPill = (
  weekendCount: number,
  upcomingCount: number,
): boolean => weekendCount > 0 && weekendCount < upcomingCount;

/** Regions across all three directory sections, so pending/past towns are reachable. */
export const collectFestivityRegions = (
  data: Pick<FestivityPageData, "upcoming" | "pending" | "past">,
  locale: AppLocale = "ca",
): DirectoryRegionOption[] =>
  buildDirectoryRegionOptions(
    [
      ...data.upcoming.map((event) => ({
        regionSlug: event.region?.slug ?? null,
        regionName: event.region?.name ?? null,
      })),
      ...data.pending,
      ...data.past,
    ],
    locale,
  );

/** Indexable collection paths, for the sitemap. */
export const indexableFestivityPaths = (
  pages: readonly (FestivityPageData | null)[],
): string[] =>
  pages.flatMap((page) => (page?.indexable ? [festivityPath(page.slug)] : []));
