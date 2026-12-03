/**
 * What the Estadístiques UI reads. The private API
 * (`GET /api/users/me/events/stats`) supplies this shape later; today only
 * local fixtures do. Days are "YYYY-MM-DD" Madrid calendar days.
 */

export type ProfileStatsPeriod = "7d";
export type ProfileStatsFilter = "all" | "upcoming" | "past";

/** The period and list filter the private URL carries. */
export interface ProfileStatsView {
  period: ProfileStatsPeriod;
  filter: ProfileStatsFilter;
}

export type ProfileStatsPhase = Exclude<ProfileStatsFilter, "all">;

/** A count over the reporting window, or why there is none. */
export type ProfileStatsMetric =
  | { status: "complete"; count: number }
  | { status: "partial"; count: number; from: string; to: string }
  | { status: "pending"; expectedOn?: string }
  | { status: "unavailable" };

export interface ProfileStatsEvent {
  /** Stable event ID: the same through slug, language and date changes. */
  id: string;
  title: string;
  startDate: string;
  endDate: string | null;
  city: string | null;
  phase: ProfileStatsPhase;
  views: ProfileStatsMetric;
  websiteClicks: ProfileStatsMetric;
  /** Current count, outside the reporting window. */
  favorites: number;
  /** First day with verified ownership and coverage, when later than the window start. */
  coverageStart?: string;
}

export interface ProfileStatsReport {
  window: { from: string; to: string };
  /** ISO instant of the last successful refresh. */
  lastRefreshedAt: string;
  /** Over every eligible event, not only the ones in `events`. */
  totals: {
    views: ProfileStatsMetric;
    websiteClicks: ProfileStatsMetric;
    favorites: number;
  };
  events: ProfileStatsEvent[];
}

export type ProfileStatsScenario = "default" | "empty" | "error" | "slow";

/** "el 22" (on), "del 22" (of) or "al 22" (to), for the dates in the copy. */
export type ProfileStatsDayForm = "on" | "of" | "to";
