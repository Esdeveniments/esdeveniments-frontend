import type { PagedResponseDTO } from "types/api/event";

/**
 * What the Estadístiques UI reads. The private API
 * (`GET /api/users/me/events/stats`) supplies this shape later; today only
 * local fixtures do. Days are "YYYY-MM-DD" Madrid calendar days.
 */

export type ProfileStatsPhase = "upcoming" | "past";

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
  /** Public page slug: the detail links to `/e/<slug>`; null hides the link. */
  slug: string | null;
  imageUrl: string | null;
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

/** Reporting dates and freshness, shared by both reads. */
export interface ProfileStatsWindowInfo {
  window: { from: string; to: string };
  /** ISO instant of the last successful refresh. */
  lastRefreshedAt: string;
}

/** GET /api/users/me/events/stats: version 2 of the contract. */
export interface ProfileStatsOverviewResponse extends ProfileStatsWindowInfo {
  /** Over every eligible event, not only the page below. */
  totals: {
    views: ProfileStatsMetric;
    websiteClicks: ProfileStatsMetric;
    favorites: number;
  };
  /** Over every eligible event, whatever the filter. */
  counts: { all: number; upcoming: number; past: number };
  /** One page of the filter, sorted by the backend. */
  events: PagedResponseDTO<ProfileStatsEvent>;
}

/** GET /api/users/me/events/{eventId}/stats. */
export interface ProfileStatsEventResponse extends ProfileStatsWindowInfo {
  event: ProfileStatsEvent;
}

/** The owner's whole account, as the local fixtures hold it. */
export interface ProfileStatsFixtureDataset extends ProfileStatsWindowInfo {
  events: ProfileStatsEvent[];
}
