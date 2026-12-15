import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { fetchProfileStatsOverview } from "@lib/api/profile-stats";
import ProfileStatsOverview from "@components/ui/profile-stats/ProfileStatsOverview";
import ProfileStatsSkeleton from "@components/ui/profile-stats/ProfileStatsSkeleton";
import type { AppLocale } from "types/i18n";
import ProfileStatsGate from "./ProfileStatsGate";

export default async function ProfileStatsPage({
  searchParams,
}: PageProps<"/[locale]/perfil/me/estadistiques">) {
  const locale = (await rootLocale()) as AppLocale;
  const t = await getTranslations({
    locale,
    namespace: "Components.ProfileStats",
  });

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="heading-1 text-foreground-strong">{t("title")}</h1>
        <p className="body-small text-muted-foreground">{t("subtitle")}</p>
      </header>
      <Suspense fallback={<ProfileStatsSkeleton variant="overview" />}>
        <ProfileStatsGate
          searchParams={searchParams}
          read={({ view, scenario }) => fetchProfileStatsOverview(view, scenario)}
        >
          {(overview, { view, username }) => (
            <ProfileStatsOverview
              overview={overview}
              view={view}
              username={username}
            />
          )}
        </ProfileStatsGate>
      </Suspense>
    </>
  );
}
