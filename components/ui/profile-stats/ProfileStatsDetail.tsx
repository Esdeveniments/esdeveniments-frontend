"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link } from "@i18n/routing";
import { buildStatsOverviewHref, parseStatsView } from "@utils/profile-stats";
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
}: ProfileStatsDetailProps) {
  const t = useTranslations("Components.ProfileStats");
  const view = parseStatsView(useSearchParams());

  return (
    <>
      <div className="flex flex-col gap-element-gap-sm">
        {/* No router.back(): a direct link has no history to go back to. */}
        <Link
          href={buildStatsOverviewHref(view)}
          prefetch={false}
          className="inline-flex items-center self-start min-h-11 body-small underline underline-offset-4 focus-ring"
        >
          ← {t("back")}
        </Link>
        <h1 className="heading-1 break-words">{event.title}</h1>
        <ProfileStatsEventMeta event={event} />
      </div>
      <section
        aria-labelledby="stats-event-summary"
        className="rounded-card border border-border bg-muted p-card-padding-sm md:p-card-padding flex flex-col gap-element-gap"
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
