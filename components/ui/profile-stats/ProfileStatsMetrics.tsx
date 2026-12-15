"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowTopRightOnSquareIcon,
  ClockIcon,
  EyeIcon,
  HeartIcon,
} from "@heroicons/react/24/outline";
import { formatStatsDay, formatStatsRange } from "@utils/profile-stats-dates";
import type { ProfileStatsMetric } from "types/api/profile-stats";
import type {
  ProfileStatsMetricsProps,
  ProfileStatsMetricValueProps,
} from "types/props";
import type { AppLocale } from "types/i18n";

const NOTE_CLASS = "block body-small text-muted-foreground";
const ICON_CLASS = "h-4 w-4 shrink-0";

function MetricValue({
  metric,
  compact,
  icon,
}: ProfileStatsMetricValueProps) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale() as AppLocale;

  if (metric.status === "unavailable") {
    return (
      <dd data-metric-status="unavailable">
        <span className={compact ? "body-small text-muted-foreground" : "badge-default text-muted-foreground"}>
          {t("unavailable")}
        </span>
      </dd>
    );
  }

  if (metric.status === "pending") {
    const expectedDate = metric.expectedOn ? formatStatsDay(metric.expectedOn, locale) : null;
    return (
      <dd data-metric-status="pending">
        {compact ? (
          <span className="inline-flex items-center gap-1.5 body-small-italic text-muted-foreground">
            <ClockIcon aria-hidden="true" className={ICON_CLASS} />
            <span>{t("pending")}</span>
          </span>
        ) : (
          <>
            <span className="badge-default gap-1 border border-border/60">
              <ClockIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              {t("pending")}
            </span>
            {expectedDate && (
              <span className={`mt-1 ${NOTE_CLASS}`}>
                {t("pendingExpected", { date: expectedDate })}
              </span>
            )}
          </>
        )}
      </dd>
    );
  }

  const isZero = metric.count === 0;
  const formatted = isZero ? t("recordedZero") : metric.count.toLocaleString(locale);

  if (compact) {
    const isPartial = metric.status === "partial";
    const countClass = isZero
      ? "body-small font-medium text-foreground whitespace-nowrap"
      : isPartial
        ? "body-normal font-medium text-foreground tabular-nums"
        : "heading-4 font-semibold text-foreground-strong tabular-nums";

    return (
      <dd data-metric-status={metric.status} className="min-w-0">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span
            aria-hidden="true"
            className={isPartial ? "text-warning-dark" : "text-muted-foreground"}
          >
            {icon}
          </span>
          <span className={countClass}>{formatted}</span>
        </span>
        {isPartial && (
          <span className="block body-small font-medium text-warning-dark">
            {t("partial")}
          </span>
        )}
      </dd>
    );
  }

  const coverageRange =
    metric.status === "partial" && metric.coverage
      ? formatStatsRange(metric.coverage.from, metric.coverage.to, locale)
      : null;

  return (
    <dd data-metric-status={metric.status}>
      <span
        className={
          isZero
            ? "body-large font-medium text-foreground"
            : "heading-2 text-foreground-strong tabular-nums"
        }
      >
        {formatted}
      </span>
      {metric.status === "partial" && (
        <span className="mt-1.5 flex flex-col items-start gap-1">
          <span className="badge-default border border-warning-border bg-warning-light text-warning-dark">
            {t("partial")}
          </span>
          {coverageRange && (
            <span className={NOTE_CLASS}>
              {t("partialDates", { range: coverageRange })}
            </span>
          )}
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
  compact = false,
}: ProfileStatsMetricsProps) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale();
  const favoritesIcon = <HeartIcon aria-hidden="true" className={ICON_CLASS} />;
  const activity: [string, string, ProfileStatsMetric, ReactNode][] = [
    [compact ? t("rowViews") : t("metricViews"), "views", views, <EyeIcon key="v" aria-hidden="true" className={ICON_CLASS} />],
    [compact ? t("rowClicks") : t("metricClicks"), "clicks", websiteClicks, <ArrowTopRightOnSquareIcon key="c" aria-hidden="true" className={ICON_CLASS} />],
  ];
  // Subgrid: the three values share one row even when a mobile label wraps.
  const itemClass = compact
    ? "row-span-2 grid grid-rows-subgrid min-w-0 lg:row-span-1 lg:block"
    : "flex flex-col gap-1.5 min-w-0 p-card-padding-sm md:p-card-padding";
  const labelClass = compact
    ? "body-small text-muted-foreground lg:sr-only"
    : "flex items-center gap-1.5 body-small text-muted-foreground";

  return (
    <dl
      className={
        compact
          ? "grid grid-cols-3 gap-x-element-gap gap-y-1 lg:items-center"
          : "grid grid-cols-1 divide-y divide-border/40 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      }
    >
      {activity.map(([label, key, metric, icon]) => (
        <div key={key} className={itemClass}>
          <dt className={labelClass}>
            {!compact && icon}
            <span>{label}</span>
          </dt>
          <MetricValue metric={metric} compact={compact} icon={icon} />
        </div>
      ))}
      <div className={itemClass}>
        <dt className={labelClass}>
          {!compact && favoritesIcon}
          <span>{compact ? t("rowFavorites") : t("metricFavorites")}</span>
        </dt>
        <dd data-metric-status="complete">
          {compact ? (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="text-muted-foreground">
                {favoritesIcon}
              </span>
              <span className="heading-4 font-semibold text-foreground-strong tabular-nums">
                {favorites.toLocaleString(locale)}
              </span>
            </span>
          ) : (
            <>
              <span className="heading-2 text-foreground-strong tabular-nums">
                {favorites.toLocaleString(locale)}
              </span>
              <span className={NOTE_CLASS}>{t("favoritesNow")}</span>
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}
