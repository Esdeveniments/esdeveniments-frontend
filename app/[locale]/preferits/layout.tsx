import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import AccountShell from "@components/ui/account/AccountShell";
import type { AppLocale } from "types/i18n";
import FavoritesRefreshOnShow from "./FavoritesRefreshOnShow";

// Shared shell for /preferits and /preferits/passats, mirroring
// perfil/[username]/layout.tsx's role for the profile Propers/Passats
// pages: render the page identity once, let each page render its own
// Tabs + content underneath.
export default async function PreferitsLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Explicit locale: without it next-intl reads headers(), and this layout
  // sits outside preferits/loading.tsx, so it would block the shell.
  const locale = (await rootLocale()) as AppLocale;
  const t = await getTranslations({ locale, namespace: "App.Favorites" });

  return (
    <AccountShell active="favorites" mode="adaptive">
      <h1 className="heading-1 text-foreground-strong">
        {t("heading")}
      </h1>
      <FavoritesRefreshOnShow />
      {children}
    </AccountShell>
  );
}
