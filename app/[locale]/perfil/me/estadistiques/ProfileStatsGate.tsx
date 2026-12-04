import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { captureException } from "@sentry/nextjs";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import {
  getIdTokenFromCookies,
  getRefreshTokenFromCookies,
} from "@utils/auth-cookies";
import { getCurrentUser } from "@lib/auth/session";
import { getAuthAccountId } from "@lib/auth/account-id";
import { buildStatsOverviewHref, parseStatsView } from "@utils/profile-stats";
import ProfileStatsAuthGate from "@components/ui/profile-stats/ProfileStatsAuthGate";
import ProfileStatsError from "@components/ui/profile-stats/ProfileStatsError";
import ProfileStatsSessionGuard from "@components/ui/profile-stats/ProfileStatsSessionGuard";
import type {
  ProfileStatsScenario,
  ProfileStatsSearchParams,
  ProfileStatsView,
} from "types/profile-stats";
import type { AppLocale } from "types/i18n";

/**
 * Session check, read and the error state shared by both screens. `read`
 * asks the API for what the screen shows (null is the backend's 404). The
 * cookie and session check is the real boundary. It hands the account it
 * rendered for to the client guard, which covers a report restored from the
 * router cache after the session ended or changed. `withHeading` adds the page
 * title above the sign-in and error states, for the route whose own title is
 * the event's.
 */
export default async function ProfileStatsGate<T>({
  searchParams,
  getReturnHref = buildStatsOverviewHref,
  withHeading = false,
  read,
  children,
}: {
  searchParams: ProfileStatsSearchParams;
  getReturnHref?: (view: ProfileStatsView) => string | Promise<string>;
  withHeading?: boolean;
  read: (query: {
    view: ProfileStatsView;
    scenario: ProfileStatsScenario;
  }) => Promise<T | null>;
  children: (
    data: T,
    context: { view: ProfileStatsView; username: string | null },
  ) => ReactNode | Promise<ReactNode>;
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
  const [idToken, refreshToken, params] = await Promise.all([
    getIdTokenFromCookies(),
    getRefreshTokenFromCookies(),
    searchParams,
  ]);
  const first = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? null;
  };
  const view = parseStatsView({ get: first });
  const redirectTo = await getReturnHref(view);
  if (!idToken && !refreshToken) {
    return unavailable(<ProfileStatsAuthGate redirectTo={redirectTo} />);
  }
  const user = await getCurrentUser();
  if (!user) return unavailable(<ProfileStatsError />);

  // Only the local preview reads ?escenari=: it picks a fixture. The real API
  // ignores it.
  const query = { view, scenario: view.scenario ?? "default" } as const;
  let data: T | null;
  try {
    data = await read(query);
  } catch (error) {
    captureException(error);
    return unavailable(<ProfileStatsError />);
  }
  if (data === null) notFound();

  return (
    <ProfileStatsSessionGuard owner={getAuthAccountId(user)} redirectTo={redirectTo}>
      {await children(data, { view: query.view, username: user.username || null })}
    </ProfileStatsSessionGuard>
  );
}
