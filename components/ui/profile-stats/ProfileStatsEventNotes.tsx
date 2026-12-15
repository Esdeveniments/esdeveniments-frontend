"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  formatStatsDay,
  formatStatsEventDates,
} from "@utils/profile-stats-dates";
import type { ProfileStatsEventMetaProps } from "types/props";
import type { AppLocale } from "types/i18n";

/** "12 de desembre · Sabadell · Proper", the line under an event title. */
export function ProfileStatsEventMeta({
  event,
  showDate = true,
}: ProfileStatsEventMetaProps) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale() as AppLocale;
  const parts = [
    showDate
      ? formatStatsEventDates(event.startDate, event.endDate, locale)
      : null,
    event.city,
    event.phase === "upcoming" ? t("phaseUpcoming") : t("phasePast"),
  ].filter(Boolean);
  return (
    <p className="body-small text-muted-foreground">{parts.join(" · ")}</p>
  );
}

export function ProfileStatsCoverageNote({ date }: { date: string }) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale() as AppLocale;
  const since = formatStatsDay(date, locale, "of");
  return (
    <p className="body-small text-muted-foreground">
      {t("coverageStart", { date: since })}
    </p>
  );
}
