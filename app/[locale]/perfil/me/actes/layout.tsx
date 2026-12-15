import type { ReactNode } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import AccountShell from "@components/ui/account/AccountShell";
import type { AppLocale } from "types/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await rootLocale()) as AppLocale;
  const t = await getTranslations({ locale, namespace: "App.MyEvents" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    robots: "noindex, nofollow",
  };
}

export default async function MyEventsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const locale = (await rootLocale()) as AppLocale;
  const t = await getTranslations({ locale, namespace: "App.MyEvents" });

  return (
    <AccountShell active="catalog">
      <header className="flex flex-col gap-element-gap-sm sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1 min-w-0">
          <h1 className="heading-1 text-foreground-strong">{t("heading")}</h1>
          <p className="body-small text-muted-foreground">{t("subheading")}</p>
        </div>
        <Link
          href="/publica"
          className="btn-primary self-start whitespace-nowrap shrink-0"
          data-testid="my-events-publish-cta"
        >
          <PlusIcon aria-hidden="true" className="h-4 w-4" />
          {t("publishCta")}
        </Link>
      </header>
      {children}
    </AccountShell>
  );
}
