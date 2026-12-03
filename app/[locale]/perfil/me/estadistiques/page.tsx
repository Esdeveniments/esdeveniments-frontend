import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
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
      <h1 className="heading-1">{t("title")}</h1>
      <Suspense fallback={<ProfileStatsSkeleton variant="overview" />}>
        <ProfileStatsGate searchParams={searchParams}>
          {(report) => <ProfileStatsOverview report={report} />}
        </ProfileStatsGate>
      </Suspense>
    </>
  );
}
