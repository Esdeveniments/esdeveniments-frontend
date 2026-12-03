import type { ProfileStatsEvent } from "types/api/profile-stats";
import type {
  ProfileStatsFilter,
  ProfileStatsPeriod,
  ProfileStatsView,
} from "types/profile-stats";

export const PROFILE_STATS_PATH = "/perfil/me/estadistiques";

const DEFAULT_PERIOD: ProfileStatsPeriod = "7d";
const DEFAULT_FILTER: ProfileStatsFilter = "all";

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

// Only the 7-day window exists in the first release; 28 and 90 days join
// this list when the import verifies their coverage.
const PERIODS: readonly ProfileStatsPeriod[] = [DEFAULT_PERIOD];

export function parseStatsView(
  params: Pick<URLSearchParams, "get">,
): ProfileStatsView {
  const period = params.get("periode") as ProfileStatsPeriod | null;
  const filter = FILTER_BY_QUERY_VALUE.get(params.get("filtre") ?? "");
  return {
    period: period && PERIODS.includes(period) ? period : DEFAULT_PERIOD,
    filter: filter ?? DEFAULT_FILTER,
  };
}

/** "?filtre=propers", or "" when everything is at its default. */
export function buildStatsQuery({ period, filter }: ProfileStatsView): string {
  const params = new URLSearchParams();
  if (period !== DEFAULT_PERIOD) params.set("periode", period);
  if (filter !== DEFAULT_FILTER) params.set("filtre", FILTER_QUERY_VALUE[filter]);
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

const byId = (a: ProfileStatsEvent, b: ProfileStatsEvent): number =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

const upcomingFirst = (a: ProfileStatsEvent, b: ProfileStatsEvent): number =>
  a.startDate.localeCompare(b.startDate) || byId(a, b);

const mostRecentFirst = (a: ProfileStatsEvent, b: ProfileStatsEvent): number =>
  b.startDate.localeCompare(a.startDate) || byId(a, b);

/** Upcoming events by date, then past events from the most recent. */
export function filterStatsEvents(
  events: readonly ProfileStatsEvent[],
  filter: ProfileStatsFilter,
): ProfileStatsEvent[] {
  const upcoming = events
    .filter((event) => event.phase === "upcoming")
    .sort(upcomingFirst);
  const past = events
    .filter((event) => event.phase === "past")
    .sort(mostRecentFirst);
  if (filter === "upcoming") return upcoming;
  if (filter === "past") return past;
  return [...upcoming, ...past];
}

export function countStatsEvents(
  events: readonly ProfileStatsEvent[],
): Record<ProfileStatsFilter, number> {
  const upcoming = events.filter((event) => event.phase === "upcoming").length;
  return {
    all: events.length,
    upcoming,
    past: events.length - upcoming,
  };
}
