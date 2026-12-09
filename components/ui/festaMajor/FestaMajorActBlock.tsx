import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import EventReportLink from "app/[locale]/e/[eventId]/components/EventReportLink";
import { formatDayHeading, isAfterMidnightAct } from "@utils/festa-major";
import { stripFestaTitlePrefix } from "@utils/festa-major-name";
import { festaMajorPath } from "@utils/festa-major-paths";
import { formatShortDateRange } from "@utils/date-helpers";
import FestaMajorActTime from "./FestaMajorActTime";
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
  dayTotalActs,
  acts,
  currentActId,
  locale,
  report,
}: FestaMajorActBlockProps) {
  const [t, tTime] = await Promise.all([
    getTranslations({ locale, namespace: "Pages.FestaMajor" }),
    getTranslations({ locale, namespace: "Utils.EventTime" }),
  ]);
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
  const shown = acts.slice(0, 5);
  const dayTotal = dayTotalActs ?? acts.length;
  const heading = festaLabel.endsWith(String(year))
    ? festaLabel
    : `${festaLabel} ${year}`;
  const programmeHref = `${festaMajorPath(citySlug)}#${dayAnchorId}`;

  return (
    <section
      data-testid="festa-major-act-block"
      className="rounded-card border border-border/60 bg-background p-card-padding-sm stack gap-3 w-full"
    >
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {t("partOfFesta")}
      </p>
      <h2 className="heading-3 text-foreground-strong">{heading}</h2>
      {editionMeta && (
        <p className="body-small text-muted-foreground">{editionMeta}</p>
      )}
      <h3 className="heading-4 flex items-baseline justify-between gap-2 text-foreground-strong pt-2">
        <time dateTime={festaDay}>{formatDayHeading(festaDay, locale)}</time>
        <span className="body-small font-normal text-muted-foreground tabular-nums">
          {t("actsCount", { count: dayTotal })}
        </span>
      </h3>
      <ul className="w-full">
        {shown.map((act) => {
          const isCurrent = act.id === currentActId;
          const inner = (
            <>
              <FestaMajorActTime
                startTime={act.startTime}
                endTime={act.endTime}
                consultLabel={tTime("consult")}
                untilText={(time) => t("timeUntil", { time })}
              />
              <span className="min-w-0">
                <span
                  className={`block body-normal font-semibold leading-snug ${
                    isCurrent ? "text-primary-dark" : "text-foreground-strong"
                  } ${!isCurrent ? "group-hover:text-primary transition-colors" : ""}`}
                >
                  {stripFestaTitlePrefix(act.title)}
                </span>
                {(isAfterMidnightAct(act.startTime) || isCurrent) && (
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 body-small text-muted-foreground">
                    {isAfterMidnightAct(act.startTime) && (
                      <span className="badge-default">{t("earlyMorning")}</span>
                    )}
                    {isCurrent && (
                      <span className="font-semibold text-primary-dark">
                        {t("currentActBadge")}
                      </span>
                    )}
                  </span>
                )}
              </span>
            </>
          );
          const grid =
            "grid grid-cols-[56px_minmax(0,1fr)] lg:grid-cols-[72px_minmax(0,1fr)] gap-x-3 items-start";
          return (
            <li
              key={act.id}
              className={
                isCurrent
                  ? "-mx-2 px-2 py-2.5 rounded-input bg-primary/10 border-b border-b-transparent w-[calc(100%+1rem)]"
                  : "py-2.5 border-b border-border/30 w-full"
              }
            >
              {isCurrent ? (
                <div aria-current="location" className={grid}>
                  {inner}
                </div>
              ) : (
                <LocalizedPressableAnchor
                  href={`/e/${act.slug}`}
                  prefetch={false}
                  variant="inline"
                  className={`group ${grid} rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2`}
                  locale={locale}
                >
                  {inner}
                </LocalizedPressableAnchor>
              )}
            </li>
          );
        })}
      </ul>
      {dayTotal > shown.length && (
        <LocalizedPressableAnchor
          href={programmeHref}
          prefetch={false}
          locale={locale}
          className="body-small font-medium text-primary-dark hover:underline"
        >
          {t("moreDayActs", { count: dayTotal })}
        </LocalizedPressableAnchor>
      )}
      <LocalizedPressableAnchor
        href={programmeHref}
        prefetch={false}
        locale={locale}
        className="btn-outline w-full"
      >
        {t("fullProgrammeLink")}
      </LocalizedPressableAnchor>
      <div className="border-t border-border/40 pt-3">
        <EventReportLink {...report} />
      </div>
    </section>
  );
}
