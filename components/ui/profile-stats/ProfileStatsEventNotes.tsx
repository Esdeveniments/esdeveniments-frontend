"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  formatStatsDay,
  formatStatsEventDates,
} from "@utils/profile-stats-dates";
import type { ProfileStatsEvent } from "types/api/profile-stats";
import type { AppLocale } from "types/i18n";

/** "12 de desembre · Sabadell · Proper", the line under an event title. */
export function ProfileStatsEventMeta({ event }: { event: ProfileStatsEvent }) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale() as AppLocale;
  const parts = [
    formatStatsEventDates(event.startDate, event.endDate, locale),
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
