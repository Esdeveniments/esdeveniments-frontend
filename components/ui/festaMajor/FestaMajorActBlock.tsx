import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import EventReportLink from "app/[locale]/e/[eventId]/components/EventReportLink";
import {
  buildEventTimeLabels,
  formatEventTimeDisplay,
} from "@utils/date-helpers";
import { formatDayHeading, isAfterMidnightAct } from "@utils/festa-major";
import { stripFestaTitlePrefix } from "@utils/festa-major-name";
import { festaMajorPath } from "@utils/festa-major-paths";
import { formatShortDateRange } from "@utils/date-helpers";
import type { FestaMajorActBlockProps } from "types/props";

/**
 * On a festa major act page: the other acts of the same festa day, the link to
 * the town programme, and the report-a-mistake link.
 */
export default async function FestaMajorActBlock({
  citySlug,
  festaLabel,
  year,
  festaDay,
  dayAnchorId,
  editionStart,
  editionEnd,
  editionTotalActs,
  acts,
  currentActId,
  locale,
  report,
}: FestaMajorActBlockProps) {
  const [t, tTime] = await Promise.all([
    getTranslations({ locale, namespace: "Pages.FestaMajor" }),
    getTranslations({ locale, namespace: "Utils.EventTime" }),
  ]);
  const timeLabels = buildEventTimeLabels(tTime);
  const editionMeta = [
    editionStart
      ? formatShortDateRange(editionStart, editionEnd ?? editionStart, locale)
      : null,
    editionTotalActs !== undefined
      ? t("actsCount", { count: editionTotalActs })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section
      data-testid="festa-major-act-block"
      className="rounded-card border border-border/60 bg-background p-card-padding-sm stack gap-3 w-full"
    >
      <p className="body-small font-semibold text-primary-dark">
        {festaLabel} {year}
        {editionMeta && (
          <span className="font-normal text-muted-foreground">
            {" "}
            · {editionMeta}
          </span>
        )}
      </p>
      <h2 className="heading-4 text-foreground-strong">
        <time dateTime={festaDay}>{formatDayHeading(festaDay, locale)}</time>
      </h2>
      <ul className="stack gap-1.5 w-full">
        {acts.slice(0, 5).map((act) => {
          const isCurrent = act.id === currentActId;
          const inner = (
            <>
              <span className="body-small text-muted-foreground shrink-0 tabular-nums">
                {formatEventTimeDisplay(act.startTime, act.endTime, timeLabels)}
              </span>
              <span className="body-normal font-medium min-w-0 break-words">
                {stripFestaTitlePrefix(act.title)}
              </span>
              {isAfterMidnightAct(act.startTime) && (
                <span className="badge-default">{t("earlyMorning")}</span>
              )}
              {isCurrent && (
                <span className="font-semibold text-primary-dark body-small">
                  {t("currentActBadge")}
                </span>
              )}
            </>
          );
          return (
            <li key={act.id} className="w-full">
              {isCurrent ? (
                <div
                  aria-current="location"
                  className="flex items-baseline gap-2 flex-wrap w-full py-1.5"
                >
                  {inner}
                </div>
              ) : (
                <LocalizedPressableAnchor
                  href={`/e/${act.slug}`}
                  prefetch={false}
                  variant="inline"
                  className="group flex items-baseline gap-2 flex-wrap w-full py-1.5 text-foreground hover:text-primary transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  locale={locale}
                >
                  {inner}
                </LocalizedPressableAnchor>
              )}
            </li>
          );
        })}
      </ul>
      <LocalizedPressableAnchor
        href={`${festaMajorPath(citySlug)}#${dayAnchorId}`}
        prefetch={false}
        locale={locale}
        className="btn-outline w-full sm:w-auto self-start"
      >
        {t("fullProgrammeLink")}
      </LocalizedPressableAnchor>
      <div className="border-t border-border/40 pt-3">
        <EventReportLink {...report} />
      </div>
    </section>
  );
}
