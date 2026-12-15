"use client";

import { useTranslations } from "next-intl";
import { Link } from "@i18n/routing";
import Thumbnail from "@components/ui/common/image/Thumbnail";
import { buildStatsOverviewHref } from "@utils/profile-stats";
import ProfileStatsBackLink from "./ProfileStatsBackLink";
import ProfileStatsDates from "./ProfileStatsDates";
import {
  ProfileStatsCoverageNote,
  ProfileStatsEventMeta,
} from "./ProfileStatsEventNotes";
import ProfileStatsHowCounted from "./ProfileStatsHowCounted";
import ProfileStatsMetrics from "./ProfileStatsMetrics";
import type { ProfileStatsDetailProps } from "types/props";

const SURFACE_CLASS = "card-bordered border-border/50 overflow-hidden";

export default function ProfileStatsDetail({
  window,
  lastRefreshedAt,
  event,
  view,
}: ProfileStatsDetailProps) {
  const t = useTranslations("Components.ProfileStats");

  return (
    <>
      <ProfileStatsBackLink
        href={buildStatsOverviewHref(view)}
        label={t("back")}
      />
      <div
        className={`${SURFACE_CLASS} flex flex-col gap-element-gap p-card-padding-sm md:p-card-padding sm:flex-row sm:items-center sm:justify-between`}
      >
        <div className="flex min-w-0 items-start gap-element-gap">
          <Thumbnail
            image={event.imageUrl ?? undefined}
            label={event.title}
            muted={event.phase === "past"}
          />
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <h1 className="heading-1 text-foreground-strong break-words">
              {event.title}
            </h1>
            <ProfileStatsEventMeta event={event} />
          </div>
        </div>
        {event.slug && (
          <Link
            href={`/e/${event.slug}`}
            prefetch={false}
            className="btn-neutral self-start sm:self-center shrink-0 whitespace-nowrap"
          >
            {t("viewEvent")}
          </Link>
        )}
      </div>
      <section
        aria-labelledby="stats-event-summary"
        className={SURFACE_CLASS}
      >
        <div className="flex flex-col gap-1 border-b border-border/40 px-card-padding-sm py-4 md:px-card-padding">
          <div className="flex flex-wrap items-center justify-between gap-element-gap-sm">
            <h2
              id="stats-event-summary"
              className="heading-3 text-foreground-strong"
            >
              {t("eventSummary")}
            </h2>
            <p className="badge-default">
              <span className="sr-only">{t("period")}: </span>
              {t("period7d")}
            </p>
          </div>
          <ProfileStatsDates window={window} lastRefreshedAt={lastRefreshedAt} />
          {event.coverageStart && (
            <div className="mt-2 rounded-input bg-muted px-3 py-2">
              <ProfileStatsCoverageNote date={event.coverageStart} />
            </div>
          )}
        </div>
        <ProfileStatsMetrics
          views={event.views}
          websiteClicks={event.websiteClicks}
          favorites={event.favorites}
        />
        <ProfileStatsHowCounted />
      </section>
    </>
  );
}
