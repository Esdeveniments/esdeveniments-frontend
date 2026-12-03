"use client";

import { useTranslations } from "next-intl";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import Thumbnail from "@components/ui/common/image/Thumbnail";
import { buildStatsOverviewHref } from "@utils/profile-stats";
import ProfileStatsDates from "./ProfileStatsDates";
import {
  ProfileStatsCoverageNote,
  ProfileStatsEventMeta,
} from "./ProfileStatsEventNotes";
import ProfileStatsMetrics from "./ProfileStatsMetrics";
import type { ProfileStatsDetailProps } from "types/props";

export default function ProfileStatsDetail({
  window,
  lastRefreshedAt,
  event,
  view,
}: ProfileStatsDetailProps) {
  const t = useTranslations("Components.ProfileStats");

  return (
    <>
      <div className="flex flex-col gap-element-gap">
        {/* No router.back(): a direct link has no history to go back to. */}
        <Link
          href={buildStatsOverviewHref(view)}
          prefetch={false}
          className="inline-flex items-center gap-1 self-start min-h-11 body-small underline underline-offset-4 focus-ring"
        >
          <ArrowLeftIcon aria-hidden="true" className="h-4 w-4" />
          {t("back")}
        </Link>
        <div className="flex items-start gap-element-gap">
          <Thumbnail
            image={event.imageUrl ?? undefined}
            label={event.title}
            muted={event.phase === "past"}
          />
          <div className="min-w-0 flex-1 flex flex-col gap-element-gap-sm">
            <h1 className="heading-1 break-words">{event.title}</h1>
            <ProfileStatsEventMeta event={event} />
          </div>
        </div>
        {event.slug && (
          <Link
            href={`/e/${event.slug}`}
            prefetch={false}
            className="btn-neutral self-start"
          >
            {t("viewEvent")}
          </Link>
        )}
      </div>
      <section
        aria-labelledby="stats-event-summary"
        className="flex flex-col gap-element-gap"
      >
        <h2 id="stats-event-summary" className="heading-3">
          {t("eventSummary")}
        </h2>
        <ProfileStatsDates window={window} lastRefreshedAt={lastRefreshedAt} />
        {event.coverageStart && (
          <ProfileStatsCoverageNote date={event.coverageStart} />
        )}
        <ProfileStatsMetrics
          views={event.views}
          websiteClicks={event.websiteClicks}
          favorites={event.favorites}
          reportWindow={window}
        />
      </section>
    </>
  );
}
