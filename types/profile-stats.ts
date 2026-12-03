import type {
  ProfileStatsEvent,
  ProfileStatsPhase,
  ProfileStatsWindowInfo,
} from "types/api/profile-stats";

export type ProfileStatsPeriod = "7d";
export type ProfileStatsFilter = "all" | ProfileStatsPhase;

/** The period, list filter and page the private URL carries. */
export interface ProfileStatsView {
  period: ProfileStatsPeriod;
  filter: ProfileStatsFilter;
  /** 1-based, as in the news lists. The backend counts from 0. */
  page: number;
  /** The local preview's fixture, carried through every link so paging keeps it. */
  scenario?: ProfileStatsScenario;
}

/** "el 22" (on), "del 22" (of) or "al 22" (to), for the dates in the copy. */
export type ProfileStatsDayForm = "on" | "of" | "to";

/** What a fixture report holds. "error" and "slow" only change how it is read. */
export type ProfileStatsReportScenario = "default" | "empty" | "many";

/** The local preview's `?escenari=` choices. */
export type ProfileStatsScenario = ProfileStatsReportScenario | "error" | "slow";

/** What a Next page receives as `searchParams`. */
export type ProfileStatsSearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

/** The owner's whole account, as the local fixtures hold it. */
export interface ProfileStatsFixtureDataset extends ProfileStatsWindowInfo {
  events: ProfileStatsEvent[];
}
