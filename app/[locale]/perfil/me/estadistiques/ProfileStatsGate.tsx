import type { ReactNode } from "react";
import { captureException } from "@sentry/nextjs";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import {
  getIdTokenFromCookies,
  getRefreshTokenFromCookies,
} from "@utils/auth-cookies";
import { getCurrentUser } from "@lib/auth/session";
import { fetchProfileStats } from "@lib/api/profile-stats";
import ProfileStatsAuthGate from "@components/ui/profile-stats/ProfileStatsAuthGate";
import ProfileStatsError from "@components/ui/profile-stats/ProfileStatsError";
import ProfileStatsSessionGuard from "@components/ui/profile-stats/ProfileStatsSessionGuard";
import type { ProfileStatsReport } from "types/api/profile-stats";
import type { ProfileStatsScenario } from "types/profile-stats";
import type { AppLocale } from "types/i18n";

const SCENARIOS: readonly ProfileStatsScenario[] = ["empty", "error", "slow"];

// Only the local preview reads ?escenari=: it picks a fixture. The real API
// ignores it.
async function readScenario(
  searchParams: Promise<Record<string, string | string[] | undefined>>,
): Promise<ProfileStatsScenario> {
  const { escenari } = await searchParams;
  return SCENARIOS.find((scenario) => scenario === escenari) ?? "default";
}

/**
 * Session check, report read and the error state shared by both screens. The
 * cookie and session check is the real boundary. It hands the account it
 * rendered for to the client guard, which covers a report restored from the
 * router cache after the session ended or changed. `withHeading` adds the page
 * title above the sign-in and error states, for the route whose own title is
 * the event's.
 */
export default async function ProfileStatsGate({
  searchParams,
  withHeading = false,
  children,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  withHeading?: boolean;
  children: (report: ProfileStatsReport) => ReactNode | Promise<ReactNode>;
}) {
  const unavailable = async (state: ReactNode) => {
    if (!withHeading) return state;
    const locale = (await rootLocale()) as AppLocale;
    const t = await getTranslations({
      locale,
      namespace: "Components.ProfileStats",
    });
    return (
      <>
        <h1 className="heading-1">{t("title")}</h1>
        {state}
      </>
    );
  };

  // The same "signed out" rule as resolveSession (GET /api/auth/me): no
  // id_token and no refresh token. With either, an unverifiable user (an
  // expired id_token the refresh token restores, a Logto outage) gets the
  // retry state, which succeeds once /api/auth/me has renewed the cookies.
  const [idToken, refreshToken] = await Promise.all([
    getIdTokenFromCookies(),
    getRefreshTokenFromCookies(),
  ]);
  if (!idToken && !refreshToken) return unavailable(<ProfileStatsAuthGate />);
  const user = await getCurrentUser();
  if (!user) return unavailable(<ProfileStatsError />);

  let report: ProfileStatsReport;
  try {
    report = await fetchProfileStats("7d", await readScenario(searchParams));
  } catch (error) {
    captureException(error);
    return unavailable(<ProfileStatsError />);
  }

  return (
    <ProfileStatsSessionGuard owner={user.logtoId ?? user.id}>
      {await children(report)}
    </ProfileStatsSessionGuard>
  );
}
