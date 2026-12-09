import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import { formatShortDateRange } from "@utils/date-helpers";
import { actHasPage } from "@utils/festa-major";
import { extractUrlHost } from "@utils/string-helpers";
import type { FestaMajorSingleEventCardProps } from "types/props";

/**
 * A town whose festa is one council event (SINGLE_EVENT): the callout stands in
 * for the whole programme and links to the act's page and the official source.
 */
export default async function FestaMajorSingleEventCard({
  act,
  officialUrl,
  today,
  locale,
}: FestaMajorSingleEventCardProps) {
  const t = await getTranslations({ locale, namespace: "Pages.FestaMajor" });
  const dates = formatShortDateRange(act.startDate, act.endDate, locale);
  const linkable = actHasPage(act, today);
  const official =
    officialUrl ?? (/^https?:\/\//i.test(act.url ?? "") ? act.url : null);
  const host = official ? extractUrlHost(official) : null;

  return (
    <section
      data-testid="festa-single-event-card"
      className="rounded-card border border-border bg-muted p-card-padding-sm stack gap-2 w-full"
    >
      <p className="body-small text-foreground">
        <strong className="font-semibold text-foreground-strong">
          {t("singleEventTitle")}
        </strong>
        , {t("singleEventBody", { dates })}
      </p>
      <div className="stack gap-1">
        <p className="body-normal font-semibold text-foreground-strong">
          {act.title}
        </p>
        {act.location && (
          <p className="body-small text-muted-foreground">{act.location}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {official && (
          <a
            href={official}
            target="_blank"
            rel="noopener noreferrer"
            className="body-small font-semibold text-primary-dark hover:underline rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {host ? t("openOfficialProgrammeAt", { host }) : t("officialSourceLink")}
          </a>
        )}
        {linkable && (
          <LocalizedPressableAnchor
            href={`/e/${act.slug}`}
            prefetch={false}
            locale={locale}
            className="body-small font-semibold text-foreground-strong underline underline-offset-4 hover:text-primary"
          >
            {t("singleEventLink")}
          </LocalizedPressableAnchor>
        )}
      </div>
    </section>
  );
}
