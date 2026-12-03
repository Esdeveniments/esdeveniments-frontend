"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatStatsDay, formatStatsRange } from "@utils/profile-stats-dates";
import type { ProfileStatsMetric } from "types/api/profile-stats";
import type {
  ProfileStatsMetricsProps,
  ProfileStatsMetricValueProps,
} from "types/props";
import type { AppLocale } from "types/i18n";

const NOTE_CLASS = "block body-small text-muted-foreground";

function MetricValue({
  metric,
  compact,
  reportWindow,
}: ProfileStatsMetricValueProps) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale() as AppLocale;
  const valueClass = compact ? "heading-4" : "heading-2";
  // A status is not a figure: it stays at heading-4 size next to a number.
  const statusClass = "heading-4";

  if (metric.status === "unavailable") {
    return <dd className={statusClass}>{t("unavailable")}</dd>;
  }

  if (metric.status === "pending") {
    return (
      <dd>
        <span className={statusClass}>{t("pending")}</span>
        {metric.expectedOn && !compact && (
          <span className={NOTE_CLASS}>
            {t("pendingExpected", {
              date: formatStatsDay(metric.expectedOn, locale),
            })}
          </span>
        )}
      </dd>
    );
  }

  // Dates that match the reporting window add nothing to "Dades parcials".
  const showDates =
    metric.status === "partial" &&
    !compact &&
    (metric.from !== reportWindow?.from || metric.to !== reportWindow?.to);
  const partialRange =
    showDates && metric.status === "partial"
      ? formatStatsRange(metric.from, metric.to, locale)
      : "";
  return (
    <dd>
      <span className={`${valueClass} tabular-nums`}>
        {metric.count === 0
          ? t("recordedZero")
          : metric.count.toLocaleString(locale)}
      </span>
      {metric.status === "partial" && (
        <span className={NOTE_CLASS}>
          {showDates
            ? t("partialWithDates", { range: partialRange })
            : t("partial")}
        </span>
      )}
    </dd>
  );
}

// dt before dd keeps the label first for screen readers and visually.
export default function ProfileStatsMetrics({
  views,
  websiteClicks,
  favorites,
  reportWindow,
  compact = false,
}: ProfileStatsMetricsProps) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale();
  const activity: [string, string, ProfileStatsMetric][] = [
    [compact ? t("rowViews") : t("metricViews"), "views", views],
    [compact ? t("rowClicks") : t("metricClicks"), "clicks", websiteClicks],
  ];
  // Subgrid: the three values share one row even when a label wraps.
  const itemClass = compact
    ? "row-span-2 grid grid-rows-subgrid min-w-0"
    : "flex flex-col gap-1 min-w-0 rounded-card bg-background p-card-padding-sm";

  return (
    <dl
      className={
        compact
          ? "grid grid-cols-3 gap-x-element-gap gap-y-1"
          : "grid grid-cols-1 sm:grid-cols-3 gap-element-gap-sm"
      }
    >
      {activity.map(([label, key, metric]) => (
        <div key={key} className={itemClass}>
          <dt className="body-small text-foreground">{label}</dt>
          <MetricValue
            metric={metric}
            compact={compact}
            reportWindow={reportWindow}
          />
        </div>
      ))}
      <div className={itemClass}>
        <dt className="body-small text-foreground">
          {compact ? t("rowFavorites") : t("metricFavorites")}
        </dt>
        <dd>
          <span
            className={`${compact ? "heading-4" : "heading-2"} tabular-nums`}
          >
            {favorites.toLocaleString(locale)}
          </span>
          {!compact && <span className={NOTE_CLASS}>{t("favoritesNow")}</span>}
        </dd>
      </div>
    </dl>
  );
}
