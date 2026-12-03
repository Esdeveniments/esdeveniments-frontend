import "server-only";
import { addDaysYmd } from "@utils/date-helpers";
import type {
  ProfileStatsEvent,
  ProfileStatsMetric,
  ProfileStatsReport,
} from "types/api/profile-stats";
import type {
  ProfileStatsReportScenario,
  ProfileStatsScenario,
} from "types/profile-stats";

const WINDOW_DAYS = 7;
// The seven days end on the latest complete day, after the three days GA4
// may still update a daily export.
const COMPLETE_DAY_LAG = 3;
const SLOW_MS = 3000;

const complete = (count: number): ProfileStatsMetric => ({
  status: "complete",
  count,
});

/**
 * Local-only report for the Estadístiques UI. One rich owner covers every
 * state the screens render: recorded zero, partial dates, pending, unavailable,
 * a later coverage start and a very long title.
 */
export function buildProfileStatsFixture(
  today: string,
  scenario: ProfileStatsReportScenario = "default",
): ProfileStatsReport {
  const to = addDaysYmd(today, -COMPLETE_DAY_LAG);
  const from = addDaysYmd(to, 1 - WINDOW_DAYS);
  const day = (offset: number) => addDaysYmd(today, offset);
  const base = {
    window: { from, to },
    lastRefreshedAt: `${today}T05:00:00.000Z`,
  };

  if (scenario === "empty") {
    return {
      ...base,
      totals: { views: complete(0), websiteClicks: complete(0), favorites: 0 },
      events: [],
    };
  }

  const events: ProfileStatsEvent[] = [
    {
      id: "6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f0001",
      title:
        "Nit de jazz a la plaça del Poble amb orquestra de cambra i convidats especials de tota Catalunya",
      startDate: day(9),
      endDate: null,
      city: "Sabadell",
      phase: "upcoming",
      views: complete(44),
      websiteClicks: complete(7),
      favorites: 6,
    },
    {
      id: "6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f0002",
      title: "Cinema a la fresca",
      startDate: day(16),
      endDate: null,
      city: "Terrassa",
      phase: "upcoming",
      views: complete(18),
      websiteClicks: complete(0),
      favorites: 2,
    },
    {
      id: "6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f0003",
      title: "Concert de Nadal",
      startDate: day(30),
      endDate: null,
      city: "Cerdanyola del Vallès",
      phase: "upcoming",
      views: { status: "pending", expectedOn: addDaysYmd(today, 1) },
      websiteClicks: { status: "pending", expectedOn: addDaysYmd(today, 1) },
      favorites: 0,
    },
    {
      id: "6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f0004",
      title: "Fira d'artesania de tardor",
      startDate: day(-12),
      endDate: day(-11),
      city: "Castellar del Vallès",
      phase: "past",
      views: { status: "partial", count: 21, from: addDaysYmd(from, 3), to },
      websiteClicks: { status: "partial", count: 4, from: addDaysYmd(from, 3), to },
      favorites: 4,
      coverageStart: addDaysYmd(from, 3),
    },
    {
      id: "6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f0005",
      title: "Exposició de fotografia local",
      startDate: day(-40),
      endDate: day(-33),
      city: null,
      phase: "past",
      views: { status: "unavailable" },
      websiteClicks: { status: "unavailable" },
      favorites: 1,
    },
  ];

  return {
    ...base,
    totals: {
      views: { status: "partial", count: 83, from, to },
      websiteClicks: { status: "partial", count: 11, from, to },
      favorites: events.reduce((sum, event) => sum + event.favorites, 0),
    },
    events,
  };
}

/** The fixture a scenario asks for. "error" rejects and "slow" waits, to exercise retry and loading. */
export async function loadProfileStatsFixture(
  today: string,
  scenario: ProfileStatsScenario,
): Promise<ProfileStatsReport> {
  if (scenario === "error") throw new Error("Profile statistics fixture: error scenario");
  if (scenario === "slow") await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
  return buildProfileStatsFixture(today, scenario === "empty" ? "empty" : "default");
}
