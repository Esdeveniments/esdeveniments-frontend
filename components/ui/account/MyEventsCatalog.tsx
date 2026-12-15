import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { CalendarDaysIcon, PlusIcon } from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import Tabs from "@components/ui/common/tabs";
import { buildPeriodTabItems } from "@components/partials/period-tabs";
import type { AppLocale } from "types/i18n";
import type { MyEventsCatalogProps, MyEventsRowLabels } from "types/props";
import MyEventsLoadMore from "./MyEventsLoadMore";
import MyEventsRow from "./MyEventsRow";

export default async function MyEventsCatalog({
  events,
  status,
  username,
  hasMore,
  pageSize,
  upcomingCount,
  pastCount,
  showStats,
}: MyEventsCatalogProps) {
  const locale = (await rootLocale()) as AppLocale;
  const t = await getTranslations({ locale, namespace: "App.MyEvents" });

  const hasBothCounts =
    typeof upcomingCount === "number" && typeof pastCount === "number";
  const tabItems = buildPeriodTabItems({
    activeHref: "/perfil/me/actes",
    pastHref: "/perfil/me/actes/passats",
    activeLabel: t("tabUpcoming"),
    pastLabel: t("tabPast"),
    activeCount: hasBothCounts ? upcomingCount : undefined,
    pastCount: hasBothCounts ? pastCount : undefined,
  });

  const rowLabels: MyEventsRowLabels = {
    dateLabel: t("rowDate"),
    updatedLabel: t("rowUpdated"),
    promote: t("actionPromote"),
    promoted: t("badgePromoted"),
    edit: t("actionEdit"),
    stats: t("actionStats"),
    view: t("actionView"),
  };

  const hasPast = (pastCount ?? 0) > 0;
  const secondaryEmptyHref =
    status === "upcoming"
      ? hasPast
        ? "/perfil/me/actes/passats"
        : "/preferits"
      : "/perfil/me/actes";
  const secondaryEmptyLabel =
    status === "upcoming"
      ? hasPast
        ? t("emptyViewPast")
        : t("emptyViewFavorites")
      : t("emptyViewUpcoming");

  return (
    <div className="flex flex-col gap-section-y-sm" data-testid="my-events-catalog">
      <Tabs items={tabItems} active={status} ariaLabel={t("tabsAriaLabel")} />

      {events.length === 0 ? (
        <div
          className="card-bordered border-border/50 card-body flex flex-col items-center text-center gap-element-gap py-10"
          data-testid="my-events-empty"
        >
          <div className="flex-center h-14 w-14 rounded-full bg-muted text-muted-foreground">
            <CalendarDaysIcon aria-hidden="true" className="h-7 w-7" />
          </div>
          <div className="flex flex-col gap-1 max-w-md">
            <h2 className="heading-3 text-foreground-strong">
              {t(status === "upcoming" ? "emptyUpcomingTitle" : "emptyPastTitle")}
            </h2>
            <p className="body-normal text-muted-foreground">
              {t(
                status === "upcoming"
                  ? "emptyUpcomingDescription"
                  : "emptyPastDescription",
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-element-gap-sm">
            <Link href="/publica" className="btn-primary">
              <PlusIcon aria-hidden="true" className="h-4 w-4" />
              {t("publishCta")}
            </Link>
            <Link href={secondaryEmptyHref} className="btn-neutral">
              {secondaryEmptyLabel}
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3" data-testid="my-events-list">
          {events.map((event) => (
            <MyEventsRow
              key={event.id}
              event={event}
              status={status}
              locale={locale}
              showStats={showStats}
              labels={rowLabels}
            />
          ))}
          {hasMore && (
            <MyEventsLoadMore
              username={username}
              status={status}
              pageSize={pageSize}
              initialIds={events.map((event) => event.id)}
              showStats={showStats}
              labels={rowLabels}
              loadMoreError={t("loadMoreError")}
            />
          )}
        </div>
      )}
    </div>
  );
}
