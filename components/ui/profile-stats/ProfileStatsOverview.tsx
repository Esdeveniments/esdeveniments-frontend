"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link } from "@i18n/routing";
import {
  buildStatsEventHref,
  buildStatsQuery,
  countStatsEvents,
  filterStatsEvents,
  parseStatsView,
} from "@utils/profile-stats";
import ProfileStatsDates from "./ProfileStatsDates";
import {
  ProfileStatsCoverageNote,
  ProfileStatsEventMeta,
} from "./ProfileStatsEventNotes";
import ProfileStatsMetrics from "./ProfileStatsMetrics";
import type { ProfileStatsFilter } from "types/api/profile-stats";
import type { ProfileStatsOverviewProps } from "types/props";

const FILTERS: readonly ProfileStatsFilter[] = ["all", "upcoming", "past"];

export default function ProfileStatsOverview({
  report,
}: ProfileStatsOverviewProps) {
  const t = useTranslations("Components.ProfileStats");
  const view = parseStatsView(useSearchParams());
  const counts = countStatsEvents(report.events);
  const events = filterStatsEvents(report.events, view.filter);
  const filterLabels: Record<ProfileStatsFilter, string> = {
    all: t("filterAll"),
    upcoming: t("filterUpcoming"),
    past: t("filterPast"),
  };

  // History API, not router.replace: the filter is client state and must not
  // refetch the report; Next keeps useSearchParams in sync with it.
  const selectFilter = (filter: ProfileStatsFilter) =>
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${buildStatsQuery({ ...view, filter })}`,
    );

  if (report.events.length === 0) {
    return (
      <div className="card-bordered card-body stack text-center items-center">
        <h2 className="heading-3">{t("noEventsTitle")}</h2>
        <p className="body-normal text-muted-foreground">{t("noEventsText")}</p>
        <Link href="/publica" className="btn-primary">
          {t("publish")}
        </Link>
      </div>
    );
  }

  return (
    <>
      <section
        aria-labelledby="stats-summary"
        className="rounded-card border border-border bg-muted p-card-padding-sm md:p-card-padding flex flex-col gap-element-gap"
      >
        <div className="flex flex-wrap items-center justify-between gap-element-gap-sm">
          <h2 id="stats-summary" className="heading-3">
            {t("summaryTitle")}
          </h2>
          <p className="body-small font-medium text-foreground">
            <span className="sr-only">{t("period")}: </span>
            {t("period7d")}
          </p>
        </div>
        <ProfileStatsDates
          window={report.window}
          lastRefreshedAt={report.lastRefreshedAt}
        />
        <ProfileStatsMetrics
          views={report.totals.views}
          websiteClicks={report.totals.websiteClicks}
          favorites={report.totals.favorites}
          reportWindow={report.window}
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
        <div
          role="group"
          aria-label={t("filterLabel")}
          className="flex gap-element-gap border-b border-border"
        >
          {FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              aria-pressed={view.filter === filter}
              onClick={() => selectFilter(filter)}
              className={`min-h-11 px-1 border-b-2 -mb-px body-normal focus-ring ${
                view.filter === filter
                  ? "border-primary text-foreground-strong"
                  : "border-transparent text-muted-foreground hover:text-foreground-strong"
              }`}
            >
              {filterLabels[filter]} {counts[filter]}
            </button>
          ))}
        </div>

        {events.length === 0 ? (
          <p className="body-normal text-muted-foreground">{t("emptyFilter")}</p>
        ) : (
          <ul className="flex flex-col gap-element-gap-sm">
            {events.map((event) => (
              <li key={event.id}>
                <Link
                  href={buildStatsEventHref(event.id, view)}
                  prefetch={false}
                  className="card-bordered flex flex-col gap-element-gap-sm p-card-padding-sm transition-colors duration-fast hover:border-foreground-strong focus-ring"
                >
                  <div className="min-w-0">
                    <h3 className="heading-4 break-words">{event.title}</h3>
                    <ProfileStatsEventMeta event={event} />
                    {event.coverageStart && (
                      <ProfileStatsCoverageNote date={event.coverageStart} />
                    )}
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
      </section>
    </>
  );
}
