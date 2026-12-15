import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { captureException } from "@sentry/nextjs";
import { redirect } from "@i18n/routing";
import {
  getIdTokenFromCookies,
  getRefreshTokenFromCookies,
} from "@utils/auth-cookies";
import { getCurrentUser } from "@lib/auth/session";
import { getAuthAccountId } from "@lib/auth/account-id";
import { fetchUserEventsResult } from "@lib/api/profiles";
import { isProfileStatsPreviewEnabled } from "@config/profile-stats";
import { getProfileSlug } from "@utils/user-helpers";
import MyEventsCatalog from "@components/ui/account/MyEventsCatalog";
import {
  MyEventsAuthGate,
  MyEventsError,
  MyEventsSessionGuard,
} from "@components/ui/account/MyEventsStates";
import type { ProfileEventStatus } from "types/api/event";
import type { AppLocale } from "types/i18n";

const CATALOG_PAGE_SIZE = 20;

export default async function MyEventsGate({
  status,
}: {
  status: ProfileEventStatus;
}) {
  const locale = (await rootLocale()) as AppLocale;
  const redirectTo =
    status === "past" ? "/perfil/me/actes/passats" : "/perfil/me/actes";

  const [t, idToken, refreshToken] = await Promise.all([
    getTranslations({ locale, namespace: "App.MyEvents" }),
    getIdTokenFromCookies(),
    getRefreshTokenFromCookies(),
  ]);

  const authProps = {
    redirectTo,
    title: t("authTitle"),
    description: t("authDescription"),
    loginLabel: t("authLogin"),
  };
  const errorProps = {
    title: t("errorTitle"),
    description: t("errorDescription"),
    retryLabel: t("retry"),
  };

  if (!idToken && !refreshToken) {
    return <MyEventsAuthGate {...authProps} />;
  }

  const user = await getCurrentUser();
  if (!user) {
    return <MyEventsError {...errorProps} />;
  }

  const profileSlug = getProfileSlug(user);
  if (user.profileCompleted === false || !profileSlug) {
    redirect({
      href: `/perfil/edita?redirect=${encodeURIComponent(redirectTo)}`,
      locale,
    });
  }

  const otherStatus: ProfileEventStatus =
    status === "upcoming" ? "past" : "upcoming";
  const [eventsResult, otherResult] = await Promise.all([
    fetchUserEventsResult(profileSlug, 0, CATALOG_PAGE_SIZE, status),
    fetchUserEventsResult(profileSlug, 0, 1, otherStatus),
  ]);

  if (eventsResult.error || !eventsResult.data) {
    if (eventsResult.error) captureException(eventsResult.error);
    return <MyEventsError {...errorProps} />;
  }
  if (otherResult.error) captureException(otherResult.error);

  const page = eventsResult.data;
  const otherTotal = otherResult.data?.totalElements;
  const upcomingCount = status === "upcoming" ? page.totalElements : otherTotal;
  const pastCount = status === "past" ? page.totalElements : otherTotal;

  return (
    <MyEventsSessionGuard
      owner={getAuthAccountId(user)}
      authProps={authProps}
      errorProps={errorProps}
    >
      <MyEventsCatalog
        events={page.content}
        status={status}
        username={profileSlug}
        hasMore={page.content.length > 0 && !page.last}
        pageSize={CATALOG_PAGE_SIZE}
        upcomingCount={upcomingCount}
        pastCount={pastCount}
        showStats={isProfileStatsPreviewEnabled()}
      />
    </MyEventsSessionGuard>
  );
}
