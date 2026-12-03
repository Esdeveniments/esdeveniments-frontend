import type { ProfileStatsPhase } from "types/api/profile-stats";

export type ProfileStatsPeriod = "7d";
export type ProfileStatsFilter = "all" | ProfileStatsPhase;

/** The period and list filter the private URL carries. */
export interface ProfileStatsView {
  period: ProfileStatsPeriod;
  filter: ProfileStatsFilter;
}

/** "el 22" (on), "del 22" (of) or "al 22" (to), for the dates in the copy. */
export type ProfileStatsDayForm = "on" | "of" | "to";

/** What a fixture report holds. "error" and "slow" only change how it is read. */
export type ProfileStatsReportScenario = "default" | "empty";

/** The local preview's `?escenari=` choices. */
export type ProfileStatsScenario = ProfileStatsReportScenario | "error" | "slow";
