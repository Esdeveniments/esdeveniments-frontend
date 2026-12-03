import "server-only";
import { connection } from "next/server";
import { isProfileStatsPreviewEnabled } from "@config/profile-stats";
import { PROFILE_STATS_PAGE_SIZE } from "@utils/constants";
import { madridWallClockMs, wallClockDay } from "@utils/event-window";
import {
  parseProfileStatsEvent,
  parseProfileStatsOverview,
} from "@lib/validation/profile-stats";
import type {
  ProfileStatsEventResponse,
  ProfileStatsOverviewResponse,
} from "types/api/profile-stats";
import type {
  ProfileStatsPeriod,
  ProfileStatsScenario,
  ProfileStatsView,
} from "types/profile-stats";

/**
 * Private reads for the signed-in owner, as the contract in
 * `docs/profile-statistics-api-contract.md` defines them. Until the backend
 * serves them, only a local preview build answers, from fixtures that act as
 * the backend. Replace the two bodies with external wrapper calls
 * (`fetchWithHmac` with the owner's Bearer token) and drop `scenario`, which
 * also lives in `view.scenario` and the `escenari` URL parameter
 * (`utils/profile-stats.ts`). Both
 * validate with Zod: anything the UI cannot render throws, and the page shows
 * its retry state.
 */
async function loadDataset(scenario: ProfileStatsScenario) {
  await connection();
  if (!isProfileStatsPreviewEnabled()) {
    throw new Error("Profile statistics API is not connected");
  }
  const fixtures = await import("./profile-stats-fixtures");
  const today = wallClockDay(madridWallClockMs(new Date()));
  return { fixtures, dataset: await fixtures.loadProfileStatsDataset(today, scenario) };
}

export async function fetchProfileStatsOverview(
  view: ProfileStatsView,
  scenario: ProfileStatsScenario,
): Promise<ProfileStatsOverviewResponse> {
  const { dataset, fixtures } = await loadDataset(scenario);
  return parseProfileStatsOverview(
    fixtures.buildOverviewResponse(dataset, {
      filter: view.filter,
      page: view.page - 1,
      size: PROFILE_STATS_PAGE_SIZE,
    }),
  );
}

/** Null is the backend's 404: the event does not exist, was deleted or is not the owner's. */
export async function fetchProfileStatsEvent(
  eventId: string,
  _period: ProfileStatsPeriod,
  scenario: ProfileStatsScenario,
): Promise<ProfileStatsEventResponse | null> {
  const { dataset, fixtures } = await loadDataset(scenario);
  const response = fixtures.buildEventResponse(dataset, eventId);
  return response ? parseProfileStatsEvent(response) : null;
}
