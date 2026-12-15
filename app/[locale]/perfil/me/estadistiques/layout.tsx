import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import type { Metadata } from "next";
import RouteClientMessages from "@components/partials/RouteClientMessages";
import AccountShell from "@components/ui/account/AccountShell";
import { isProfileStatsPreviewEnabled } from "@config/profile-stats";
import type { AppLocale } from "types/i18n";

// Private pages: never indexed, like /perfil/edita.
export async function generateMetadata(): Promise<Metadata> {
  const locale = (await rootLocale()) as AppLocale;
  const t = await getTranslations({
    locale,
    namespace: "Components.ProfileStats",
  });
  return {
    title: t("title"),
    description: t("metaDescription"),
    robots: "noindex, nofollow",
  };
}

// One gate for every page below. It runs before any boundary or await, so the
// response is a real 404 (see LESSONS.md, "A page can't set its own 404").
export default function ProfileStatsLayout({ children }: { children: ReactNode }) {
  if (!isProfileStatsPreviewEnabled()) notFound();
  return (
    <RouteClientMessages scope="profileStats">
      <AccountShell active="stats">{children}</AccountShell>
    </RouteClientMessages>
  );
}
