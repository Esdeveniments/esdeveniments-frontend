import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import {
  buildEventTimeLabels,
  formatEventTimeDisplay,
  formatShortDateRange,
} from "@utils/date-helpers";
import { actHasPage } from "@utils/festa-major";
import type { FestaMajorSingleEventCardProps } from "types/props";

/**
 * A town whose festa is one council event (SINGLE_EVENT): the card stands in
 * for the whole programme and links to the act's page and the official source.
 */
export default async function FestaMajorSingleEventCard({
  act,
  officialUrl,
  festaLabel,
  today,
  locale,
}: FestaMajorSingleEventCardProps) {
  const [t, tTime] = await Promise.all([
    getTranslations({ locale, namespace: "Pages.FestaMajor" }),
    getTranslations({ locale, namespace: "Utils.EventTime" }),
  ]);
  const timeLabels = buildEventTimeLabels(tTime);
  const dates = formatShortDateRange(act.startDate, act.endDate, locale);
  const time = formatEventTimeDisplay(act.startTime, act.endTime, timeLabels);
  const linkable = actHasPage(act, today);
  const official = officialUrl ?? (/^https?:\/\//i.test(act.url ?? "") ? act.url : null);

  return (
    <section
      data-testid="festa-single-event-card"
      className="card-bordered w-full"
    >
      <div className="card-body stack gap-3">
        <p className="body-small text-muted-foreground">
          {t("singleEventNotice")}
        </p>
        <div className="stack gap-1">
          <h2 className="heading-3">{act.title}</h2>
          <p className="body-normal text-muted-foreground">
            {dates}
            {time ? ` · ${time}` : ""}
          </p>
          {act.location && (
            <p className="body-small text-muted-foreground">{act.location}</p>
          )}
          {festaLabel && (
            <p className="body-small text-muted-foreground">{festaLabel}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {linkable && (
            <LocalizedPressableAnchor
              href={`/e/${act.slug}`}
              prefetch={false}
              locale={locale}
              className="btn-outline w-full sm:w-auto"
            >
              {t("singleEventLink")}
            </LocalizedPressableAnchor>
          )}
          {official && (
            <a
              href={official}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-outline w-full sm:w-auto"
            >
              {t("officialSourceLink")}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
