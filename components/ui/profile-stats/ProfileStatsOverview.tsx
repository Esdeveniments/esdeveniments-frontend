"use client";

import { useTranslations } from "next-intl";
import { ArrowLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import NoEventsFoundContent from "@components/ui/common/noEventsFound/NoEventsFoundContent";
import Thumbnail from "@components/ui/common/image/Thumbnail";
import { tabItemClass } from "@components/ui/common/tabs";
import {
  buildStatsEventHref,
  buildStatsOverviewHref,
} from "@utils/profile-stats";
import ProfileStatsDates from "./ProfileStatsDates";
import {
  ProfileStatsCoverageNote,
  ProfileStatsEventMeta,
} from "./ProfileStatsEventNotes";
import ProfileStatsMetrics from "./ProfileStatsMetrics";
import ProfileStatsPager from "./ProfileStatsPager";
import type { ProfileStatsFilter } from "types/profile-stats";
import type { ProfileStatsOverviewProps } from "types/props";

const FILTERS: readonly ProfileStatsFilter[] = ["all", "upcoming", "past"];

export default function ProfileStatsOverview({
  overview,
  view,
  username,
}: ProfileStatsOverviewProps) {
  const t = useTranslations("Components.ProfileStats");
  const tEmpty = useTranslations("Components.NoEventsFound");
  const { counts, events } = overview;
  const filterLabels: Record<ProfileStatsFilter, string> = {
    all: t("filterAll"),
    upcoming: t("filterUpcoming"),
    past: t("filterPast"),
  };

  const profileLink = username && (
    <Link
      href={`/perfil/${encodeURIComponent(username)}`}
      prefetch={false}
      className="inline-flex items-center gap-1 self-start min-h-11 body-small underline underline-offset-4 focus-ring"
    >
      <ArrowLeftIcon aria-hidden="true" className="h-4 w-4" />
      {t("backToProfile")}
    </Link>
  );

  if (counts.all === 0) {
    return (
      <>
        {profileLink}
        <NoEventsFoundContent
          title={t("noEventsTitle")}
          description={t("noEventsText")}
          ctaLabel={tEmpty("cta")}
          helperText={tEmpty("helper")}
        />
      </>
    );
  }

  return (
    <>
      {profileLink}
      <section
        aria-labelledby="stats-summary"
        className="flex flex-col gap-element-gap"
      >
        <div className="flex flex-wrap items-center justify-between gap-element-gap-sm">
          <h2 id="stats-summary" className="heading-3">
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
        <ProfileStatsMetrics
          views={overview.totals.views}
          websiteClicks={overview.totals.websiteClicks}
          favorites={overview.totals.favorites}
          reportWindow={overview.window}
        />
        <details className="body-small text-muted-foreground">
          <summary className="min-h-11 flex items-center cursor-pointer focus-ring">
            {t("howCounted")}
          </summary>
          <p>{t("howCountedBody")}</p>
        </details>
      </section>

      <section aria-labelledby="stats-events" className="flex flex-col gap-element-gap">
        <h2 id="stats-events" className="heading-3">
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

        {events.content.length === 0 ? (
          <p className="body-normal text-muted-foreground">
            {view.page > 1 ? t("emptyPage") : t("emptyFilter")}
          </p>
        ) : (
          <ul className="flex flex-col gap-element-gap-sm">
            {events.content.map((event) => (
              <li key={event.id}>
                <Link
                  href={buildStatsEventHref(event.id, view)}
                  prefetch={false}
                  className="card-bordered flex flex-col gap-element-gap-sm p-card-padding-sm transition-colors duration-fast hover:border-foreground-strong focus-ring"
                >
                  <div className="flex items-start gap-element-gap">
                    <Thumbnail
                      image={event.imageUrl ?? undefined}
                      label={event.title}
                      muted={event.phase === "past"}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="heading-4 break-words">{event.title}</h3>
                      <ProfileStatsEventMeta event={event} />
                      {event.coverageStart && (
                        <ProfileStatsCoverageNote date={event.coverageStart} />
                      )}
                    </div>
                    <ChevronRightIcon
                      aria-hidden="true"
                      className="h-5 w-5 shrink-0 self-center text-muted-foreground"
                    />
                  </div>
                  <ProfileStatsMetrics
                    compact
                    views={event.views}
                    websiteClicks={event.websiteClicks}
                    favorites={event.favorites}
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <ProfileStatsPager view={view} totalPages={events.totalPages} />
      </section>
    </>
  );
}
