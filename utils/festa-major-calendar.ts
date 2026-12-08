import type {
  FestaMajorCalendar,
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
  formatMonthHeading,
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

/** Every town with festa major acts this year (or last year), by its main festa's date. */
export function summarizeTowns(
  currentActs: FestaMajorPlacedAct[],
  previousActs: FestaMajorPlacedAct[],
  currentYear: number,
  complete: boolean,
): FestaMajorCalendar {
  const current = byTown(startingIn(currentActs, currentYear));
  const previous = byTown(startingIn(previousActs, currentYear - 1));
  const towns: FestaMajorTownSummary[] = [];
  for (const slug of new Set([...current.keys(), ...previous.keys()])) {
    const thisYear = current.get(slug) ?? [];
    const lastYear = previous.get(slug) ?? [];
    const choice = pickYear(currentYear, thisYear.length, lastYear.length);
    const acts = choice.isCurrentYear ? thisYear : lastYear;
    const [{ cityName, regionSlug, regionName }] = acts;
    const editions = groupEditions(acts, cityName).map(summarizeEdition);
    const main = mainEdition(editions);
    if (!main) continue;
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

/**
 * Towns by the month ("01"–"12") of their festa, in the given order. With
 * `today`, a festa already on is listed under today's month. By month only:
 * last-year towns share this year's months.
 */
export function groupByMonth(
  towns: FestaMajorTownSummary[],
  today?: string,
): [string, FestaMajorTownSummary[]][] {
  const months = new Map<string, FestaMajorTownSummary[]>();
  for (const town of towns) {
    const date = today && town.main.start < today ? today : town.main.start;
    const month = date.slice(5, 7);
    months.set(month, [...(months.get(month) ?? []), town]);
  }
  return [...months];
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

/** Month-rail options from `groupByMonth` groups; anchor ids and labels precomputed server-side. */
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
      fullLabel: formatMonthHeading(`2000-${month}-01`, locale),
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
