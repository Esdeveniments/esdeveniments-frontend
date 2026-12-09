import type {
  FestaMajorCalendar,
  FestaMajorEditionSummary,
  FestaMajorPlacedAct,
  FestaMajorRegionLink,
  FestaMajorTownSummary,
} from "types/festa-major";
import type { DirectoryMonthOption, DirectoryRegionOption } from "types/festivity";
import type { AppLocale } from "types/i18n";
import { weekendFor } from "@lib/dates";
import {
  FESTA_MAJOR_MIN_INDEXABLE_ACTS,
  getShortMonthNames,
} from "./constants";
import { addDaysYmd } from "./date-helpers";
import {
  dedupeActs,
  groupEditions,
  mainEdition,
  pickYear,
  startingIn,
  summarizeEdition,
} from "./festa-major";
import { festaMajorPath, monthAnchorId } from "./festa-major-paths";
import { buildDirectoryRegionOptions } from "./directory-helpers";
import { comparePlaceNames } from "./string-helpers";

/** Acts per town, deduped per town: two towns can share an act title and day. */
const byTown = (
  acts: FestaMajorPlacedAct[],
): Map<string, FestaMajorPlacedAct[]> => {
  const towns = new Map<string, FestaMajorPlacedAct[]>();
  for (const act of acts) {
    towns.set(act.citySlug, [...(towns.get(act.citySlug) ?? []), act]);
  }
  for (const [slug, townActs] of towns) towns.set(slug, dedupeActs(townActs));
  return towns;
};

/**
 * Every town with festa major acts this year (or last year), by its main
 * festa's date. `nextActs` is the December-only January lookahead: a town
 * with no December edition can promote next year's January programme; the
 * rest keep this year's summary and only gain the January edition for
 * spotlights.
 */
export function summarizeTowns(
  currentActs: FestaMajorPlacedAct[],
  previousActs: FestaMajorPlacedAct[],
  currentYear: number,
  complete: boolean,
  nextActs: FestaMajorPlacedAct[] = [],
): FestaMajorCalendar {
  const current = byTown(startingIn(currentActs, currentYear));
  const previous = byTown(startingIn(previousActs, currentYear - 1));
  const next = byTown(startingIn(nextActs, currentYear + 1));
  const towns: FestaMajorTownSummary[] = [];
  for (const slug of new Set([
    ...current.keys(),
    ...previous.keys(),
    ...next.keys(),
  ])) {
    const thisYear = current.get(slug) ?? [];
    const lastYear = previous.get(slug) ?? [];
    const nextYear = next.get(slug) ?? [];
    let choice = pickYear(currentYear, thisYear.length, lastYear.length);
    let acts = choice.isCurrentYear ? thisYear : lastYear;
    let baseEditions: ReturnType<typeof summarizeEdition>[] | null = null;
    let extraEditions: ReturnType<typeof summarizeEdition>[] = [];
    if (nextYear.length > 0) {
      const thisEditions =
        thisYear.length > 0
          ? groupEditions(thisYear, thisYear[0].cityName).map(
              summarizeEdition,
            )
          : [];
      const nextEditions = groupEditions(
        nextYear,
        nextYear[0].cityName,
      ).map(summarizeEdition);
      const promoteNext = shouldPromoteNextYear({
        currentYear,
        thisYearCount: thisYear.length,
        lastYearCount: lastYear.length,
        nextYearCount: nextYear.length,
        thisYearEditions: thisEditions,
      });
      if (promoteNext) {
        choice = {
          currentYear,
          year: currentYear + 1,
          isCurrentYear: true,
        };
        acts = nextYear;
        baseEditions = nextEditions;
      } else {
        if (acts === thisYear) baseEditions = thisEditions;
        if (choice.isCurrentYear) extraEditions = nextEditions;
      }
    }
    const [{ cityName, regionSlug, regionName }] = acts;
    baseEditions ??= groupEditions(acts, cityName).map(summarizeEdition);
    // `main` always comes from the chosen year's editions: a bigger
    // next-year January teaser must not hijack a non-promoted town's main.
    const main = mainEdition(baseEditions);
    if (!main) continue;
    const editions = [...baseEditions, ...extraEditions];
    towns.push({
      ...choice,
      slug,
      name: cityName,
      regionSlug,
      regionName,
      count: acts.length,
      main,
      editions,
    });
  }
  towns.sort(
    (a, b) =>
      a.main.start.slice(5).localeCompare(b.main.start.slice(5)) ||
      comparePlaceNames(a.name, b.name, "ca"),
  );
  return { currentYear, towns, complete };
}

const isIndexableTown = (town: FestaMajorTownSummary): boolean =>
  town.count >= FESTA_MAJOR_MIN_INDEXABLE_ACTS;

/** Towns with enough acts to stand alone; a region hub needs two of them. */
export const countIndexableTowns = (calendar: FestaMajorCalendar): number =>
  calendar.towns.filter(isIndexableTown).length;

export const MIN_INDEXABLE_REGION_TOWNS = 2;

/** Regions whose hub is indexable, by name. */
export function listRegions(
  calendar: FestaMajorCalendar,
): FestaMajorRegionLink[] {
  const regions = new Map<string, FestaMajorRegionLink>();
  for (const town of calendar.towns.filter(isIndexableTown)) {
    if (!town.regionSlug || !town.regionName) continue;
    const region = regions.get(town.regionSlug) ?? {
      slug: town.regionSlug,
      name: town.regionName,
      towns: 0,
    };
    regions.set(town.regionSlug, { ...region, towns: region.towns + 1 });
  }
  return [...regions.values()]
    .filter((region) => region.towns >= MIN_INDEXABLE_REGION_TOWNS)
    .sort((a, b) => comparePlaceNames(a.name, b.name, "ca"));
}

/**
 * Towns with a festa on at some point from `from` to `until` (YYYY-MM-DD,
 * inclusive), by start date. Each shows that festa (not its main one).
 * Last-year-only towns are left out: their dates are a guess.
 */
export function townsBetween(
  calendar: FestaMajorCalendar,
  from: string,
  until: string,
): FestaMajorTownSummary[] {
  return calendar.towns
    .filter((town) => town.isCurrentYear)
    .flatMap((town) => {
      const edition = town.editions.find(
        (e) => e.end >= from && e.start <= until,
      );
      return edition ? [{ ...town, main: edition }] : [];
    })
    .sort(
      (a, b) =>
        a.main.start.localeCompare(b.main.start) ||
        comparePlaceNames(a.name, b.name, "ca"),
    );
}

/** Whether `today` is in December, when the January lookahead fetch runs. */
export const isDecemberLookahead = (today: string): boolean =>
  today.slice(5, 7) === "12";

export const hasDecemberEdition = (
  editions: readonly Pick<FestaMajorEditionSummary, "start" | "end">[],
  currentYear: number,
): boolean =>
  editions.some(
    (e) =>
      e.start <= `${currentYear}-12-31` &&
      e.end >= `${currentYear}-12-01`,
  );

/**
 * Whether December's January lookahead promotes `currentYear + 1` as a town's
 * main edition. Shared by `summarizeTowns` and `buildFestaMajorPageData` so
 * a directory card and its town hub never disagree.
 */
export const shouldPromoteNextYear = ({
  currentYear,
  thisYearCount,
  lastYearCount,
  nextYearCount,
  thisYearEditions,
}: {
  currentYear: number;
  thisYearCount: number;
  lastYearCount: number;
  nextYearCount: number;
  thisYearEditions: readonly Pick<FestaMajorEditionSummary, "start" | "end">[];
}): boolean =>
  nextYearCount > 0 &&
  !hasDecemberEdition(thisYearEditions, currentYear) &&
  ((thisYearCount === 0 && lastYearCount === 0) ||
    pickYear(
      currentYear + 1,
      nextYearCount,
      Math.max(thisYearCount, lastYearCount),
    ).isCurrentYear);

/**
 * Rotates month groups into a rolling 12-month window from `today`'s month:
 * months before it wrap to next year, so they come last.
 */
export function orderMonthGroupsFrom(
  groups: readonly [string, FestaMajorTownSummary[]][],
  today: string,
): [string, FestaMajorTownSummary[]][] {
  const currentMonth = today.slice(5, 7);
  const rest = groups.filter(([month]) => month >= currentMonth);
  const wrapped = groups.filter(([month]) => month < currentMonth);
  return [...rest, ...wrapped];
}

/**
 * Whether a town's shown edition is a past reference: a last-year stand-in,
 * or this year's edition already over in an earlier month (so a wrapped
 * month shows it as next year's guess, dated).
 */
export const isReferenceEdition = (
  town: Pick<FestaMajorTownSummary, "isCurrentYear" | "main">,
  today: string,
): boolean =>
  !town.isCurrentYear ||
  (town.main.end < today && town.main.start.slice(5, 7) < today.slice(5, 7));

/**
 * Towns by the month ("01"–"12") of their festa, rotated into a rolling
 * 12-month window from `today`: a festa still on lists under today's
 * month (an ongoing Nov 29 → Dec 10 festa lands in December, not wrapped to
 * next year's November), while an ended one keeps its start month.
 */
export function groupByRollingMonth(
  towns: FestaMajorTownSummary[],
  today: string,
): [string, FestaMajorTownSummary[]][] {
  const months = new Map<string, FestaMajorTownSummary[]>();
  for (const town of towns) {
    const isOngoing = town.main.start < today && town.main.end >= today;
    const month = (isOngoing ? today : town.main.start).slice(5, 7);
    months.set(month, [...(months.get(month) ?? []), town]);
  }
  const sorted = [...months].sort(([a], [b]) => a.localeCompare(b));
  return orderMonthGroupsFrom(sorted, today);
}

const SPOTLIGHT_UPCOMING_DAYS = 14;

/** Towns with a festa on this weekend, then more towns with one within a fortnight; each town once. */
export function splitSpotlightTowns(
  calendar: FestaMajorCalendar,
  today: string,
): { thisWeekend: FestaMajorTownSummary[]; upcoming: FestaMajorTownSummary[] } {
  const { from, until } = weekendFor(today);
  const thisWeekend = townsBetween(
    calendar,
    from.toISOString().slice(0, 10),
    until.toISOString().slice(0, 10),
  );
  const onWeekend = new Set(thisWeekend.map((town) => town.slug));
  const upcoming = townsBetween(
    calendar,
    today,
    addDaysYmd(today, SPOTLIGHT_UPCOMING_DAYS),
  ).filter((town) => !onWeekend.has(town.slug));
  return { thisWeekend, upcoming };
}

/**
 * Comarca options for the directory `<select>`; `listRegions`-eligible
 * comarques also carry their hub `href` for the inline "Veure pàgina de" link.
 */
export function buildFestaMajorRegionOptions(
  calendar: FestaMajorCalendar,
  locale: AppLocale = "ca",
  formatLinkLabel?: (regionName: string) => string,
): DirectoryRegionOption[] {
  const indexable = new Set(listRegions(calendar).map((r) => r.slug));
  return buildDirectoryRegionOptions(calendar.towns, locale).map((option) =>
    indexable.has(option.slug)
      ? {
          ...option,
          href: festaMajorPath(option.slug),
          ...(formatLinkLabel
            ? { linkLabel: formatLinkLabel(option.name) }
            : {}),
        }
      : option,
  );
}

/** Month-rail options from `groupByRollingMonth` groups; anchor ids and labels precomputed server-side. */
export function buildDirectoryMonthOptions(
  groups: readonly [string, FestaMajorTownSummary[]][],
  today: string,
  locale: AppLocale = "ca",
): DirectoryMonthOption[] {
  const shortMonths = getShortMonthNames(locale);
  const currentMonth = today.slice(5, 7);
  return groups.map(([month, monthTowns]) => {
    const rawShort = shortMonths[Number(month) - 1] ?? month;
    return {
      month,
      anchorId: monthAnchorId(month),
      label:
        rawShort.charAt(0).toLocaleUpperCase(locale) + rawShort.slice(1),
      count: monthTowns.length,
      isCurrent: month === currentMonth,
    };
  });
}

/** Indexable hub paths for the sitemap: regions and towns. */
export function indexableHubPaths(calendar: FestaMajorCalendar): string[] {
  return [
    ...listRegions(calendar).map((region) => festaMajorPath(region.slug)),
    ...calendar.towns.filter(isIndexableTown).map((t) => festaMajorPath(t.slug)),
  ];
}
