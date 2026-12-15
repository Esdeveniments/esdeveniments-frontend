"use client";

import { useLocale, useTranslations } from "next-intl";
import { CalendarDaysIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import NoEventsFoundContent from "@components/ui/common/noEventsFound/NoEventsFoundContent";
import Thumbnail from "@components/ui/common/image/Thumbnail";
import { tabItemClass } from "@components/ui/common/tabs";
import { buildStatsEventHref, buildStatsOverviewHref } from "@utils/profile-stats";
import { formatStatsEventDates } from "@utils/profile-stats-dates";
import ProfileStatsBackLink from "./ProfileStatsBackLink";
import ProfileStatsDates from "./ProfileStatsDates";
import {
  ProfileStatsCoverageNote,
  ProfileStatsEventMeta,
} from "./ProfileStatsEventNotes";
import ProfileStatsHowCounted from "./ProfileStatsHowCounted";
import ProfileStatsMetrics from "./ProfileStatsMetrics";
import ProfileStatsPager from "./ProfileStatsPager";
import type { AppLocale } from "types/i18n";
import type { ProfileStatsFilter } from "types/profile-stats";
import type { ProfileStatsOverviewProps } from "types/props";

const FILTERS: readonly ProfileStatsFilter[] = ["all", "upcoming", "past"];
const SURFACE = "card-bordered border-border/50 overflow-hidden";
const TABLE_GRID =
  "lg:grid lg:grid-cols-[minmax(0,1fr)_7.5rem_19.5rem_1.25rem] xl:grid-cols-[minmax(0,1fr)_9rem_22.5rem_1.25rem] lg:items-center lg:gap-x-4";

export default function ProfileStatsOverview({
  overview,
  view,
  username,
}: ProfileStatsOverviewProps) {
  const t = useTranslations("Components.ProfileStats");
  const tEmpty = useTranslations("Components.NoEventsFound");
  const locale = useLocale() as AppLocale;
  const { counts, events } = overview;
  const filterLabels: Record<ProfileStatsFilter, string> = {
    all: t("filterAll"),
    upcoming: t("filterUpcoming"),
    past: t("filterPast"),
  };

  const profileLink = username && (
    <ProfileStatsBackLink
      href={`/perfil/${encodeURIComponent(username)}`}
      label={t("backToProfile")}
    />
  );

  if (counts.all === 0) {
    return (
      <>
        {profileLink}
        <div className={`${SURFACE} p-card-padding-sm md:p-card-padding`}>
          <NoEventsFoundContent
            title={t("noEventsTitle")}
            description={t("noEventsText")}
            ctaLabel={tEmpty("cta")}
            helperText={tEmpty("helper")}
          />
        </div>
      </>
    );
  }

  return (
    <>
      {profileLink}
      <section aria-labelledby="stats-summary" className={SURFACE}>
        <div className="flex flex-col gap-1 border-b border-border/40 px-card-padding-sm py-4 md:px-card-padding">
          <div className="flex flex-wrap items-center justify-between gap-element-gap-sm">
            <h2 id="stats-summary" className="heading-3 text-foreground-strong">
              {t("summaryTitle")}
            </h2>
            <p className="badge-default">
              <span className="sr-only">{t("period")}: </span>
              {t("period7d")}
            </p>
          </div>
          <ProfileStatsDates
            window={overview.window}
            lastRefreshedAt={overview.lastRefreshedAt}
          />
        </div>
        <ProfileStatsMetrics
          views={overview.totals.views}
          websiteClicks={overview.totals.websiteClicks}
          favorites={overview.totals.favorites}
        />
        <ProfileStatsHowCounted />
      </section>

      <section aria-labelledby="stats-events" className="flex flex-col gap-element-gap">
        <div className="flex flex-col gap-element-gap-sm">
          <h2 id="stats-events" className="heading-3 text-foreground-strong">
            {t("eventsTitle")}
          </h2>
          <nav
            aria-label={t("filterLabel")}
            className="flex w-full border-b border-border"
          >
            {FILTERS.map((filter) => (
              <Link
                key={filter}
                href={buildStatsOverviewHref({ ...view, filter, page: 1 })}
                prefetch={false}
                aria-current={view.filter === filter ? "page" : undefined}
                className={tabItemClass(view.filter === filter)}
              >
                <span className="heading-3">{counts[filter]}</span>{" "}
                <span className="heading-3">{filterLabels[filter]}</span>
              </Link>
            ))}
          </nav>
        </div>

        <div className={SURFACE}>
          {events.content.length === 0 ? (
            <p className="p-card-padding text-center body-normal text-muted-foreground">
              {view.page > 1 ? t("emptyPage") : t("emptyFilter")}
            </p>
          ) : (
            <>
              <div
                aria-hidden="true"
                className={`hidden ${TABLE_GRID} border-b border-border/40 px-card-padding py-3`}
              >
                <span className="label text-muted-foreground">{t("colEvent")}</span>
                <span className="label text-muted-foreground">{t("colDate")}</span>
                <div className="grid grid-cols-3 items-center gap-x-element-gap">
                  <span className="label text-muted-foreground">{t("rowViews")}</span>
                  <span className="label text-muted-foreground">{t("rowClicks")}</span>
                  <span className="label text-muted-foreground">{t("rowFavorites")}</span>
                </div>
                <span />
              </div>
              <ul className="divide-y divide-border/40">
                {events.content.map((event) => (
                  <li key={event.id}>
                    <Link
                      href={buildStatsEventHref(event.id, view)}
                      prefetch={false}
                      className={`group grid grid-cols-[minmax(0,1fr)_auto] gap-x-element-gap-sm gap-y-3 ${TABLE_GRID} lg:gap-y-0 px-card-padding-sm py-4 md:px-card-padding transition-colors duration-fast hover:bg-muted/60 focus-ring`}
                    >
                      <div className="col-start-1 row-start-1 flex min-w-0 items-start gap-element-gap lg:col-start-auto lg:row-start-auto">
                        <Thumbnail
                          image={event.imageUrl ?? undefined}
                          label={event.title}
                          muted={event.phase === "past"}
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="heading-4 text-foreground-strong break-words transition-colors duration-fast group-hover:text-primary">
                            {event.title}
                          </h3>
                          <ProfileStatsEventMeta event={event} showDate={false} />
                          {event.coverageStart && (
                            <ProfileStatsCoverageNote date={event.coverageStart} />
                          )}
                        </div>
                      </div>
                      <p className="col-span-2 flex items-center gap-1.5 body-small text-muted-foreground lg:col-span-1">
                        <CalendarDaysIcon
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 lg:hidden"
                        />
                        <span>
                          {formatStatsEventDates(event.startDate, event.endDate, locale)}
                        </span>
                      </p>
                      <div className="col-span-2 border-t border-border/30 pt-3 lg:col-span-1 lg:border-t-0 lg:pt-0">
                        <ProfileStatsMetrics
                          compact
                          views={event.views}
                          websiteClicks={event.websiteClicks}
                          favorites={event.favorites}
                        />
                      </div>
                      <ChevronRightIcon
                        aria-hidden="true"
                        className="col-start-2 row-start-1 h-5 w-5 shrink-0 self-center text-muted-foreground transition-transform duration-fast group-hover:translate-x-0.5 group-hover:text-foreground-strong lg:col-start-auto lg:row-start-auto"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <ProfileStatsPager view={view} totalPages={events.totalPages} />
      </section>
    </>
  );
}
