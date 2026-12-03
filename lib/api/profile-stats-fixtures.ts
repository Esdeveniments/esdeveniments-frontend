import "server-only";
import { addDaysYmd } from "@utils/date-helpers";
import type {
  ProfileStatsEvent,
  ProfileStatsEventResponse,
  ProfileStatsMetric,
  ProfileStatsOverviewResponse,
} from "types/api/profile-stats";
import type {
  ProfileStatsFilter,
  ProfileStatsFixtureDataset,
  ProfileStatsReportScenario,
  ProfileStatsScenario,
} from "types/profile-stats";

const IMAGE = "https://www.esdeveniments.cat/static/images/hero-castellers-m800.webp";
const WINDOW_DAYS = 7;
// The seven days end on the latest complete day, after the three days GA4
// may still update a daily export.
const COMPLETE_DAY_LAG = 3;
const SLOW_MS = 3000;

const complete = (count: number): ProfileStatsMetric => ({
  status: "complete",
  count,
});

const MANY_TITLES = [
  "Concert de primavera",
  "Taller de ceràmica per a famílies",
  "Visita guiada al nucli antic",
  "Mercat de pagès",
  "Cinema a la fresca",
  "Xerrada sobre la memòria del barri",
  "Festa de cap d'any a la plaça Major amb orquestra i foc d'artifici per a tota la vila",
  "Ruta de senderisme pel Montseny",
];

const MANY_CITIES = ["Sabadell", "Terrassa", "Castellar del Vallès", null, "Cerdanyola del Vallès"];

/** A larger account, to exercise pages, tab counts and the pager. */
function buildManyEvents(today: string, window: { from: string; to: string }): ProfileStatsEvent[] {
  return Array.from({ length: 45 }, (_, i) => {
    const upcoming = i % 3 !== 2;
    const startDate = upcoming
      ? addDaysYmd(today, 1 + ((i * 2) % 40))
      : addDaysYmd(today, -(3 + ((i * 3) % 80)));
    const state = i % 9;
    const count = (i * 7) % 60;
    const views: ProfileStatsMetric =
      state === 6
        ? { status: "partial", count, from: addDaysYmd(window.from, 2), to: window.to }
        : state === 7 && upcoming
          ? { status: "pending", expectedOn: addDaysYmd(today, 1) }
          : state === 8 && !upcoming
            ? { status: "unavailable" }
            : complete(count);
    return {
      id: `6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f${(0x100 + i).toString(16).padStart(4, "0")}`,
      title: `${MANY_TITLES[i % MANY_TITLES.length]} ${i + 1}`,
      slug: `acte-${i + 1}`,
      imageUrl: i % 2 === 0 ? IMAGE : null,
      startDate,
      endDate: null,
      city: MANY_CITIES[i % MANY_CITIES.length],
      phase: upcoming ? "upcoming" : "past",
      views,
      websiteClicks: views.status === "complete" ? complete(Math.floor(count / 6)) : views,
      favorites: i % 5,
      coverageStart: state === 6 ? addDaysYmd(window.from, 2) : undefined,
    };
  });
}

/**
 * The owner's whole account, as the backend would hold it. Local only: the
 * default one is small and covers every state the screens render (recorded
 * zero, partial dates, pending, unavailable, a later coverage start, a very
 * long title, with and without an image).
 */
export function buildProfileStatsDataset(
  today: string,
  scenario: ProfileStatsReportScenario = "default",
): ProfileStatsFixtureDataset {
  const to = addDaysYmd(today, -COMPLETE_DAY_LAG);
  const from = addDaysYmd(to, 1 - WINDOW_DAYS);
  const day = (offset: number) => addDaysYmd(today, offset);
  const base = { window: { from, to }, lastRefreshedAt: `${today}T05:00:00.000Z` };

  if (scenario === "empty") return { ...base, events: [] };
  if (scenario === "many") return { ...base, events: buildManyEvents(today, base.window) };

  return {
    ...base,
    events: [
      {
        id: "6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f0001",
        title:
          "Nit de jazz a la plaça del Poble amb orquestra de cambra i convidats especials de tota Catalunya",
        slug: "nit-de-jazz-a-la-placa-del-poble",
        imageUrl: IMAGE,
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
        slug: "cinema-a-la-fresca",
        imageUrl: null,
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
        slug: "concert-de-nadal",
        imageUrl: IMAGE,
        startDate: day(30),
        endDate: null,
        city: "Cerdanyola del Vallès",
        phase: "upcoming",
        views: { status: "pending", expectedOn: day(1) },
        websiteClicks: { status: "pending", expectedOn: day(1) },
        favorites: 0,
      },
      {
        id: "6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f0004",
        title: "Fira d'artesania de tardor",
        slug: "fira-d-artesania-de-tardor",
        imageUrl: IMAGE,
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
        slug: "exposicio-de-fotografia-local",
        imageUrl: null,
        startDate: day(-40),
        endDate: day(-33),
        city: null,
        phase: "past",
        views: { status: "unavailable" },
        websiteClicks: { status: "unavailable" },
        favorites: 1,
      },
    ],
  };
}

const sumActivity = (
  events: ProfileStatsEvent[],
  key: "views" | "websiteClicks",
  window: { from: string; to: string },
): ProfileStatsMetric => {
  let count = 0;
  let seen = false;
  let allComplete = true;
  for (const event of events) {
    const metric = event[key];
    if (metric.status === "complete" || metric.status === "partial") {
      count += metric.count;
      seen = true;
    }
    if (metric.status !== "complete") allComplete = false;
  }
  if (!seen) {
    const pending = events
      .map((event) => event[key])
      .filter((metric) => metric.status === "pending");
    if (pending.length === 0) return { status: "unavailable" };
    const expectedOn = pending
      .flatMap((metric) => (metric.expectedOn ? [metric.expectedOn] : []))
      .sort()[0];
    return { status: "pending", expectedOn };
  }
  return allComplete
    ? { status: "complete", count }
    : { status: "partial", count, from: window.from, to: window.to };
};

const byStartThenId = (direction: 1 | -1) => (a: ProfileStatsEvent, b: ProfileStatsEvent) =>
  direction * a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id);

/**
 * What the contract says GET /api/users/me/events/stats does: filter, sort
 * (upcoming by date, past from the most recent, ID as tie-break), count and
 * page over the whole account. `page` is 0-based, as on the backend.
 */
export function buildOverviewResponse(
  dataset: ProfileStatsFixtureDataset,
  { filter, page, size }: { filter: ProfileStatsFilter; page: number; size: number },
): ProfileStatsOverviewResponse {
  const upcoming = dataset.events.filter((e) => e.phase === "upcoming").sort(byStartThenId(1));
  const past = dataset.events.filter((e) => e.phase === "past").sort(byStartThenId(-1));
  const listed = filter === "upcoming" ? upcoming : filter === "past" ? past : [...upcoming, ...past];
  const totalPages = Math.ceil(listed.length / size);
  return {
    window: dataset.window,
    lastRefreshedAt: dataset.lastRefreshedAt,
    totals: {
      views: sumActivity(dataset.events, "views", dataset.window),
      websiteClicks: sumActivity(dataset.events, "websiteClicks", dataset.window),
      favorites: dataset.events.reduce((sum, event) => sum + event.favorites, 0),
    },
    counts: { all: dataset.events.length, upcoming: upcoming.length, past: past.length },
    events: {
      content: listed.slice(page * size, (page + 1) * size),
      currentPage: page,
      pageSize: size,
      totalElements: listed.length,
      totalPages,
      last: page >= totalPages - 1,
    },
  };
}

/** GET /api/users/me/events/{eventId}/stats: null is the contract's 404. */
export function buildEventResponse(
  dataset: ProfileStatsFixtureDataset,
  eventId: string,
): ProfileStatsEventResponse | null {
  const event = dataset.events.find(({ id }) => id === eventId);
  return event
    ? { window: dataset.window, lastRefreshedAt: dataset.lastRefreshedAt, event }
    : null;
}

/** The fixture a scenario asks for. "error" rejects and "slow" waits, to exercise retry and loading. */
export async function loadProfileStatsDataset(
  today: string,
  scenario: ProfileStatsScenario,
): Promise<ProfileStatsFixtureDataset> {
  if (scenario === "error") throw new Error("Profile statistics fixture: error scenario");
  if (scenario === "slow") await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
  return buildProfileStatsDataset(today, scenario === "empty" || scenario === "many" ? scenario : "default");
}
