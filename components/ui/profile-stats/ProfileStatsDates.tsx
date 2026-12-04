"use client";

import { useLocale, useTranslations } from "next-intl";
import { madridWallClockMs, wallClockDay } from "@utils/event-window";
import { formatStatsDay, formatStatsRange } from "@utils/profile-stats-dates";
import type { ProfileStatsWindowInfo } from "types/api/profile-stats";
import type { AppLocale } from "types/i18n";

export default function ProfileStatsDates({
  window,
  lastRefreshedAt,
}: Pick<ProfileStatsWindowInfo, "window" | "lastRefreshedAt">) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale() as AppLocale;
  const updatedDay = wallClockDay(madridWallClockMs(new Date(lastRefreshedAt)));

  return (
    <p className="body-small text-muted-foreground">
      {t("reportingDates", {
        range: formatStatsRange(window.from, window.to, locale),
      })}{" "}
      {t("lastUpdated", { date: formatStatsDay(updatedDay, locale) })}
    </p>
  );
}
