import type { EventSummaryResponseDTO } from "types/api/event";
import type {
  FestaDetailResponseDTO,
  FestaEditionSummaryDTO,
} from "types/api/festa";
import type {
  FestaMajorAct,
  FestaMajorCalendar,
  FestaMajorEdition,
  FestaMajorEditionSummary,
  FestaMajorFestaLink,
  FestaMajorPlacedAct,
  FestaMajorTownData,
  FestaMajorTownSummary,
  FestaMajorYearChoice,
} from "types/festa-major";
import { FESTA_MAJOR_MIN_INDEXABLE_ACTS } from "./constants";
import { isWithinSwitchWindow } from "./date-helpers";
import {
  actHasPage,
  compareActs,
  mainEdition,
  pickYear,
  toFestaMajorAct,
} from "./festa-major";
import { comparePlaceNames } from "./string-helpers";

/** A lean act plus its town, or null for events without a town or date. */
export function toPlacedAct(
  event: EventSummaryResponseDTO,
): FestaMajorPlacedAct | null {
  const act = toFestaMajorAct(event);
  if (!act || !event.city?.slug || !event.city.name) return null;
  return {
    ...act,
    citySlug: event.city.slug,
    cityName: event.city.name,
    regionSlug: event.region?.slug ?? null,
    regionName: event.region?.name ?? null,
  };
}

const monthDay = (date: string): string => date.slice(5);

// ---------- Phase 2: backend festa + festa_edition model ----------

/** Backend `festa.kind` values a town hub cares about. */
export const FESTA_MAJOR_KIND = "FESTA_MAJOR";
export const BARRI_FESTA_KIND = "BARRI_FESTA";
/** Town hubs fetch municipal and neighbourhood festes together, then split. */
export const TOWN_FESTA_KINDS = `${FESTA_MAJOR_KIND},${BARRI_FESTA_KIND}`;

// Editions in [year - 2, year + 1]: the 2-year indexing hysteresis needs the
// back years and the year switch needs the announced one, in ONE request.
export const festaEditionRange = (year: number): { from: string; to: string } => ({
  from: `${year - 2}-01-01`,
  to: `${year + 1}-12-31`,
});

/** Editions of one festa hub grouped by their season year. */
export function editionsBySeason(
  editions: readonly FestaEditionSummaryDTO[],
): Map<number, FestaEditionSummaryDTO[]> {
  const bySeason = new Map<number, FestaEditionSummaryDTO[]>();
  for (const edition of editions) {
    bySeason.set(edition.season, [
      ...(bySeason.get(edition.season) ?? []),
      edition,
    ]);
  }
  return bySeason;
}

/**
 * 2-year indexing hysteresis: a town stays indexable while ANY season in
 * [currentYear - 2, currentYear + 1] reached the act threshold - so a town
 * that passed the gate two years ago doesn't drop out during a lean year.
 */
export function isTownIndexableFromEditions(
  editions: readonly FestaEditionSummaryDTO[],
  currentYear: number,
): boolean {
  const totals = new Map<number, number>();
  for (const edition of editions) {
    totals.set(
      edition.season,
      (totals.get(edition.season) ?? 0) + edition.actCount,
    );
  }
  for (const [season, total] of totals) {
    if (
      season >= currentYear - 2 &&
      season <= currentYear + 1 &&
      total >= FESTA_MAJOR_MIN_INDEXABLE_ACTS
    ) {
      return true;
    }
  }
  return false;
}

const countSeasonActs = (
  editions: readonly FestaEditionSummaryDTO[] | undefined,
): number => (editions ?? []).reduce((sum, e) => sum + e.actCount, 0);

const earliestSeasonStart = (
  editions: readonly FestaEditionSummaryDTO[] | undefined,
): string => (editions ?? []).map((e) => e.startDate).sort()[0] ?? "";

/**
 * Which season a festa hub shows. 4-month switch: a next-year edition only
 * takes over once it starts within four months (or already started) and the
 * current year is fully over; the current year only wins over a populated
 * previous year under the same window rule. A season with acts is always
 * picked so a hub never renders empty.
 */
export function pickFestaHubSeason(
  bySeason: ReadonlyMap<number, readonly FestaEditionSummaryDTO[]>,
  currentYear: number,
  today: string,
): FestaMajorYearChoice {
  const next = currentYear + 1;
  const prev = currentYear - 1;
  const nextEds = bySeason.get(next) ?? [];
  const currEds = bySeason.get(currentYear) ?? [];
  const nextCount = countSeasonActs(nextEds);
  const currCount = countSeasonActs(currEds);
  const prevCount = countSeasonActs(bySeason.get(prev));

  if (
    nextCount > 0 &&
    isWithinSwitchWindow(earliestSeasonStart(nextEds), today) &&
    currEds.every((e) => e.endDate < today) &&
    ((currCount === 0 && prevCount === 0) ||
      pickYear(next, nextCount, Math.max(currCount, prevCount)).isCurrentYear)
  ) {
    return { currentYear, year: next, isCurrentYear: true };
  }
  if (currCount > 0) {
    if (prevCount === 0) {
      return { currentYear, year: currentYear, isCurrentYear: true };
    }
    if (
      isWithinSwitchWindow(earliestSeasonStart(currEds), today) &&
      pickYear(currentYear, currCount, prevCount).isCurrentYear
    ) {
      return { currentYear, year: currentYear, isCurrentYear: true };
    }
    return { currentYear, year: prev, isCurrentYear: false };
  }
  if (prevCount > 0) {
    return { currentYear, year: prev, isCurrentYear: false };
  }
  // Nothing in the usual seasons: pick the season whose acts are closest.
  const todayMs = Date.parse(`${today}T12:00:00Z`);
  let best: { season: number; distance: number } | null = null;
  for (const [season, editions] of bySeason) {
    if (countSeasonActs(editions) === 0) continue;
    const distance = Math.min(
      ...editions.map(
        (e) => Math.abs(Date.parse(`${e.startDate}T12:00:00Z`) - todayMs),
      ),
    );
    if (!best || distance < best.distance) best = { season, distance };
  }
  if (best) {
    return { currentYear, year: best.season, isCurrentYear: best.season === currentYear };
  }
  return { currentYear, year: currentYear, isCurrentYear: true };
}

/** A backend edition row as a hub edition summary (no acts). */
export const editionToFestaSummary = (
  edition: FestaEditionSummaryDTO,
): FestaMajorEditionSummary => ({
  key: edition.festaSlug,
  label: edition.festaName,
  start: edition.startDate,
  end: edition.endDate,
  count: edition.actCount,
  ...(edition.imageUrl ? { imageUrl: edition.imageUrl } : {}),
  editionId: edition.editionId,
  festaSlug: edition.festaSlug,
  legacyKey: edition.legacyKey,
  coverageMode: edition.coverageMode,
  officialUrl: edition.officialUrl,
});

/**
 * The Catalonia-wide calendar from public editions: every town that has any,
 * by its main festa's date. Backend data is complete (no request caps).
 */
export function summarizeFestesCalendar(
  editions: readonly FestaEditionSummaryDTO[],
  currentYear: number,
  today: string,
): FestaMajorCalendar {
  const byTown = new Map<string, FestaEditionSummaryDTO[]>();
  for (const edition of editions) {
    byTown.set(edition.city.slug, [
      ...(byTown.get(edition.city.slug) ?? []),
      edition,
    ]);
  }
  const towns: FestaMajorTownSummary[] = [];
  for (const [slug, townEditions] of byTown) {
    const bySeason = editionsBySeason(townEditions);
    const choice = pickFestaHubSeason(bySeason, currentYear, today);
    const shown = (bySeason.get(choice.year) ?? [])
      .slice()
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    const shownSummaries = shown.map(editionToFestaSummary);
    const main = mainEdition(shownSummaries);
    if (!main) continue;
    // Announced (not yet switched) seasons ride along, like the old January
    // lookahead: cards show them, they don't drive `count` or `main`.
    const announced = [...bySeason.keys()]
      .filter((season) => season > choice.year)
      .sort()
      .flatMap((season) =>
        (bySeason.get(season) ?? []).map(editionToFestaSummary),
      );
    const [{ city, region }] = townEditions;
    towns.push({
      ...choice,
      slug,
      name: city.name,
      regionSlug: region?.slug ?? null,
      regionName: region?.name ?? null,
      count: countSeasonActs(shown),
      main,
      editions: [...shownSummaries, ...announced],
      indexable: isTownIndexableFromEditions(townEditions, currentYear),
    });
  }
  towns.sort(
    (a, b) =>
      a.main.start.slice(5).localeCompare(b.main.start.slice(5)) ||
      comparePlaceNames(a.name, b.name, "ca"),
  );
  return { currentYear, towns, complete: true };
}

/**
 * A town's hub from its public editions plus the fetched acts of the seasons
 * it shows. `editionDetails` keys are backend edition ids; a missing entry
 * degrades that edition to its summary (empty programme, count still right).
 */
export function buildFestaMajorTownFromFestes({
  editions,
  editionDetails,
  currentYear,
  today,
}: {
  editions: readonly FestaEditionSummaryDTO[];
  editionDetails: ReadonlyMap<number, FestaDetailResponseDTO>;
  currentYear: number;
  today: string;
}): { town: FestaMajorTownData; festes: FestaMajorFestaLink[] } {
  const bySeason = editionsBySeason(editions);
  const choice = pickFestaHubSeason(bySeason, currentYear, today);
  const shownYear = choice.year;
  const shown = (bySeason.get(shownYear) ?? [])
    .slice()
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const announcedSeasons = [...bySeason.keys()]
    .filter((season) => season > shownYear)
    .sort();
  const announcedEditions = announcedSeasons.flatMap(
    (season) => bySeason.get(season) ?? [],
  );

  const actsOf = (edition: FestaEditionSummaryDTO): FestaMajorAct[] =>
    (editionDetails.get(edition.editionId)?.acts ?? [])
      .map(toFestaMajorAct)
      .filter((act): act is FestaMajorAct => act !== null)
      .sort(compareActs);

  const shownEditions: FestaMajorEdition[] = shown.map((edition) => ({
    key: edition.festaSlug,
    label: edition.festaName,
    start: edition.startDate,
    end: edition.endDate,
    acts: actsOf(edition),
    editionId: edition.editionId,
    festaSlug: edition.festaSlug,
    legacyKey: edition.legacyKey,
    coverageMode: edition.coverageMode,
    officialUrl: edition.officialUrl,
  }));
  const main = mainEdition(shownEditions);
  const announced = announcedEditions
    .flatMap(actsOf)
    .sort(compareActs);

  // One link per festa: its edition in the shown season when it has one,
  // otherwise the newest season it appears in (announced or past).
  const previousSeasonEditions = bySeason.get(shownYear - 1) ?? [];
  const festaByKey = new Map<string, FestaEditionSummaryDTO>();
  for (const edition of [
    ...previousSeasonEditions,
    ...announcedEditions,
    ...shown,
  ]) {
    festaByKey.set(edition.festaSlug, edition);
  }
  const festes: FestaMajorFestaLink[] = [...festaByKey.values()]
    .map((edition) => {
      const actEnd = edition.firstActEndDate ?? edition.endDate;
      return {
        key: edition.festaSlug,
        label: edition.festaName,
        start: edition.startDate,
        end: edition.endDate,
        year: edition.season,
        inProgramme: edition.season === shownYear,
        firstActSlug:
          edition.firstActSlug && actHasPage({ endDate: actEnd }, today)
            ? edition.firstActSlug
            : null,
        count: edition.actCount,
        editionId: edition.editionId,
        festaSlug: edition.festaSlug,
        legacyKey: edition.legacyKey,
        coverageMode: edition.coverageMode,
        officialUrl: edition.officialUrl,
      };
    })
    .sort(
      (a, b) =>
        monthDay(a.start).localeCompare(monthDay(b.start)) ||
        a.key.localeCompare(b.key),
    );

  return {
    town: {
      ...choice,
      acts: shownEditions.flatMap((e) => e.acts).sort(compareActs),
      editions: shownEditions,
      previousEditions: (bySeason.get(shownYear - 1) ?? []).map(
        editionToFestaSummary,
      ),
      announced,
      coverageMode: main?.coverageMode,
      officialUrl: main?.officialUrl ?? null,
    },
    festes,
  };
}

/**
 * Neighbourhood festes (BARRI_FESTA) of a town as hub links: one per unique
 * festa, pointing to its newest season. They never join the municipal
 * programme, so `inProgramme` is always false.
 */
export function barriFestaLinks(
  editions: readonly FestaEditionSummaryDTO[],
  today: string,
): FestaMajorFestaLink[] {
  const byFesta = new Map<string, FestaEditionSummaryDTO>();
  for (const edition of editions) {
    if (edition.kind !== BARRI_FESTA_KIND) continue;
    const current = byFesta.get(edition.festaSlug);
    if (!current || edition.season > current.season) {
      byFesta.set(edition.festaSlug, edition);
    }
  }
  return [...byFesta.values()]
    .map((edition) => {
      const actEnd = edition.firstActEndDate ?? edition.endDate;
      return {
        key: edition.festaSlug,
        label: edition.festaName,
        start: edition.startDate,
        end: edition.endDate,
        year: edition.season,
        inProgramme: false,
        firstActSlug:
          edition.firstActSlug && actHasPage({ endDate: actEnd }, today)
            ? edition.firstActSlug
            : null,
        count: edition.actCount,
        editionId: edition.editionId,
        festaSlug: edition.festaSlug,
        legacyKey: edition.legacyKey,
        coverageMode: edition.coverageMode,
        officialUrl: edition.officialUrl,
      };
    })
    .sort(
      (a, b) =>
        monthDay(a.start).localeCompare(monthDay(b.start)) ||
        a.key.localeCompare(b.key),
    );
}
