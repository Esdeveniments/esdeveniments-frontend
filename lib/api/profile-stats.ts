import "server-only";
import { connection } from "next/server";
import { isProfileStatsPreviewEnabled } from "@config/profile-stats";
import { madridWallClockMs, wallClockDay } from "@utils/event-window";
import type { ProfileStatsReport } from "types/api/profile-stats";
import type {
  ProfileStatsPeriod,
  ProfileStatsScenario,
} from "types/profile-stats";

/**
 * Private report for the signed-in owner. Until the backend serves
 * `GET /api/users/me/events/stats`, only a local preview build answers, from
 * fixtures. Replace the body with an external wrapper call (`fetchWithHmac`,
 * Zod parse, rethrow on failure) and drop `scenario`.
 */
export async function fetchProfileStats(
  _period: ProfileStatsPeriod,
  scenario: ProfileStatsScenario,
): Promise<ProfileStatsReport> {
  await connection();
  if (!isProfileStatsPreviewEnabled()) {
    throw new Error("Profile statistics API is not connected");
  }
  const { loadProfileStatsFixture } = await import("./profile-stats-fixtures");
  return loadProfileStatsFixture(wallClockDay(madridWallClockMs(new Date())), scenario);
}
