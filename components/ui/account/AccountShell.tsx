import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { isProfileStatsPreviewEnabled } from "@config/profile-stats";
import type { AppLocale } from "types/i18n";
import type { AccountShellProps, AccountSidebarLabels } from "types/props";
import AccountShellClient from "./AccountShellClient";

export default async function AccountShell({
  active,
  mode = "private",
  children,
}: AccountShellProps) {
  const locale = (await rootLocale()) as AppLocale;
  const t = await getTranslations({
    locale,
    namespace: "Components.AccountShell",
  });

  const labels: AccountSidebarLabels = {
    nav: t("nav"),
    catalog: t("catalog"),
    catalogShort: t("catalogShort"),
    favorites: t("favorites"),
    stats: t("stats"),
    profile: t("profile"),
    profileShort: t("profileShort"),
  };

  return (
    <AccountShellClient
      active={active}
      mode={mode}
      showStats={isProfileStatsPreviewEnabled()}
      labels={labels}
    >
      {children}
    </AccountShellClient>
  );
}
