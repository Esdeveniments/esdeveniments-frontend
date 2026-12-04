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
        <ProfileStatsBackLink href={buildStatsOverviewHref(view)} label={t("back")} />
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
        />
      </section>
    </>
  );
}
