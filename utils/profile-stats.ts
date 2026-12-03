import { isProfileStatsPreviewEnabled } from "@config/profile-stats";
import type {
  ProfileStatsFilter,
  ProfileStatsPeriod,
  ProfileStatsScenario,
  ProfileStatsView,
} from "types/profile-stats";

export const PROFILE_STATS_PATH = "/perfil/me/estadistiques";

const DEFAULT_PERIOD: ProfileStatsPeriod = "7d";
const DEFAULT_FILTER: ProfileStatsFilter = "all";
const DEFAULT_PAGE = 1;
// Digits only, no leading zero, six at most: the page stays a plain integer.
// A longer or malformed value falls back to page 1.
const PAGE_PATTERN = /^[1-9]\d{0,5}$/;

const FILTER_QUERY_VALUE: Record<ProfileStatsFilter, string> = {
  all: "tots",
  upcoming: "propers",
  past: "passats",
};

const FILTER_BY_QUERY_VALUE = new Map(
  Object.entries(FILTER_QUERY_VALUE).map(([filter, value]) => [
    value,
    filter as ProfileStatsFilter,
  ]),
);

export const PROFILE_STATS_SCENARIOS: readonly ProfileStatsScenario[] = [
  "empty",
  "many",
  "error",
  "slow",
];

// Only the 7-day window exists in the first release; 28 and 90 days join
// this list when the import verifies their coverage.
const PERIODS: readonly ProfileStatsPeriod[] = [DEFAULT_PERIOD];

export function parseStatsView(
  params: Pick<URLSearchParams, "get">,
): ProfileStatsView {
  const period = params.get("periode") as ProfileStatsPeriod | null;
  const filter = FILTER_BY_QUERY_VALUE.get(params.get("filtre") ?? "");
  const rawPage = params.get("pagina");
  return {
    period: period && PERIODS.includes(period) ? period : DEFAULT_PERIOD,
    filter: filter ?? DEFAULT_FILTER,
    page: rawPage && PAGE_PATTERN.test(rawPage) ? Number(rawPage) : DEFAULT_PAGE,
    scenario: isProfileStatsPreviewEnabled()
      ? PROFILE_STATS_SCENARIOS.find((s) => s === params.get("escenari"))
      : undefined,
  };
}

/** "?filtre=propers&pagina=2", or "" when everything is at its default. */
export function buildStatsQuery({
  period,
  filter,
  page,
  scenario,
}: ProfileStatsView): string {
  const params = new URLSearchParams();
  if (period !== DEFAULT_PERIOD) params.set("periode", period);
  if (filter !== DEFAULT_FILTER) params.set("filtre", FILTER_QUERY_VALUE[filter]);
  if (page !== DEFAULT_PAGE) params.set("pagina", String(page));
  if (scenario) params.set("escenari", scenario);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const buildStatsOverviewHref = (view: ProfileStatsView): string =>
  `${PROFILE_STATS_PATH}${buildStatsQuery(view)}`;

export const buildStatsEventHref = (
  eventId: string,
  view: ProfileStatsView,
): string =>
  `${PROFILE_STATS_PATH}/${encodeURIComponent(eventId)}${buildStatsQuery(view)}`;
